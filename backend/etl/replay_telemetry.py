"""On-demand full-resolution replay timeline and telemetry compiler for 2026 F1 races.

Preserves genuine ~7.5–8.3 Hz telemetry and X/Y/Z coordinates from TracingInsights/2026
(`{DRV}/{lap}_tel.json`), aligns all lap files cleanly to the canonical race clock
(`tMs = round((lST - session_start_time + tel.time[i]) * 1000)`), and caches compact
gzipped bundles on disk so live timing replay loads fast without bloating frontend bundles.
"""

from __future__ import annotations

import concurrent.futures
import gzip
import json
import statistics
import urllib.parse
from collections import defaultdict
from pathlib import Path
from typing import Any

from backend.etl.ingest_tracinginsights_2026 import (
    DEFAULT_CACHE_DIR,
    RAW_BASE_URL,
    _deg_to_compass,
    _fmt_lap_time,
    _fmt_sector,
    _map_compound,
    _parse_iso_utc,
    _parse_qualifying_order,
    fetch_or_cache_json,
)


def _safe_float(val: Any) -> float | None:
    if isinstance(val, bool) or val is None:
        return None
    if isinstance(val, (int, float)):
        return float(val)
    s = str(val).strip()
    if not s or s.lower() in {"none", "nan", "null"}:
        return None
    try:
        return float(s)
    except ValueError:
        return None


def _classify_rcm_category(msg: str, cat: str, flag: str) -> str:
    u = msg.upper()
    cat_u = cat.upper()
    flag_u = flag.upper()
    if "TRACK LIMITS" in u or "DELETED" in u:
        return "Track Limits"
    if "PIT LANE" in u or "PIT EXIT" in u or "PIT ENTRY" in u or "PIT" == cat_u:
        return "Pit Lane"
    if any(k in u for k in ["STEWARD", "NOTED", "INVESTIGAT", "PENALTY", "NO FURTHER ACTION", "REPRIMAND"]):
        return "Stewards"
    if "SAFETY CAR" in u or "VSC" in u or "TRACK CLEAR" in u or "GREEN LIGHT" in u or "CHEQUERED" in u:
        return "Track Status"
    if cat_u == "FLAG" or any(k in u or k in flag_u for k in ["FLAG", "YELLOW", "RED", "BLUE", "BLACK", "WHITE"]):
        return "Flags"
    return "Infos"


def _classify_rcm_tone(msg: str, flag: str) -> str:
    upper = msg.upper()
    flag_u = flag.upper()
    if any(k in upper or k in flag_u for k in ["RED", "YELLOW", "SAFETY CAR", "VSC", "PENALTY", "RETIRED", "INVESTIGAT", "DELETED"]):
        return "warning"
    if any(k in upper or k in flag_u for k in ["GREEN", "CLEAR", "CHEQUERED", "FASTEST", "ENABLED"]):
        return "positive"
    return "info"


def _track_status_label(status: str, message: str) -> tuple[str, str]:
    s = str(status or "").strip()
    m = str(message or "").strip()
    mapping = {
        "1": ("GREEN FLAG", "AllClear"),
        "2": ("YELLOW FLAG", "Yellow"),
        "4": ("SAFETY CAR", "SCDeployed"),
        "5": ("RED FLAG", "Red"),
        "6": ("VSC DEPLOYED", "VSCDeployed"),
        "7": ("VSC ENDING", "VSCEnding"),
    }
    if s in mapping:
        return mapping[s][0], m or mapping[s][1]
    return (m.upper() if m else "TRACK CLEAR"), m or "AllClear"


def _read_gz_json(path: Path) -> dict[str, Any] | None:
    if not path.exists():
        return None
    try:
        with gzip.open(path, "rt", encoding="utf-8") as fh:
            return json.load(fh)
    except Exception:
        return None


def _write_gz_json(path: Path, payload: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".tmp")
    with gzip.open(tmp, "wt", encoding="utf-8", compresslevel=6) as fh:
        json.dump(payload, fh, separators=(",", ":"), ensure_ascii=False)
    tmp.replace(path)


def _extract_track_outline(corners_raw: dict[str, Any] | None) -> dict[str, Any] | None:
    if not corners_raw or not corners_raw.get("TrackX") or not corners_raw.get("TrackY"):
        return None
    xs = [float(v) for v in corners_raw["TrackX"] if v is not None]
    ys = [float(v) for v in corners_raw["TrackY"] if v is not None]
    n = min(len(xs), len(ys))
    if n < 10:
        return None
    # Keep high resolution (~260 pts max) without distorting corners
    step = max(1, n // 260)
    pts = [{"x": round(xs[i], 1), "y": round(ys[i], 1)} for i in range(0, n, step)]
    corners = []
    c_nums = corners_raw.get("CornerNumber", [])
    c_xs = corners_raw.get("X", [])
    c_ys = corners_raw.get("Y", [])
    for idx in range(min(len(c_nums), len(c_xs), len(c_ys))):
        corners.append(
            {
                "number": int(c_nums[idx]),
                "x": round(float(c_xs[idx]), 1),
                "y": round(float(c_ys[idx]), 1),
            }
        )
    return {
        "rotation": float(corners_raw.get("Rotation") or 0.0),
        "pitLossNormal": corners_raw.get("PitLossNormal"),
        "pitLossSC": corners_raw.get("PitLossSC"),
        "points": pts,
        "corners": corners,
    }


def _extract_weather_timeline(
    weather_raw: dict[str, Any] | None,
    sl_raw: dict[str, Any] | None,
    session_start_sec: float,
) -> list[dict[str, Any]]:
    """Build chronologically sorted timestamped weather samples aligned to replayTimeMs."""
    samples_by_bucket: dict[int, dict[str, Any]] = {}

    def add_sample(
        t_sec: float,
        air: float | None,
        track: float | None,
        hum: float | None,
        pres: float | None,
        rain: Any,
        ws: float | None,
        wd: float | None,
    ) -> None:
        if air is None or track is None:
            return
        t_ms = max(0, round((t_sec - session_start_sec) * 1000))
        bucket = t_ms // 15000  # deduplicate identical ~15s buckets
        if bucket in samples_by_bucket:
            return
        wind_kmh = round(float(ws) * 3.6, 1) if ws is not None else 0.0
        rain_bool = bool(rain) and str(rain).lower() not in {"false", "0", "none", ""}
        samples_by_bucket[bucket] = {
            "tMs": t_ms,
            "airTemp": round(float(air), 1),
            "trackTemp": round(float(track), 1),
            "humidity": round(float(hum)) if hum is not None else 50,
            "pressure": round(float(pres), 1) if pres is not None else 1013.0,
            "rainfall": 1 if rain_bool else 0,
            "windSpeed": wind_kmh,
            "windDirection": _deg_to_compass(wd or 0),
        }

    weather_times = (weather_raw or {}).get("Time") or (weather_raw or {}).get("wT")
    if weather_raw and weather_times and weather_raw.get("wAT"):
        times = weather_times
        airs = weather_raw.get("wAT", [])
        tracks = weather_raw.get("wTT", [])
        hums = weather_raw.get("wH", [])
        press = weather_raw.get("wP", [])
        rains = weather_raw.get("wR", [])
        wss = weather_raw.get("wWS", [])
        wds = weather_raw.get("wWD", [])
        for i in range(min(len(times), len(airs))):
            t_sec = _safe_float(times[i])
            if t_sec is None:
                continue
            add_sample(
                t_sec,
                _safe_float(airs[i]),
                _safe_float(tracks[i]) if i < len(tracks) else None,
                _safe_float(hums[i]) if i < len(hums) else None,
                _safe_float(press[i]) if i < len(press) else None,
                rains[i] if i < len(rains) else False,
                _safe_float(wss[i]) if i < len(wss) else None,
                _safe_float(wds[i]) if i < len(wds) else None,
            )

    # Supplement from session_laptimes weather columns (populated in all TracingInsights 2026 races)
    if not samples_by_bucket and sl_raw and sl_raw.get("wT"):
        w_ts = sl_raw.get("wT", [])
        airs = sl_raw.get("wAT", [])
        tracks = sl_raw.get("wTT", [])
        hums = sl_raw.get("wH", [])
        press = sl_raw.get("wP", [])
        rains = sl_raw.get("wR", [])
        wss = sl_raw.get("wWS", [])
        wds = sl_raw.get("wWD", [])
        for i in range(min(len(w_ts), len(airs))):
            t_sec = _safe_float(w_ts[i])
            if t_sec is None:
                continue
            add_sample(
                t_sec,
                _safe_float(airs[i]),
                _safe_float(tracks[i]) if i < len(tracks) else None,
                _safe_float(hums[i]) if i < len(hums) else None,
                _safe_float(press[i]) if i < len(press) else None,
                rains[i] if i < len(rains) else False,
                _safe_float(wss[i]) if i < len(wss) else None,
                _safe_float(wds[i]) if i < len(wds) else None,
            )

    return sorted(samples_by_bucket.values(), key=lambda x: x["tMs"])


def build_round_replay_timeline(
    round_meta: dict[str, Any],
    cache_dir: Path = DEFAULT_CACHE_DIR,
    *,
    force_rebuild: bool = False,
) -> dict[str, Any]:
    """Build canonical timestamped replay state bundle for a 2026 Grand Prix."""
    gp = round_meta["ti_folder"]
    cache_path = cache_dir / gp / "Race" / "replay_timeline_v1.json.gz"
    if not force_rebuild:
        cached = _read_gz_json(cache_path)
        if cached is not None:
            return cached

    drv_raw = fetch_or_cache_json([gp, "Race", "drivers.json"], cache_dir)
    sl_raw = fetch_or_cache_json([gp, "Race", "session_laptimes.json"], cache_dir)
    si_raw = fetch_or_cache_json([gp, "Race", "session_info.json"], cache_dir)
    rcm_raw = fetch_or_cache_json([gp, "Race", "rcm.json"], cache_dir)
    tr_raw = fetch_or_cache_json([gp, "Race", "team_radio.json"], cache_dir)
    weather_raw = fetch_or_cache_json([gp, "Race", "weather.json"], cache_dir)
    corners_raw = fetch_or_cache_json([gp, "Race", "corners.json"], cache_dir)
    quali_sl = fetch_or_cache_json([gp, "Qualifying", "session_laptimes.json"], cache_dir)

    quali_order = _parse_qualifying_order(quali_sl)
    grid_by_driver = {q["code"]: q["position"] for q in quali_order}

    session_start_sec = float((si_raw or {}).get("session_start_time") or 0.0)
    t0_iso = str((si_raw or {}).get("t0_date") or "")
    t0_dt = _parse_iso_utc(t0_iso)
    total_laps = int((si_raw or {}).get("total_laps") or 58)

    all_codes = sorted(
        {str(d["driver"]).upper() for d in (drv_raw or {}).get("drivers", [])}
        | {str(c).upper() for c in (sl_raw or {}).get("drv", [])}
    )

    driver_laps: dict[str, list[dict[str, Any]]] = defaultdict(list)
    best_by_drv: dict[str, float | None] = {c: None for c in all_codes}
    deleted_col = (sl_raw or {}).get("del", [])
    s1t_col = (sl_raw or {}).get("s1T", [])
    s2t_col = (sl_raw or {}).get("s2T", [])
    s3t_col = (sl_raw or {}).get("s3T", [])
    lst_col = (sl_raw or {}).get("lST", [])

    max_race_ms = 0
    max_lap_seen = 0

    if sl_raw and sl_raw.get("drv"):
        n = len(sl_raw["drv"])
        for i in range(n):
            code = str(sl_raw["drv"][i]).upper()
            lap = int(sl_raw["lap"][i] or 0)
            if lap <= 0:
                continue
            max_lap_seen = max(max_lap_seen, lap)
            ses_t = _safe_float(sl_raw["sesT"][i])
            lap_t = _safe_float(sl_raw["time"][i])
            lst = _safe_float(lst_col[i]) if i < len(lst_col) else None
            if lst is None and ses_t is not None and lap_t is not None:
                lst = ses_t - lap_t
            if lst is None and ses_t is None:
                continue

            start_ms = round(((lst if lst is not None else ses_t) - session_start_sec) * 1000)
            end_ms = round(((ses_t if ses_t is not None else (lst + (lap_t or 90.0))) - session_start_sec) * 1000)
            max_race_ms = max(max_race_ms, end_ms)

            s1_t = _safe_float(s1t_col[i]) if i < len(s1t_col) else None
            s2_t = _safe_float(s2t_col[i]) if i < len(s2t_col) else None
            s3_t = _safe_float(s3t_col[i]) if i < len(s3t_col) else None
            pin_s = _safe_float(sl_raw["pin"][i]) if "pin" in sl_raw else None
            pout_s = _safe_float(sl_raw["pout"][i]) if "pout" in sl_raw else None
            deleted = i < len(deleted_col) and str(deleted_col[i]).lower() in {"true", "1"}

            if not deleted and lap_t is not None and lap_t > 0:
                cur_b = best_by_drv.get(code)
                if cur_b is None or lap_t < cur_b:
                    best_by_drv[code] = lap_t

            driver_laps[code].append(
                {
                    "lap": lap,
                    "pos": int(sl_raw["pos"][i]) if isinstance(sl_raw["pos"][i], (int, float)) else 99,
                    "startMs": start_ms,
                    "endMs": end_ms,
                    "s1Ms": round((s1_t - session_start_sec) * 1000) if s1_t is not None else None,
                    "s2Ms": round((s2_t - session_start_sec) * 1000) if s2_t is not None else None,
                    "s3Ms": round((s3_t - session_start_sec) * 1000) if s3_t is not None else None,
                    "lapSec": round(lap_t, 3) if lap_t is not None else None,
                    "lastLap": _fmt_lap_time(lap_t),
                    "bestLap": _fmt_lap_time(best_by_drv.get(code)),
                    "bestSec": round(best_by_drv[code], 3) if best_by_drv.get(code) is not None else None,
                    "s1Sec": round(_safe_float(sl_raw["s1"][i]), 3) if _safe_float(sl_raw["s1"][i]) is not None else None,
                    "s2Sec": round(_safe_float(sl_raw["s2"][i]), 3) if _safe_float(sl_raw["s2"][i]) is not None else None,
                    "s3Sec": round(_safe_float(sl_raw["s3"][i]), 3) if _safe_float(sl_raw["s3"][i]) is not None else None,
                    "s1": _fmt_sector(sl_raw["s1"][i]),
                    "s2": _fmt_sector(sl_raw["s2"][i]),
                    "s3": _fmt_sector(sl_raw["s3"][i]),
                    "compound": _map_compound(sl_raw["compound"][i]),
                    "life": int(sl_raw["life"][i]) if isinstance(sl_raw["life"][i], (int, float)) else 0,
                    "pinMs": round((pin_s - session_start_sec) * 1000) if pin_s is not None else None,
                    "poutMs": round((pout_s - session_start_sec) * 1000) if pout_s is not None else None,
                    "deleted": deleted,
                }
            )

    for code in driver_laps:
        driver_laps[code].sort(key=lambda r: (r["lap"], r["startMs"]))
        # Fix missing startMs continuity from previous endMs
        for idx in range(1, len(driver_laps[code])):
            if driver_laps[code][idx]["startMs"] < driver_laps[code][idx - 1]["endMs"]:
                driver_laps[code][idx]["startMs"] = driver_laps[code][idx - 1]["endMs"]

    total_laps = max(total_laps, max_lap_seen)

    # Pit stops (strictly measured pit-lane duration pin -> pout; never invent stationary service)
    pit_stops: list[dict[str, Any]] = []
    for code in all_codes:
        laps = driver_laps.get(code, [])
        stop_num = 0
        for idx_l, row in enumerate(laps):
            if row["pinMs"] is not None:
                stop_num += 1
                next_row = laps[idx_l + 1] if idx_l + 1 < len(laps) else None
                pout_ms = next_row["poutMs"] if next_row else None
                pit_lane_sec = (
                    round((pout_ms - row["pinMs"]) / 1000.0, 3)
                    if pout_ms is not None and 0 < (pout_ms - row["pinMs"]) < 120_000
                    else None
                )
                pit_stops.append(
                    {
                        "id": f"ps-{round_meta['round']}-{code}-{stop_num}",
                        "code": code,
                        "lap": row["lap"],
                        "stopNumber": stop_num,
                        "pinMs": row["pinMs"],
                        "poutMs": pout_ms,
                        "tMs": pout_ms if pout_ms is not None else row["pinMs"],
                        "pitLaneSec": pit_lane_sec,
                    }
                )
    pit_stops.sort(key=lambda x: (x["tMs"], x["lap"], x["code"]))

    # Track status aligned to canonical replayTimeMs
    track_status: list[dict[str, Any]] = []
    ts_raw = (si_raw or {}).get("track_status") or {}
    ts_times = ts_raw.get("Time", [])
    ts_codes = ts_raw.get("Status", [])
    ts_msgs = ts_raw.get("Message", [])
    for i in range(min(len(ts_times), len(ts_codes))):
        t_sec = _safe_float(ts_times[i])
        if t_sec is None:
            continue
        t_ms = round((t_sec - session_start_sec) * 1000)
        label, msg = _track_status_label(str(ts_codes[i]), str(ts_msgs[i] if i < len(ts_msgs) else ""))
        track_status.append(
            {
                "tMs": t_ms,
                "status": str(ts_codes[i]),
                "message": msg,
                "label": label,
            }
        )
    track_status.sort(key=lambda x: x["tMs"])

    # Full Race Control messages aligned to canonical replayTimeMs
    race_control: list[dict[str, Any]] = []
    if rcm_raw and rcm_raw.get("msg"):
        times = rcm_raw.get("time", [])
        msgs = rcm_raw.get("msg", [])
        flags = rcm_raw.get("flag", [])
        cats = rcm_raw.get("cat", [])
        laps_rc = rcm_raw.get("lap", [])
        for i, raw_msg in enumerate(msgs):
            msg = str(raw_msg or "").strip()
            if not msg:
                continue
            t_raw = str(times[i]) if i < len(times) else ""
            dt = _parse_iso_utc(t_raw)
            ses_sec = (dt - t0_dt).total_seconds() if (dt and t0_dt) else session_start_sec
            t_ms = round((ses_sec - session_start_sec) * 1000)
            flag = str(flags[i] if i < len(flags) else "").strip()
            cat = str(cats[i] if i < len(cats) else "").strip()
            lap_val = int(laps_rc[i]) if i < len(laps_rc) and isinstance(laps_rc[i], (int, float)) else None
            race_control.append(
                {
                    "id": f"rc-{round_meta['round']}-{i}",
                    "tMs": t_ms,
                    "timeLabel": dt.strftime("%H:%M:%S") if dt else (t_raw[11:19] if len(t_raw) >= 19 else "—"),
                    "lap": lap_val,
                    "category": _classify_rcm_category(msg, cat, flag),
                    "flag": flag,
                    "message": msg,
                    "tone": _classify_rcm_tone(msg, flag),
                }
            )
        race_control.sort(key=lambda x: x["tMs"])

    # Team Radio aligned to canonical replayTimeMs (never expose raw file path to UI)
    team_radio: list[dict[str, Any]] = []
    if tr_raw and tr_raw.get("drv"):
        drvs = tr_raw.get("drv", [])
        dates = tr_raw.get("date", [])
        files = tr_raw.get("file", [])
        urls = tr_raw.get("url", [])
        ti_folder_enc = urllib.parse.quote(gp)
        for i in range(len(drvs)):
            code = str(drvs[i]).upper()
            dt = _parse_iso_utc(dates[i] if i < len(dates) else None)
            ses_sec = (dt - t0_dt).total_seconds() if (dt and t0_dt) else session_start_sec
            t_ms = round((ses_sec - session_start_sec) * 1000)
            file_rel = str(files[i] if i < len(files) else "").lstrip("/")
            f1_url = str(urls[i] if i < len(urls) else "")
            audio_url = f"{RAW_BASE_URL}/{ti_folder_enc}/Race/{file_rel}" if file_rel else f1_url
            team_radio.append(
                {
                    "id": f"tr-{round_meta['round']}-{i}",
                    "tMs": t_ms,
                    "timeLabel": dt.strftime("%H:%M:%S") if dt else "—",
                    "code": code,
                    "audioUrl": audio_url,
                    "f1Url": f1_url,
                }
            )
        team_radio.sort(key=lambda x: x["tMs"])

    weather_timeline = _extract_weather_timeline(weather_raw, sl_raw, session_start_sec)
    track_outline = _extract_track_outline(corners_raw)

    # Driver grid lookup & metadata
    drivers_meta = [
        {
            "code": code,
            "gridPos": grid_by_driver.get(code, idx + 1),
            "laps": driver_laps.get(code, []),
        }
        for idx, code in enumerate(all_codes)
    ]

    bundle = {
        "round": round_meta["round"],
        "raceName": round_meta["name"],
        "circuitId": round_meta["circuitId"],
        "totalLaps": total_laps,
        "t0Iso": t0_iso,
        "sessionStartSec": round(session_start_sec, 3),
        "raceDurationMs": max(max_race_ms + 2000, 60_000),
        "trackOutline": track_outline,
        "drivers": drivers_meta,
        "pitStops": pit_stops,
        "trackStatus": track_status,
        "raceControl": race_control,
        "teamRadio": team_radio,
        "weather": weather_timeline,
    }
    _write_gz_json(cache_path, bundle)
    return bundle


def compile_driver_full_telemetry(
    round_meta: dict[str, Any],
    driver_code: str,
    cache_dir: Path = DEFAULT_CACHE_DIR,
    *,
    sl_raw: dict[str, Any] | None = None,
    si_raw: dict[str, Any] | None = None,
    force_rebuild: bool = False,
) -> dict[str, Any]:
    """Compile and disk-cache full-race ~8Hz telemetry + X/Y coords for one driver."""
    gp = round_meta["ti_folder"]
    code = driver_code.strip().upper()
    out_path = cache_dir / gp / "Race" / code / "replay_tel_v1.json.gz"
    if not force_rebuild:
        cached = _read_gz_json(out_path)
        if cached is not None:
            return cached

    if sl_raw is None:
        sl_raw = fetch_or_cache_json([gp, "Race", "session_laptimes.json"], cache_dir)
    if si_raw is None:
        si_raw = fetch_or_cache_json([gp, "Race", "session_info.json"], cache_dir)

    session_start_sec = float((si_raw or {}).get("session_start_time") or 0.0)
    if not sl_raw or not sl_raw.get("drv"):
        return {
            "round": round_meta["round"],
            "driver": code,
            "available": False,
            "sampleCount": 0,
            "sampleRateHz": 0.0,
            "t": [],
            "s": [],
            "r": [],
            "g": [],
            "th": [],
            "br": [],
            "drs": [],
            "x": [],
            "y": [],
        }

    # Build (lap -> lST_sec) mapping for this driver
    lst_col = sl_raw.get("lST", [])
    lap_lst: list[tuple[int, float]] = []
    for i, d in enumerate(sl_raw["drv"]):
        if str(d).upper() != code:
            continue
        lap_num = int(sl_raw["lap"][i] or 0)
        if lap_num <= 0:
            continue
        ses_t = _safe_float(sl_raw["sesT"][i])
        lap_t = _safe_float(sl_raw["time"][i])
        lst = _safe_float(lst_col[i]) if i < len(lst_col) else None
        if lst is None and ses_t is not None and lap_t is not None:
            lst = ses_t - lap_t
        if lst is not None:
            lap_lst.append((lap_num, lst))
    lap_lst.sort(key=lambda x: x[0])

    def _fetch_lap(item: tuple[int, float]) -> tuple[int, float, dict[str, Any] | None]:
        lap_num, lst = item
        raw = fetch_or_cache_json([gp, "Race", code, f"{lap_num}_tel.json"], cache_dir)
        return lap_num, lst, raw

    with concurrent.futures.ThreadPoolExecutor(max_workers=12) as pool:
        lap_results = list(pool.map(_fetch_lap, lap_lst))

    t_arr: list[int] = []
    s_arr: list[int] = []
    r_arr: list[int] = []
    g_arr: list[int] = []
    th_arr: list[int] = []
    br_arr: list[int] = []
    drs_arr: list[int] = []
    x_arr: list[int] = []
    y_arr: list[int] = []

    prev_t_ms = -10**9
    is_bool_brake: bool | None = None

    for _lap_num, lst, raw_tel in lap_results:
        if not raw_tel:
            continue
        tel = raw_tel.get("tel", raw_tel)
        times = tel.get("time", [])
        speeds = tel.get("speed", [])
        rpms = tel.get("rpm", [])
        gears = tel.get("gear", [])
        throttles = tel.get("throttle", [])
        brakes = tel.get("brake", [])
        drss = tel.get("drs", [])
        xs = tel.get("x", [])
        ys = tel.get("y", [])

        n = min(len(times), len(speeds))
        if n == 0:
            continue

        if is_bool_brake is None and brakes:
            sb = [float(b) for b in brakes[: min(80, len(brakes))] if isinstance(b, (int, float, bool))]
            is_bool_brake = bool(sb and max(sb) <= 1.0)

        for i in range(n):
            t_local = _safe_float(times[i])
            if t_local is None:
                continue
            t_ms = round((lst - session_start_sec + t_local) * 1000)
            if t_ms <= prev_t_ms:
                continue
            prev_t_ms = t_ms

            spd = _safe_float(speeds[i]) or 0.0
            rpm = _safe_float(rpms[i]) if i < len(rpms) else 0.0
            gear = _safe_float(gears[i]) if i < len(gears) else 0.0
            thr = _safe_float(throttles[i]) if i < len(throttles) else 0.0
            raw_br = brakes[i] if i < len(brakes) else 0
            br_f = _safe_float(raw_br) if not isinstance(raw_br, bool) else (1.0 if raw_br else 0.0)
            br_pct = (br_f or 0.0) * 100.0 if is_bool_brake else (br_f or 0.0)
            drs_v = _safe_float(drss[i]) if i < len(drss) else 0.0
            xv = _safe_float(xs[i]) if i < len(xs) else 0.0
            yv = _safe_float(ys[i]) if i < len(ys) else 0.0

            t_arr.append(t_ms)
            s_arr.append(round(spd))
            r_arr.append(round(rpm or 0.0))
            g_arr.append(int(round(gear or 0)))
            th_arr.append(int(max(0, min(100, round(thr or 0.0)))))
            br_arr.append(int(max(0, min(100, round(br_pct)))))
            drs_arr.append(int(round(drs_v or 0)))
            x_arr.append(round(xv or 0.0))
            y_arr.append(round(yv or 0.0))

    hz = 0.0
    if len(t_arr) >= 2:
        dts = [t_arr[k] - t_arr[k - 1] for k in range(1, min(len(t_arr), 4000)) if 0 < (t_arr[k] - t_arr[k - 1]) < 1000]
        if dts:
            hz = round(1000.0 / statistics.mean(dts), 2)

    payload = {
        "round": round_meta["round"],
        "driver": code,
        "available": len(t_arr) > 0,
        "sampleCount": len(t_arr),
        "sampleRateHz": hz,
        "t": t_arr,
        "s": s_arr,
        "r": r_arr,
        "g": g_arr,
        "th": th_arr,
        "br": br_arr,
        "drs": drs_arr,
        "x": x_arr,
        "y": y_arr,
    }
    if t_arr:
        _write_gz_json(out_path, payload)
    return payload


def build_round_replay_positions(
    round_meta: dict[str, Any],
    cache_dir: Path = DEFAULT_CACHE_DIR,
    *,
    force_rebuild: bool = False,
) -> dict[str, Any]:
    """Compile and cache compact full-race ~8Hz track positions (t, x, y) for all drivers."""
    gp = round_meta["ti_folder"]
    cache_path = cache_dir / gp / "Race" / "replay_positions_v1.json.gz"
    if not force_rebuild:
        cached = _read_gz_json(cache_path)
        if cached is not None:
            return cached

    drv_raw = fetch_or_cache_json([gp, "Race", "drivers.json"], cache_dir)
    sl_raw = fetch_or_cache_json([gp, "Race", "session_laptimes.json"], cache_dir)
    si_raw = fetch_or_cache_json([gp, "Race", "session_info.json"], cache_dir)
    all_codes = sorted(
        {str(d["driver"]).upper() for d in (drv_raw or {}).get("drivers", [])}
        | {str(c).upper() for c in (sl_raw or {}).get("drv", [])}
    )

    def _compile(code: str) -> tuple[str, dict[str, Any]]:
        res = compile_driver_full_telemetry(round_meta, code, cache_dir, sl_raw=sl_raw, si_raw=si_raw, force_rebuild=force_rebuild)
        return code, res

    drivers_pos: dict[str, dict[str, list[int]]] = {}
    total_samples = 0
    hz_values: list[float] = []

    with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
        results = list(pool.map(_compile, all_codes))

    for code, res in results:
        if res.get("available"):
            drivers_pos[code] = {
                "t": res["t"],
                "x": res["x"],
                "y": res["y"],
            }
            total_samples += int(res["sampleCount"])
            if res.get("sampleRateHz"):
                hz_values.append(float(res["sampleRateHz"]))

    payload = {
        "round": round_meta["round"],
        "raceName": round_meta["name"],
        "available": len(drivers_pos) > 0,
        "driverCount": len(drivers_pos),
        "totalSamples": total_samples,
        "sampleRateHz": round(statistics.mean(hz_values), 2) if hz_values else 0.0,
        "drivers": drivers_pos,
    }
    if drivers_pos:
        _write_gz_json(cache_path, payload)
    return payload
