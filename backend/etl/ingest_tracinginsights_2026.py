"""ETL & local cache for real 2026 Formula 1 data from TracingInsights/2026.

Downloads and caches session summaries, lap times, qualifying/sprint-qualifying
classifications, weather, race-control messages, overtakes, circuit geometry,
and sample per-lap telemetry from ``https://github.com/TracingInsights/2026``
into ``backend/data/tracinginsights_2026/`` so repeated runs are offline-capable.

Emits compact SSR/fallback JSON artifacts into
``race-control-prime-main/race-control-prime-main/src/lib/data/generated/``:
  - ``season2026.json``
  - ``sampleTelemetry2026.json``
"""

from __future__ import annotations

import argparse
import concurrent.futures
import json
import os
import statistics
import urllib.parse
import urllib.request
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

PROJECT_ROOT = Path(__file__).resolve().parents[2]
DEFAULT_CACHE_DIR = PROJECT_ROOT / "backend" / "data" / "tracinginsights_2026"
DEFAULT_GENERATED_DIR = (
    PROJECT_ROOT
    / "race-control-prime-main"
    / "race-control-prime-main"
    / "src"
    / "lib"
    / "data"
    / "generated"
)

RAW_BASE_URL = "https://raw.githubusercontent.com/TracingInsights/2026/main"

# Official 23 Championship rounds for 2026 in chronological order (TracingInsights/2026)
CALENDAR_2026: list[dict[str, Any]] = [
    {"round": 1, "ti_folder": "Australian Grand Prix", "name": "Australian Grand Prix", "circuitId": "albert_park", "lengthKm": 5.278, "date": "2026-03-08", "dateRange": "Mar 06 – 08", "hasSprint": False},
    {"round": 2, "ti_folder": "Chinese Grand Prix", "name": "Chinese Grand Prix", "circuitId": "shanghai", "lengthKm": 5.451, "date": "2026-03-15", "dateRange": "Mar 13 – 15", "hasSprint": True},
    {"round": 3, "ti_folder": "Japanese Grand Prix", "name": "Japanese Grand Prix", "circuitId": "suzuka", "lengthKm": 5.807, "date": "2026-03-29", "dateRange": "Mar 27 – 29", "hasSprint": False},
    {"round": 4, "ti_folder": "Miami Grand Prix", "name": "Miami Grand Prix", "circuitId": "miami", "lengthKm": 5.412, "date": "2026-05-03", "dateRange": "May 01 – 03", "hasSprint": True},
    {"round": 5, "ti_folder": "Canadian Grand Prix", "name": "Canadian Grand Prix", "circuitId": "villeneuve", "lengthKm": 4.361, "date": "2026-05-24", "dateRange": "May 22 – 24", "hasSprint": True},
    {"round": 6, "ti_folder": "Monaco Grand Prix", "name": "Monaco Grand Prix", "circuitId": "monaco", "lengthKm": 3.337, "date": "2026-06-07", "dateRange": "Jun 05 – 07", "hasSprint": False},
    {"round": 7, "ti_folder": "Barcelona Grand Prix", "name": "Barcelona-Catalunya Grand Prix", "circuitId": "catalunya", "lengthKm": 4.657, "date": "2026-06-14", "dateRange": "Jun 12 – 14", "hasSprint": False},
    {"round": 8, "ti_folder": "Austrian Grand Prix", "name": "Austrian Grand Prix", "circuitId": "red_bull_ring", "lengthKm": 4.318, "date": "2026-06-28", "dateRange": "Jun 26 – 28", "hasSprint": False},
    {"round": 9, "ti_folder": "British Grand Prix", "name": "British Grand Prix", "circuitId": "silverstone", "lengthKm": 5.891, "date": "2026-07-05", "dateRange": "Jul 03 – 05", "hasSprint": True},
    {"round": 10, "ti_folder": "Belgian Grand Prix", "name": "Belgian Grand Prix", "circuitId": "spa", "lengthKm": 7.004, "date": "2026-07-19", "dateRange": "Jul 17 – 19", "hasSprint": False},
    {"round": 11, "ti_folder": "Hungarian Grand Prix", "name": "Hungarian Grand Prix", "circuitId": "hungaroring", "lengthKm": 4.381, "date": "2026-07-26", "dateRange": "Jul 24 – 26", "hasSprint": False},
    {"round": 12, "ti_folder": "Dutch Grand Prix", "name": "Dutch Grand Prix", "circuitId": "zandvoort", "lengthKm": 4.259, "date": "2026-08-23", "dateRange": "Aug 21 – 23", "hasSprint": True},
    {"round": 13, "ti_folder": "Italian Grand Prix", "name": "Italian Grand Prix", "circuitId": "monza", "lengthKm": 5.793, "date": "2026-09-06", "dateRange": "Sep 04 – 06", "hasSprint": False},
    {"round": 14, "ti_folder": "Spanish Grand Prix", "name": "Spanish Grand Prix", "circuitId": "madrid", "lengthKm": 5.474, "date": "2026-09-13", "dateRange": "Sep 11 – 13", "hasSprint": False},
    {"round": 15, "ti_folder": "Azerbaijan Grand Prix", "name": "Azerbaijan Grand Prix", "circuitId": "baku", "lengthKm": 6.003, "date": "2026-09-26", "dateRange": "Sep 24 – 26", "hasSprint": False},
    {"round": 16, "ti_folder": "Bahrain Grand Prix", "name": "Bahrain Grand Prix", "circuitId": "bahrain", "lengthKm": 5.412, "date": "2026-10-04", "dateRange": "Oct 02 – 04", "hasSprint": False},
    {"round": 17, "ti_folder": "Singapore Grand Prix", "name": "Singapore Grand Prix", "circuitId": "marina_bay", "lengthKm": 4.940, "date": "2026-10-11", "dateRange": "Oct 09 – 11", "hasSprint": True},
    {"round": 18, "ti_folder": "United States Grand Prix", "name": "United States Grand Prix", "circuitId": "americas", "lengthKm": 5.513, "date": "2026-10-25", "dateRange": "Oct 23 – 25", "hasSprint": False},
    {"round": 19, "ti_folder": "Mexico City Grand Prix", "name": "Mexico City Grand Prix", "circuitId": "rodriguez", "lengthKm": 4.304, "date": "2026-11-01", "dateRange": "Oct 30 – Nov 01", "hasSprint": False},
    {"round": 20, "ti_folder": "São Paulo Grand Prix", "name": "São Paulo Grand Prix", "circuitId": "interlagos", "lengthKm": 4.309, "date": "2026-11-08", "dateRange": "Nov 06 – 08", "hasSprint": False},
    {"round": 21, "ti_folder": "Las Vegas Grand Prix", "name": "Las Vegas Grand Prix", "circuitId": "vegas", "lengthKm": 6.201, "date": "2026-11-22", "dateRange": "Nov 20 – 22", "hasSprint": False},
    {"round": 22, "ti_folder": "Qatar Grand Prix", "name": "Qatar Grand Prix", "circuitId": "lusail", "lengthKm": 5.419, "date": "2026-11-29", "dateRange": "Nov 27 – 29", "hasSprint": False},
    {"round": 23, "ti_folder": "Abu Dhabi Grand Prix", "name": "Abu Dhabi Grand Prix", "circuitId": "yas_marina", "lengthKm": 5.281, "date": "2026-12-06", "dateRange": "Dec 04 – 06", "hasSprint": False},
]

NEXT_RACE_TARGET: dict[str, Any] = {
    "round": 1,
    "name": "Bahrain Grand Prix 2027",
    "dateIso": "2027-03-14T17:30:00Z",
    "dateRange": "Mar 12 – 14",
    "circuitId": "bahrain",
}

TEAM_NAME_TO_ID: dict[str, str] = {
    "McLaren": "mcl",
    "Ferrari": "fer",
    "Mercedes": "mer",
    "Red Bull Racing": "rbr",
    "Aston Martin": "ast",
    "Alpine": "alp",
    "Williams": "wil",
    "Racing Bulls": "rb",
    "Haas F1 Team": "haas",
    "Audi": "audi",
    "Cadillac": "cad",
}

TEAM_CHASSIS_2026: dict[str, str] = {
    "mcl": "MCL40",
    "fer": "SF-26",
    "mer": "W17",
    "rbr": "RB22",
    "ast": "AMR26",
    "alp": "A526",
    "wil": "FW48",
    "rb": "VCARB 03",
    "haas": "VF-26",
    "audi": "R26",
    "cad": "MAC-26",
}

ROOKIE_CODES_2026: set[str] = {"LIN"}
RACE_POINTS = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1]
SPRINT_POINTS = [8, 7, 6, 5, 4, 3, 2, 1]
COMPASS_DIRS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"]
FEATURED_TELEMETRY_ROUND = 23


def fetch_or_cache_json(
    rel_parts: list[str],
    cache_dir: Path = DEFAULT_CACHE_DIR,
    allow_missing: bool = True,
) -> Any | None:
    """Read JSON from local cache or fetch from TracingInsights/2026 raw GitHub and cache it."""
    local_path = cache_dir.joinpath(*rel_parts)
    if local_path.exists():
        try:
            return json.loads(local_path.read_text(encoding="utf-8"))
        except Exception:
            pass

    if os.environ.get("F1_CACHE_ONLY") == "1":
        if allow_missing:
            return None
        raise FileNotFoundError(local_path)

    encoded_path = "/".join(urllib.parse.quote(p) for p in rel_parts)
    url = f"{RAW_BASE_URL}/{encoded_path}"
    req = urllib.request.Request(url, headers={"User-Agent": "F1-Race-Control-ETL/1.0"})
    try:
        with urllib.request.urlopen(req, timeout=25) as resp:
            raw_text = resp.read().decode("utf-8")
            parsed = json.loads(raw_text)
            local_path.parent.mkdir(parents=True, exist_ok=True)
            local_path.write_text(raw_text, encoding="utf-8")
            return parsed
    except Exception:
        if allow_missing:
            return None
        raise


def _fmt_lap_time(seconds: Any) -> str:
    if seconds is None or seconds == "None":
        return "—"
    try:
        sec = float(seconds)
    except (TypeError, ValueError):
        return "—"
    if sec <= 0:
        return "—"
    mins = int(sec // 60)
    rem = sec - mins * 60
    if mins > 0:
        return f"{mins}:{rem:06.3f}"
    return f"{rem:.3f}"


def _fmt_sector(seconds: Any) -> str:
    if seconds is None or seconds == "None":
        return "—"
    try:
        sec = float(seconds)
    except (TypeError, ValueError):
        return "—"
    if sec <= 0:
        return "—"
    return f"{sec:.3f}"


def _map_compound(raw: Any) -> str:
    s = str(raw or "").upper()
    if s.startswith("SOFT"):
        return "S"
    if s.startswith("MED"):
        return "M"
    if s.startswith("HARD"):
        return "H"
    if s.startswith("INTER"):
        return "I"
    if s.startswith("WET"):
        return "W"
    return "M"


def _deg_to_compass(deg: Any) -> str:
    try:
        val = float(deg) % 360.0
    except (TypeError, ValueError):
        return "N"
    return COMPASS_DIRS[int((val + 22.5) // 45) % 8]


def _score_to_grade(score: float) -> str:
    if score >= 90:
        return "S"
    if score >= 80:
        return "A"
    if score >= 68:
        return "B"
    if score >= 55:
        return "C"
    if score >= 42:
        return "D"
    return "F"


def _parse_weather(weather_raw: dict[str, Any] | None) -> dict[str, Any]:
    if not weather_raw or not weather_raw.get("wAT"):
        return {
            "condition": "clear",
            "label": "Clear",
            "airTemp": 24.0,
            "trackTemp": 34.0,
            "humidity": 50,
            "rainChance": 0,
            "windSpeed": 8,
            "windDirection": "N",
            "trackCondition": "dry",
        }
    air_list = [float(x) for x in weather_raw["wAT"] if x is not None]
    track_list = [float(x) for x in weather_raw.get("wTT", []) if x is not None]
    hum_list = [float(x) for x in weather_raw.get("wH", []) if x is not None]
    rain_list = [bool(x) for x in weather_raw.get("wR", [])]
    ws_list = [float(x) for x in weather_raw.get("wWS", []) if x is not None]
    wd_list = [float(x) for x in weather_raw.get("wWD", []) if x is not None]

    air = round(statistics.median(air_list), 1) if air_list else 24.0
    track = round(statistics.median(track_list), 1) if track_list else 34.0
    hum = round(statistics.median(hum_list)) if hum_list else 50
    rain_pct = round(100 * sum(1 for r in rain_list if r) / len(rain_list)) if rain_list else 0
    wind_ms = statistics.median(ws_list) if ws_list else 2.0
    wind_kmh = round(wind_ms * 3.6)
    wind_dir = _deg_to_compass(wd_list[-1] if wd_list else 0)

    if rain_pct >= 50:
        condition, label, track_cond = "rain", "Rain", "wet"
    elif rain_pct > 0:
        condition, label, track_cond = "light-rain", "Light Rain", "damp"
    elif hum >= 70:
        condition, label, track_cond = "cloudy", "Cloudy", "dry"
    elif hum >= 52:
        condition, label, track_cond = "partly-cloudy", "Partly Cloudy", "dry"
    else:
        condition, label, track_cond = "clear", "Clear", "dry"

    return {
        "condition": condition,
        "label": label,
        "airTemp": air,
        "trackTemp": track,
        "humidity": hum,
        "rainChance": rain_pct,
        "windSpeed": wind_kmh,
        "windDirection": wind_dir,
        "trackCondition": track_cond,
    }


def _parse_rcm(rcm_raw: dict[str, Any] | None, limit: int | None = None) -> list[dict[str, Any]]:
    if not rcm_raw or not rcm_raw.get("msg"):
        return []
    times = rcm_raw.get("time", [])
    msgs = rcm_raw.get("msg", [])
    flags = rcm_raw.get("flag", [])
    cats = rcm_raw.get("cat", [])
    entries: list[dict[str, Any]] = []
    for i in range(len(msgs) - 1, -1, -1):
        msg = str(msgs[i] or "").strip()
        if not msg:
            continue
        t_raw = str(times[i]) if i < len(times) else ""
        hhmm = t_raw[11:16] if len(t_raw) >= 16 else "—"
        flag = str(flags[i] if i < len(flags) else "").upper()
        cat = str(cats[i] if i < len(cats) else "").upper()
        upper = msg.upper()
        if any(k in upper or k in flag for k in ["RED", "YELLOW", "SAFETY CAR", "VSC", "PENALTY", "RETIRED", "INVESTIGAT"]):
            tone = "warning"
        elif any(k in upper or k in flag for k in ["GREEN", "CLEAR", "CHEQUERED", "FASTEST", "ENABLED"]):
            tone = "positive"
        elif cat == "FLAG":
            tone = "info"
        else:
            tone = "info"
        entries.append({"time": hhmm, "message": msg, "tone": tone})
        if limit is not None and len(entries) >= limit:
            break
    return entries


def _parse_qualifying_order(sl_raw: dict[str, Any] | None) -> list[dict[str, Any]]:
    """Compute qualifying order (Q3 -> Q2 -> Q1) from TracingInsights session_laptimes."""
    if not sl_raw or not sl_raw.get("drv"):
        return []
    qs_arr = sl_raw.get("qs", [])
    deleted = sl_raw.get("del", [])
    best_by_drv: dict[str, dict[str, Any]] = {}
    for i, code in enumerate(sl_raw["drv"]):
        t = sl_raw["time"][i]
        phase = str(qs_arr[i]).upper().removeprefix("S").removeprefix("Q") if i < len(qs_arr) else "1"
        q_phase = int(phase) if phase in {"1", "2", "3"} else 1
        if code not in best_by_drv:
            best_by_drv[code] = {"code": code, "maxQ": q_phase, "bestInMaxQ": None, "bestOverall": None}
        entry = best_by_drv[code]
        if q_phase > entry["maxQ"]:
            entry["maxQ"] = q_phase
            entry["bestInMaxQ"] = None
        lap_deleted = i < len(deleted) and str(deleted[i]).lower() in {"true", "1"}
        pit_lap = any(
            i < len(sl_raw.get(key, [])) and sl_raw[key][i] not in (None, "None", "")
            for key in ("pin", "pout")
        )
        if not lap_deleted and not pit_lap and isinstance(t, (int, float)) and float(t) > 0:
            val = float(t)
            if entry["bestOverall"] is None or val < entry["bestOverall"]:
                entry["bestOverall"] = val
            if q_phase == entry["maxQ"] and (entry["bestInMaxQ"] is None or val < entry["bestInMaxQ"]):
                entry["bestInMaxQ"] = val

    ordered = sorted(
        best_by_drv.values(),
        key=lambda x: (
            -x["maxQ"],
            x["bestInMaxQ"] if x["bestInMaxQ"] is not None else 9e9,
            x["bestOverall"] if x["bestOverall"] is not None else 9e9,
        ),
    )
    return [
        {
            "position": idx,
            "code": item["code"],
            "bestTime": _fmt_lap_time(item["bestOverall"]),
            "bestSec": round(item["bestOverall"], 3) if item["bestOverall"] is not None else None,
            "qSegment": item["maxQ"],
        }
        for idx, item in enumerate(ordered, start=1)
    ]


def _parse_race_classification(
    drivers_raw: dict[str, Any] | None,
    sl_raw: dict[str, Any] | None,
    session_info: dict[str, Any] | None,
    grid_by_driver: dict[str, int] | None = None,
) -> tuple[list[dict[str, Any]], dict[str, Any] | None, float | None]:
    """Compute real race/sprint classification, fastest lap, and winning margin."""
    drv_meta: dict[str, dict[str, Any]] = {
        d["driver"]: d for d in (drivers_raw or {}).get("drivers", [])
    }

    if not sl_raw or not sl_raw.get("drv"):
        return [], None, None

    n = len(sl_raw["drv"])
    laps_by_drv: dict[str, list[dict[str, Any]]] = defaultdict(list)
    deleted = sl_raw.get("del", [])
    for i in range(n):
        code = sl_raw["drv"][i]
        laps_by_drv[code].append(
            {
                "lap": int(sl_raw["lap"][i] or 0),
                "pos": sl_raw["pos"][i],
                "time": sl_raw["time"][i],
                "deleted": i < len(deleted) and str(deleted[i]).lower() in {"true", "1"},
                "s1": sl_raw["s1"][i],
                "s2": sl_raw["s2"][i],
                "s3": sl_raw["s3"][i],
                "compound": sl_raw["compound"][i],
                "life": sl_raw["life"][i],
                "pin": sl_raw["pin"][i],
                "pout": sl_raw["pout"][i],
                "sesT": sl_raw["sesT"][i],
                "team": sl_raw["team"][i],
            }
        )

    rows: list[dict[str, Any]] = []
    fastest_lap_rec: dict[str, Any] | None = None

    for code in sorted(set(drv_meta.keys()) | set(laps_by_drv.keys())):
        dlaps = sorted(laps_by_drv.get(code, []), key=lambda x: x["lap"])
        best_sec: float | None = None
        best_lap_num: int | None = None
        for l in dlaps:
            t_val = l["time"]
            if not l["deleted"] and isinstance(t_val, (int, float)) and float(t_val) > 0:
                sec = float(t_val)
                if best_sec is None or sec < best_sec:
                    best_sec = sec
                    best_lap_num = l["lap"]

        if best_sec is not None:
            if fastest_lap_rec is None or best_sec < fastest_lap_rec["seconds"]:
                fastest_lap_rec = {
                    "code": code,
                    "seconds": round(best_sec, 3),
                    "time": _fmt_lap_time(best_sec),
                    "lap": best_lap_num,
                }

        pit_stops = sum(1 for l in dlaps if l["pin"] not in (None, "None", ""))
        laps_led = sum(1 for l in dlaps if l["pos"] == 1)
        last = dlaps[-1] if dlaps else None
        last_timed = next(
            (l for l in reversed(dlaps) if isinstance(l["time"], (int, float)) and float(l["time"]) > 0),
            last,
        )
        max_lap = last["lap"] if last else 0
        raw_pos = last["pos"] if last else None
        pos_int = int(raw_pos) if isinstance(raw_pos, (int, float)) and raw_pos > 0 else 999
        end_ses_t = float(last["sesT"]) if last and isinstance(last["sesT"], (int, float)) else 9e12
        team_name = (drv_meta.get(code, {}).get("team")) or (last["team"] if last else "")

        rows.append(
            {
                "code": code,
                "teamId": TEAM_NAME_TO_ID.get(team_name, "mcl"),
                "teamName": team_name,
                "lapsCompleted": max_lap,
                "lapsLed": laps_led,
                "_posSort": pos_int,
                "_endSesT": end_ses_t,
                "pitStops": pit_stops,
                "tyre": _map_compound(last["compound"]) if last else "M",
                "tyreAge": int(last["life"]) if last and isinstance(last["life"], (int, float)) else 0,
                "lastLap": _fmt_lap_time(last_timed["time"] if last_timed else None),
                "bestLap": _fmt_lap_time(best_sec),
                "sector1": _fmt_sector(last_timed["s1"] if last_timed else None),
                "sector2": _fmt_sector(last_timed["s2"] if last_timed else None),
                "sector3": _fmt_sector(last_timed["s3"] if last_timed else None),
            }
        )

    rows.sort(key=lambda r: (-r["lapsCompleted"], r["_posSort"], r["_endSesT"]))
    winner_laps = rows[0]["lapsCompleted"] if rows else 0
    winner_t = rows[0]["_endSesT"] if rows else 0.0
    total_laps = int((session_info or {}).get("total_laps") or winner_laps or 58)

    prev_t = winner_t
    winning_margin_sec: float | None = None
    classification: list[dict[str, Any]] = []
    for idx, r in enumerate(rows, start=1):
        laps_diff = winner_laps - r["lapsCompleted"]
        is_classified = r["lapsCompleted"] >= max(1, int(total_laps * 0.88)) and r["_posSort"] < 999
        if idx == 1:
            gap = "Leader"
            interval = "—"
            state = "running"
        elif not is_classified or r["_posSort"] == 999:
            gap = "DNF"
            interval = "—"
            state = "out"
        elif laps_diff == 0:
            delta = max(0.0, r["_endSesT"] - winner_t)
            intv = max(0.0, r["_endSesT"] - prev_t)
            if idx == 2:
                winning_margin_sec = round(delta, 3)
            gap = f"+{delta:.3f}"
            interval = f"+{intv:.3f}"
            state = "running"
            prev_t = r["_endSesT"]
        else:
            gap = f"+{laps_diff} LAP" if laps_diff == 1 else f"+{laps_diff} LAPS"
            interval = gap
            state = "running"

        grid_pos = (grid_by_driver or {}).get(r["code"], idx)
        gained = (grid_pos - idx) if state != "out" else 0

        classification.append(
            {
                "position": idx,
                "grid": grid_pos,
                "positionsGained": gained,
                "code": r["code"],
                "teamId": r["teamId"],
                "gap": gap,
                "interval": interval,
                "tyre": r["tyre"],
                "tyreAge": r["tyreAge"],
                "pitStops": r["pitStops"],
                "lastLap": r["lastLap"],
                "bestLap": r["bestLap"],
                "sector1": r["sector1"],
                "sector2": r["sector2"],
                "sector3": r["sector3"],
                "drs": False,
                "state": state,
                "lapsCompleted": r["lapsCompleted"],
                "lapsLed": r["lapsLed"],
            }
        )

    fl_out = (
        fastest_lap_rec
        if fastest_lap_rec
        else {"code": classification[0]["code"] if classification else "NOR", "seconds": None, "time": "—", "lap": None}
    )
    return classification, fl_out, winning_margin_sec


def _downsample_track_outline(corners_raw: dict[str, Any] | None, target_pts: int = 100) -> dict[str, Any] | None:
    if not corners_raw or not corners_raw.get("TrackX") or not corners_raw.get("TrackY"):
        return None
    xs = [float(v) for v in corners_raw["TrackX"]]
    ys = [float(v) for v in corners_raw["TrackY"]]
    n = min(len(xs), len(ys))
    if n < 10:
        return None
    step = max(1, n // target_pts)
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


def _downsample_lap_telemetry(tel_raw: dict[str, Any], target_pts: int = 120) -> list[dict[str, Any]]:
    tel = tel_raw.get("tel", tel_raw)
    speeds = tel.get("speed", [])
    n = len(speeds)
    if n == 0:
        return []
    indices = [round(i * (n - 1) / max(1, target_pts - 1)) for i in range(min(target_pts, n))]
    seen = set()
    uniq_idx = []
    for idx in indices:
        if idx not in seen:
            seen.add(idx)
            uniq_idx.append(idx)

    times = tel.get("time", [])
    throttles = tel.get("throttle", [])
    brakes = tel.get("brake", [])
    gears = tel.get("gear", [])
    rpms = tel.get("rpm", [])
    drs_arr = tel.get("drs", [])
    dists = tel.get("distance", [])
    rel_dists = tel.get("rel_distance", [])
    xs = tel.get("x", [])
    ys = tel.get("y", [])
    acc_xs = tel.get("acc_x", [])
    acc_ys = tel.get("acc_y", [])

    is_bool_brake = False
    if brakes:
        sample_b = [float(b) for b in brakes[: min(80, len(brakes))] if isinstance(b, (int, float, bool))]
        if sample_b and max(sample_b) <= 1.0:
            is_bool_brake = True

    samples: list[dict[str, Any]] = []
    for k, i in enumerate(uniq_idx):
        raw_brake = brakes[i] if i < len(brakes) else 0
        brake_pct = float(raw_brake) * 100.0 if (isinstance(raw_brake, bool) or is_bool_brake) else float(raw_brake)
        samples.append(
            {
                "idx": k,
                "pct": round(float(rel_dists[i]) * 100.0, 2) if i < len(rel_dists) and rel_dists[i] is not None else round(k * 100.0 / max(1, len(uniq_idx) - 1), 2),
                "time": round(float(times[i]), 3) if i < len(times) else 0.0,
                "distance": round(float(dists[i]), 1) if i < len(dists) else 0.0,
                "speed": round(float(speeds[i]), 1),
                "throttle": round(max(0.0, min(100.0, float(throttles[i]))) if i < len(throttles) else 0.0, 1),
                "brake": round(max(0.0, min(100.0, brake_pct)), 1),
                "gear": int(gears[i]) if i < len(gears) and gears[i] is not None else 1,
                "rpm": round(float(rpms[i])) if i < len(rpms) and rpms[i] is not None else 0,
                "drs": int(drs_arr[i]) if i < len(drs_arr) and drs_arr[i] is not None else 0,
                "accX": round(float(acc_xs[i]), 2) if i < len(acc_xs) and acc_xs[i] is not None else 0.0,
                "accY": round(float(acc_ys[i]), 2) if i < len(acc_ys) and acc_ys[i] is not None else 0.0,
                "x": round(float(xs[i]), 1) if i < len(xs) and xs[i] is not None else 0.0,
                "y": round(float(ys[i]), 1) if i < len(ys) and ys[i] is not None else 0.0,
            }
        )
    return samples


def _parse_iso_utc(raw: str | None) -> datetime | None:
    if not raw:
        return None
    s = str(raw).strip()
    if not s:
        return None
    if s.endswith("Z"):
        s = s[:-1] + "+00:00"
    try:
        dt = datetime.fromisoformat(s)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc)
    except ValueError:
        return None


def build_round_timeline(
    round_meta: dict[str, Any],
    drivers_raw: dict[str, Any] | None,
    sl_raw: dict[str, Any] | None,
    session_info: dict[str, Any] | None,
    team_radio_raw: dict[str, Any] | None,
    grid_by_driver: dict[str, int] | None = None,
) -> dict[str, Any]:
    """Build per-lap live-timing replay rows, pit-stop events, and lap-synced team radio."""
    all_codes = sorted(
        {d["driver"] for d in (drivers_raw or {}).get("drivers", [])}
        | set((sl_raw or {}).get("drv", []))
    )
    if not sl_raw or not sl_raw.get("drv"):
        return {
            "round": round_meta["round"],
            "raceName": round_meta["name"],
            "totalLaps": int((session_info or {}).get("total_laps") or 58),
            "laps": {},
            "pitStops": [],
            "teamRadio": [],
        }

    n = len(sl_raw["drv"])
    by_drv: dict[str, dict[int, dict[str, Any]]] = defaultdict(dict)
    deleted = sl_raw.get("del", [])
    max_lap_seen = 0

    for i in range(n):
        code = str(sl_raw["drv"][i])
        lap = int(sl_raw["lap"][i] or 0)
        if lap <= 0:
            continue
        if lap > max_lap_seen:
            max_lap_seen = lap
        by_drv[code][lap] = {
            "lap": lap,
            "pos": sl_raw["pos"][i],
            "time": sl_raw["time"][i],
            "deleted": i < len(deleted) and str(deleted[i]).lower() in {"true", "1"},
            "s1": sl_raw["s1"][i],
            "s2": sl_raw["s2"][i],
            "s3": sl_raw["s3"][i],
            "compound": _map_compound(sl_raw["compound"][i]),
            "life": int(sl_raw["life"][i]) if isinstance(sl_raw["life"][i], (int, float)) else 0,
            "pin": sl_raw["pin"][i],
            "pout": sl_raw["pout"][i],
            "sesT": float(sl_raw["sesT"][i]) if isinstance(sl_raw["sesT"][i], (int, float)) else None,
        }

    total_laps = max(max_lap_seen, int((session_info or {}).get("total_laps") or 0))

    # Extract real pit-stop events and cumulative pit counts per driver
    pit_stops: list[dict[str, Any]] = []
    pit_counts_cumulative: dict[str, dict[int, int]] = defaultdict(dict)
    pit_laps_by_drv: dict[str, set[int]] = defaultdict(set)

    for code in all_codes:
        drv_laps = by_drv.get(code, {})
        stop_num = 0
        sorted_laps = sorted(drv_laps.keys())
        for idx_l, lap_num in enumerate(sorted_laps):
            row = drv_laps[lap_num]
            has_pin = row["pin"] not in (None, "None", "")
            if has_pin:
                stop_num += 1
                pit_laps_by_drv[code].add(lap_num)
                pin_val = float(row["pin"])
                next_row = drv_laps.get(lap_num + 1)
                if next_row is None and idx_l + 1 < len(sorted_laps):
                    next_row = drv_laps[sorted_laps[idx_l + 1]]
                pout_val = (
                    float(next_row["pout"])
                    if next_row and next_row["pout"] not in (None, "None", "")
                    else None
                )
                duration_sec = (
                    round(pout_val - pin_val, 3)
                    if pout_val is not None and 0 < (pout_val - pin_val) < 120.0
                    else None
                )
                pit_stops.append(
                    {
                        "lap": lap_num,
                        "code": code,
                        "stopNumber": stop_num,
                        "compoundFrom": row["compound"],
                        "compoundTo": next_row["compound"] if next_row else row["compound"],
                        "durationSec": duration_sec,
                        "sessionTimeSec": round(pout_val if pout_val is not None else pin_val, 2),
                    }
                )
            pit_counts_cumulative[code][lap_num] = stop_num

    pit_stops.sort(key=lambda x: (x["lap"], x["sessionTimeSec"]))

    # Precompute running best lap & max lap per driver
    best_so_far: dict[str, dict[int, float | None]] = defaultdict(dict)
    drv_max_lap: dict[str, int] = {code: max(by_drv[code].keys(), default=0) for code in all_codes}
    for code in all_codes:
        cur_best: float | None = None
        for lap_num in range(1, total_laps + 1):
            row = by_drv.get(code, {}).get(lap_num)
            if row and not row["deleted"] and isinstance(row["time"], (int, float)) and float(row["time"]) > 0:
                val = float(row["time"])
                if cur_best is None or val < cur_best:
                    cur_best = val
            best_so_far[code][lap_num] = cur_best

    # Build per-lap classification snapshots
    laps_out: dict[str, list[dict[str, Any]]] = {}
    leader_lap_end_t: list[tuple[int, float]] = []

    for lap_num in range(1, total_laps + 1):
        active_rows: list[dict[str, Any]] = []
        retired_rows: list[dict[str, Any]] = []

        for code in all_codes:
            drv_laps = by_drv.get(code, {})
            if lap_num in drv_laps:
                r = drv_laps[lap_num]
                raw_pos = r["pos"]
                pos_int = int(raw_pos) if isinstance(raw_pos, (int, float)) and raw_pos > 0 else 999
                active_rows.append(
                    {
                        "code": code,
                        "posSort": pos_int,
                        "sesT": r["sesT"] if r["sesT"] is not None else 9e12,
                        "row": r,
                        "lapsCompleted": lap_num,
                    }
                )
            else:
                # A missing numbered lap may be a lapped finisher or a data gap.
                # Never pull a future lap into an earlier replay frame.
                last_lap = max((lap for lap in drv_laps if lap <= lap_num), default=0)
                last_r = drv_laps.get(last_lap) if last_lap > 0 else None
                retired_rows.append(
                    {
                        "code": code,
                        "lastLapNum": last_lap,
                        "row": last_r,
                    }
                )

        active_rows.sort(key=lambda x: (x["posSort"], x["sesT"], x["code"]))
        retired_rows.sort(key=lambda x: (
            -x["lastLapNum"],
            float((x["row"] or {}).get("pos"))
            if isinstance((x["row"] or {}).get("pos"), (int, float)) else 999,
            x["code"],
        ))

        leader_t = active_rows[0]["sesT"] if active_rows and active_rows[0]["sesT"] < 9e11 else None
        if leader_t is not None:
            leader_lap_end_t.append((lap_num, leader_t))

        lap_entries: list[dict[str, Any]] = []
        prev_t = leader_t
        for idx, item in enumerate(active_rows, start=1):
            code = item["code"]
            r = item["row"]
            ses_t = item["sesT"] if item["sesT"] < 9e11 else None
            grid_pos = (grid_by_driver or {}).get(code, idx)
            if idx == 1:
                gap = "Leader"
                interval = "—"
            elif leader_t is not None and ses_t is not None:
                delta = max(0.0, ses_t - leader_t)
                intv = max(0.0, ses_t - (prev_t or leader_t))
                gap = f"+{delta:.3f}"
                interval = f"+{intv:.3f}"
                prev_t = ses_t
            else:
                gap = "—"
                interval = "—"

            in_pit = lap_num in pit_laps_by_drv.get(code, set())
            best_sec = best_so_far[code].get(lap_num)
            lap_entries.append(
                {
                    "pos": idx,
                    "code": code,
                    "gridPos": grid_pos,
                    "positionsGained": grid_pos - idx,
                    "gap": gap,
                    "interval": interval,
                    "lastLap": _fmt_lap_time(r["time"]),
                    "bestLap": _fmt_lap_time(best_sec),
                    "sector1": _fmt_sector(r["s1"]),
                    "sector2": _fmt_sector(r["s2"]),
                    "sector3": _fmt_sector(r["s3"]),
                    "tyre": r["compound"],
                    "tyreAge": r["life"],
                    "pitStops": pit_counts_cumulative[code].get(lap_num, 0),
                    "state": "pit" if in_pit else "running",
                    "lapsCompleted": lap_num,
                    "sessionTimeSec": round(ses_t, 2) if ses_t is not None else None,
                }
            )

        for offset_idx, item in enumerate(retired_rows, start=len(active_rows) + 1):
            code = item["code"]
            last_lap = item["lastLapNum"]
            last_r = item["row"]
            grid_pos = (grid_by_driver or {}).get(code, offset_idx)
            laps_behind = lap_num - last_lap
            # A lapped driver's final crossing occurs after the leader's crossing,
            # despite having a smaller lap number. A later recorded lap also
            # proves that a missing lap in this frame is not a retirement.
            is_lapped_only = last_lap > 0 and (
                drv_max_lap[code] > lap_num
                or (leader_t is not None and last_r is not None
                    and last_r["sesT"] is not None and last_r["sesT"] >= leader_t)
            )
            best_sec = best_so_far[code].get(last_lap) if last_lap > 0 else None
            lap_entries.append(
                {
                    "pos": offset_idx,
                    "code": code,
                    "gridPos": grid_pos,
                    "positionsGained": grid_pos - offset_idx,
                    "gap": f"+{laps_behind} LAP{'S' if laps_behind != 1 else ''}" if is_lapped_only else "DNF",
                    "interval": "—",
                    "lastLap": _fmt_lap_time(last_r["time"]) if last_r else "—",
                    "bestLap": _fmt_lap_time(best_sec),
                    "sector1": _fmt_sector(last_r["s1"]) if last_r else "—",
                    "sector2": _fmt_sector(last_r["s2"]) if last_r else "—",
                    "sector3": _fmt_sector(last_r["s3"]) if last_r else "—",
                    "tyre": last_r["compound"] if last_r else "M",
                    "tyreAge": last_r["life"] if last_r else 0,
                    "pitStops": pit_counts_cumulative[code].get(last_lap, 0) if last_lap > 0 else 0,
                    "state": "running" if is_lapped_only else "out",
                    "lapsCompleted": last_lap,
                    "sessionTimeSec": round(last_r["sesT"], 2) if last_r and last_r["sesT"] is not None else None,
                }
            )

        laps_out[str(lap_num)] = lap_entries

    # Parse real team_radio.json mapped to lap & sessionTimeSec
    team_radio: list[dict[str, Any]] = []
    t0_dt = _parse_iso_utc((session_info or {}).get("t0_date"))
    if team_radio_raw and team_radio_raw.get("drv"):
        drvs = team_radio_raw.get("drv", [])
        dates = team_radio_raw.get("date", [])
        files = team_radio_raw.get("file", [])
        urls = team_radio_raw.get("url", [])
        ti_folder_enc = urllib.parse.quote(round_meta["ti_folder"])

        for i in range(len(drvs)):
            code = str(drvs[i]).upper()
            dt = _parse_iso_utc(dates[i] if i < len(dates) else None)
            file_rel = str(files[i] if i < len(files) else "").lstrip("/")
            f1_url = str(urls[i] if i < len(urls) else "")
            rel_sec = (dt - t0_dt).total_seconds() if (dt and t0_dt) else 0.0

            matched_lap = 1
            if leader_lap_end_t:
                if rel_sec < leader_lap_end_t[0][1] - 180.0:
                    matched_lap = 0
                else:
                    matched_lap = leader_lap_end_t[-1][0]
                    for l_num, l_end_t in leader_lap_end_t:
                        if rel_sec <= l_end_t:
                            matched_lap = l_num
                            break

            audio_url = f"{RAW_BASE_URL}/{ti_folder_enc}/Race/{file_rel}" if file_rel else f1_url
            team_radio.append(
                {
                    "id": f"tr-{round_meta['round']}-{i}",
                    "lap": matched_lap,
                    "code": code,
                    "timeLabel": dt.strftime("%H:%M:%S") if dt else "—",
                    "sessionTimeSec": round(rel_sec, 1),
                    "file": file_rel,
                    "audioUrl": audio_url,
                    "f1Url": f1_url,
                }
            )
        team_radio.sort(key=lambda x: (x["sessionTimeSec"], x["lap"]))

    return {
        "round": round_meta["round"],
        "raceName": round_meta["name"],
        "circuitId": round_meta["circuitId"],
        "totalLaps": total_laps,
        "laps": laps_out,
        "pitStops": pit_stops,
        "teamRadio": team_radio,
    }


def _fetch_round_bundle(round_meta: dict[str, Any], cache_dir: Path) -> dict[str, Any]:
    gp = round_meta["ti_folder"]
    race_files = [
        "drivers.json",
        "session_info.json",
        "rcm.json",
        "weather.json",
        "overtakes.json",
        "corners.json",
        "session_laptimes.json",
        "team_radio.json",
    ]
    race_data = {fn: fetch_or_cache_json([gp, "Race", fn], cache_dir) for fn in race_files}
    quali_sl = fetch_or_cache_json([gp, "Qualifying", "session_laptimes.json"], cache_dir)
    sprint_sl = (
        fetch_or_cache_json([gp, "Sprint", "session_laptimes.json"], cache_dir)
        if round_meta["hasSprint"]
        else None
    )
    sprint_drv = (
        fetch_or_cache_json([gp, "Sprint", "drivers.json"], cache_dir)
        if round_meta["hasSprint"]
        else None
    )
    sprint_info = (
        fetch_or_cache_json([gp, "Sprint", "session_info.json"], cache_dir)
        if round_meta["hasSprint"]
        else None
    )
    sprint_quali_sl = (
        fetch_or_cache_json([gp, "Sprint Qualifying", "session_laptimes.json"], cache_dir)
        if round_meta["hasSprint"]
        else None
    )
    return {
        "meta": round_meta,
        "race": race_data,
        "quali_sl": quali_sl,
        "sprint_sl": sprint_sl,
        "sprint_drv": sprint_drv,
        "sprint_info": sprint_info,
        "sprint_quali_sl": sprint_quali_sl,
    }


def _pick_representative_lap(sl_raw: dict[str, Any], driver_code: str) -> int | None:
    candidates: list[tuple[float, int]] = []
    for i, drv in enumerate(sl_raw.get("drv", [])):
        if drv != driver_code:
            continue
        lap = int(sl_raw["lap"][i] or 0)
        t = sl_raw["time"][i]
        pin = sl_raw["pin"][i]
        pout = sl_raw["pout"][i]
        if lap >= 2 and isinstance(t, (int, float)) and float(t) > 0 and pin in (None, "None", "") and pout in (None, "None", ""):
            candidates.append((float(t), lap))
    if candidates:
        candidates.sort()
        return candidates[0][1]
    any_laps = [int(sl_raw["lap"][i]) for i, d in enumerate(sl_raw.get("drv", [])) if d == driver_code and sl_raw["lap"][i]]
    return any_laps[0] if any_laps else None


def run_2026_ingest(
    cache_dir: Path = DEFAULT_CACHE_DIR,
    generated_dir: Path = DEFAULT_GENERATED_DIR,
) -> dict[str, Any]:
    """Fetch/cache all 22 2026 GPs from TracingInsights/2026 and write SSR fallback JSONs."""
    cache_dir.mkdir(parents=True, exist_ok=True)
    generated_dir.mkdir(parents=True, exist_ok=True)

    with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
        bundles = list(pool.map(lambda m: _fetch_round_bundle(m, cache_dir), CALENDAR_2026))

    driver_pts: dict[str, float] = defaultdict(float)
    driver_race_pts: dict[str, float] = defaultdict(float)
    driver_sprint_pts: dict[str, float] = defaultdict(float)
    driver_wins: dict[str, int] = defaultdict(int)
    driver_sprint_wins: dict[str, int] = defaultdict(int)
    driver_podiums: dict[str, int] = defaultdict(int)
    driver_poles: dict[str, int] = defaultdict(int)
    driver_sprint_poles: dict[str, int] = defaultdict(int)
    driver_fls: dict[str, int] = defaultdict(int)
    driver_overtakes: dict[str, int] = defaultdict(int)
    driver_points_finishes: dict[str, int] = defaultdict(int)
    driver_dnfs: dict[str, int] = defaultdict(int)
    driver_starts: dict[str, int] = defaultdict(int)
    driver_laps_completed: dict[str, int] = defaultdict(int)
    driver_laps_led: dict[str, int] = defaultdict(int)
    driver_pos_gained: dict[str, int] = defaultdict(int)
    driver_finishes: dict[str, list[int]] = defaultdict(list)
    driver_grids: dict[str, list[int]] = defaultdict(list)
    driver_team: dict[str, str] = {}
    driver_identity: dict[str, dict[str, Any]] = {}

    # Per-driver round series
    drv_pts_by_round: dict[str, list[float]] = defaultdict(list)
    drv_rank_by_round: dict[str, list[int]] = defaultdict(list)
    drv_wins_by_round: dict[str, list[int]] = defaultdict(list)
    drv_pods_by_round: dict[str, list[int]] = defaultdict(list)
    drv_poles_by_round: dict[str, list[int]] = defaultdict(list)
    drv_led_by_round: dict[str, list[int]] = defaultdict(list)
    drv_grid_to_finish: dict[str, list[dict[str, Any]]] = defaultdict(list)

    constructor_pts: dict[str, float] = defaultdict(float)
    constructor_race_pts: dict[str, float] = defaultdict(float)
    constructor_sprint_pts: dict[str, float] = defaultdict(float)
    constructor_wins: dict[str, int] = defaultdict(int)
    constructor_podiums: dict[str, int] = defaultdict(int)
    constructor_poles: dict[str, int] = defaultdict(int)
    constructor_pts_finishes: dict[str, int] = defaultdict(int)
    constructor_dnfs: dict[str, int] = defaultdict(int)
    constructor_laps: dict[str, int] = defaultdict(int)
    constructor_mileage: dict[str, float] = defaultdict(float)
    con_pts_by_round: dict[str, list[float]] = defaultdict(list)
    con_rank_by_round: dict[str, list[int]] = defaultdict(list)
    con_race_pts_by_round: dict[str, list[float]] = defaultdict(list)
    con_sprint_pts_by_round: dict[str, list[float]] = defaultdict(list)

    rounds_out: list[dict[str, Any]] = []
    fastest_laps_table: list[dict[str, Any]] = []

    largest_margin: dict[str, Any] | None = None
    closest_margin: dict[str, Any] | None = None
    biggest_comeback: dict[str, Any] | None = None

    for b in bundles:
        meta = b["meta"]
        race = b["race"]
        drivers_raw = race["drivers.json"]
        sl_raw = race["session_laptimes.json"]
        si_raw = race["session_info.json"]
        rcm_raw = race["rcm.json"]
        weather_raw = race["weather.json"]
        overtakes_raw = race["overtakes.json"]
        corners_raw = race["corners.json"]

        for d in (drivers_raw or {}).get("drivers", []):
            code = d["driver"]
            tid = TEAM_NAME_TO_ID.get(d["team"])
            if tid:
                driver_team[code] = tid
            if code not in driver_identity:
                fn = str(d.get("fn") or "").strip()
                ln = str(d.get("ln") or "").strip()
                dn_raw = str(d.get("dn") or "").strip()
                driver_identity[code] = {
                    "firstName": fn or code,
                    "lastName": ln or code,
                    "fullName": f"{fn} {ln}".strip() or code,
                    "number": int(dn_raw) if dn_raw.isdigit() else 0,
                }

        quali_order = _parse_qualifying_order(b["quali_sl"])
        grid_by_driver = {q["code"]: q["position"] for q in quali_order}
        pole_code = quali_order[0]["code"] if quali_order else None
        if pole_code:
            driver_poles[pole_code] += 1
            pole_team = driver_team.get(pole_code)
            if pole_team:
                constructor_poles[pole_team] += 1

        sprint_quali_order = _parse_qualifying_order(b["sprint_quali_sl"])
        sprint_pole_code = sprint_quali_order[0]["code"] if sprint_quali_order else None
        if sprint_pole_code:
            driver_sprint_poles[sprint_pole_code] += 1

        classification, fastest_lap, winning_margin_sec = _parse_race_classification(
            drivers_raw, sl_raw, si_raw, grid_by_driver
        )
        if fastest_lap and fastest_lap["code"] and fastest_lap.get("seconds"):
            driver_fls[fastest_lap["code"]] += 1
            fastest_laps_table.append(
                {
                    "round": meta["round"],
                    "raceName": meta["name"],
                    "circuitId": meta["circuitId"],
                    "driverCode": fastest_lap["code"],
                    "teamId": driver_team.get(fastest_lap["code"], "mer"),
                    "fastestLap": fastest_lap["time"],
                    "fastestLapSec": fastest_lap["seconds"],
                    "lapNumber": fastest_lap.get("lap"),
                }
            )

        round_drv_race_pts: dict[str, float] = defaultdict(float)
        round_drv_sprint_pts: dict[str, float] = defaultdict(float)
        round_con_race_pts: dict[str, float] = defaultdict(float)
        round_con_sprint_pts: dict[str, float] = defaultdict(float)
        round_drv_win: dict[str, int] = defaultdict(int)
        round_drv_pod: dict[str, int] = defaultdict(int)
        round_drv_led: dict[str, int] = defaultdict(int)

        for row in classification:
            pos = row["position"]
            code = row["code"]
            tid = driver_team.get(code, row["teamId"])
            driver_starts[code] += 1
            driver_laps_completed[code] += row["lapsCompleted"]
            driver_laps_led[code] += row["lapsLed"]
            round_drv_led[code] = row["lapsLed"]
            driver_finishes[code].append(pos if row["state"] != "out" else 99)
            driver_grids[code].append(row["grid"])
            constructor_laps[tid] += row["lapsCompleted"]
            constructor_mileage[tid] += row["lapsCompleted"] * meta["lengthKm"]

            pts = 0.0
            if row["state"] != "out" and 1 <= pos <= len(RACE_POINTS):
                pts = float(RACE_POINTS[pos - 1])
                driver_pts[code] += pts
                driver_race_pts[code] += pts
                round_drv_race_pts[code] += pts
                driver_points_finishes[code] += 1
                constructor_pts[tid] += pts
                constructor_race_pts[tid] += pts
                round_con_race_pts[tid] += pts
                constructor_pts_finishes[tid] += 1
            if row["state"] == "out":
                driver_dnfs[code] += 1
                constructor_dnfs[tid] += 1
            else:
                driver_pos_gained[code] += row["positionsGained"]
                if biggest_comeback is None or row["positionsGained"] > biggest_comeback["gained"]:
                    biggest_comeback = {
                        "code": code,
                        "round": meta["round"],
                        "raceName": meta["name"],
                        "grid": row["grid"],
                        "finish": pos,
                        "gained": row["positionsGained"],
                    }

            if pos == 1:
                driver_wins[code] += 1
                round_drv_win[code] = 1
                constructor_wins[tid] += 1
            if 1 <= pos <= 3:
                driver_podiums[code] += 1
                round_drv_pod[code] = 1
                constructor_podiums[tid] += 1

            drv_grid_to_finish[code].append(
                {
                    "round": meta["round"],
                    "raceName": meta["name"],
                    "grid": row["grid"],
                    "finish": pos if row["state"] != "out" else None,
                    "status": "DNF" if row["state"] == "out" else f"P{pos}",
                    "gained": row["positionsGained"],
                    "points": pts,
                    "lapsLed": row["lapsLed"],
                }
            )

        if winning_margin_sec is not None and classification:
            margin_rec = {
                "round": meta["round"],
                "raceName": meta["name"],
                "winnerCode": classification[0]["code"],
                "runnerUpCode": classification[1]["code"] if len(classification) > 1 else "",
                "marginSec": winning_margin_sec,
            }
            if largest_margin is None or winning_margin_sec > largest_margin["marginSec"]:
                largest_margin = margin_rec
            if closest_margin is None or winning_margin_sec < closest_margin["marginSec"]:
                closest_margin = margin_rec

        sprint_class: list[dict[str, Any]] = []
        sprint_winner_code: str | None = None
        if meta["hasSprint"] and b["sprint_sl"]:
            s_grid = {q["code"]: q["position"] for q in sprint_quali_order}
            sprint_class, _, _ = _parse_race_classification(
                b["sprint_drv"] or drivers_raw,
                b["sprint_sl"],
                b["sprint_info"],
                s_grid,
            )
            if sprint_class:
                sprint_winner_code = sprint_class[0]["code"]
                driver_sprint_wins[sprint_winner_code] += 1
            for row in sprint_class:
                pos = row["position"]
                code = row["code"]
                tid = driver_team.get(code, row["teamId"])
                if row["state"] != "out" and 1 <= pos <= len(SPRINT_POINTS):
                    spts = float(SPRINT_POINTS[pos - 1])
                    driver_pts[code] += spts
                    driver_sprint_pts[code] += spts
                    round_drv_sprint_pts[code] += spts
                    constructor_pts[tid] += spts
                    constructor_sprint_pts[tid] += spts
                    round_con_sprint_pts[tid] += spts

        round_overtakes: dict[str, int] = {}
        if overtakes_raw and overtakes_raw.get("drivers") and overtakes_raw.get("totals"):
            ov_drvs = overtakes_raw["drivers"]
            ov_made = overtakes_raw["totals"].get("made", [])
            for idx, code in enumerate(ov_drvs):
                made = int(ov_made[idx]) if idx < len(ov_made) else 0
                round_overtakes[code] = made
                driver_overtakes[code] += made

        all_drv_codes = sorted(set(driver_team.keys()) | set(driver_pts.keys()))
        drv_standings_snap = sorted(
            [
                {
                    "position": 0,
                    "code": code,
                    "points": round(driver_pts[code], 1),
                    "racePoints": round(driver_race_pts[code], 1),
                    "sprintPoints": round(driver_sprint_pts[code], 1),
                    "wins": driver_wins[code],
                    "podiums": driver_podiums[code],
                }
                for code in all_drv_codes
            ],
            key=lambda x: (-x["points"], -x["wins"], -x["podiums"], x["code"]),
        )
        for i, row in enumerate(drv_standings_snap, start=1):
            row["position"] = i
            code = row["code"]
            drv_pts_by_round[code].append(row["points"])
            drv_rank_by_round[code].append(i)
            drv_wins_by_round[code].append(round_drv_win[code])
            drv_pods_by_round[code].append(round_drv_pod[code])
            drv_poles_by_round[code].append(1 if code == pole_code else 0)
            drv_led_by_round[code].append(round_drv_led[code])

        all_team_ids = sorted(set(TEAM_NAME_TO_ID.values()))
        con_standings_snap = sorted(
            [
                {
                    "position": 0,
                    "teamId": tid,
                    "points": round(constructor_pts[tid], 1),
                    "racePoints": round(constructor_race_pts[tid], 1),
                    "sprintPoints": round(constructor_sprint_pts[tid], 1),
                    "wins": constructor_wins[tid],
                }
                for tid in all_team_ids
            ],
            key=lambda x: (-x["points"], -x["wins"], x["teamId"]),
        )
        for i, row in enumerate(con_standings_snap, start=1):
            row["position"] = i
            tid = row["teamId"]
            con_pts_by_round[tid].append(row["points"])
            con_rank_by_round[tid].append(i)
            con_race_pts_by_round[tid].append(round(round_con_race_pts[tid], 1))
            con_sprint_pts_by_round[tid].append(round(round_con_sprint_pts[tid], 1))

        weather = _parse_weather(weather_raw)
        rcm = _parse_rcm(rcm_raw)
        track_outline = _downsample_track_outline(corners_raw, target_pts=100)
        total_laps = int((si_raw or {}).get("total_laps") or (classification[0]["lapsCompleted"] if classification else 58))
        total_pits = sum(row["pitStops"] for row in classification)

        rounds_out.append(
            {
                "round": meta["round"],
                "tiFolder": meta["ti_folder"],
                "name": meta["name"],
                "circuitId": meta["circuitId"],
                "date": meta["date"],
                "dateRange": meta["dateRange"],
                "hasSprint": meta["hasSprint"],
                "status": "completed",
                "totalLaps": total_laps,
                "poleCode": pole_code,
                "winnerCode": classification[0]["code"] if classification else None,
                "sprintPoleCode": sprint_pole_code,
                "sprintWinnerCode": sprint_winner_code,
                "winningMarginSec": winning_margin_sec,
                "fastestLap": fastest_lap,
                "totalPitStops": total_pits,
                "totalOvertakes": sum(round_overtakes.values()),
                "weather": weather,
                "raceControlLog": rcm,
                "classification": classification,
                "sprintClassification": sprint_class[:10] if sprint_class else [],
                "driverStandingsAfterRound": drv_standings_snap,
                "constructorStandingsAfterRound": con_standings_snap,
                "trackOutline": track_outline,
            }
        )

    final_drv_standings = rounds_out[-1]["driverStandingsAfterRound"] if rounds_out else []
    final_con_standings = rounds_out[-1]["constructorStandingsAfterRound"] if rounds_out else []

    # Compute Head-to-Head vs Teammate, SPS, TMS, Finish Distribution
    team_drivers: dict[str, list[str]] = defaultdict(list)
    for code, tid in sorted(driver_team.items()):
        team_drivers[tid].append(code)

    teammate_of: dict[str, str] = {}
    for tid, members in team_drivers.items():
        ranked_members = sorted(members, key=lambda c: (-driver_starts[c], -driver_pts[c], c))
        if len(ranked_members) >= 2:
            teammate_of[ranked_members[0]] = ranked_members[1]
            teammate_of[ranked_members[1]] = ranked_members[0]
            for sub_code in ranked_members[2:]:
                teammate_of[sub_code] = ranked_members[0]

    max_driver_pts = max((driver_pts[c] for c in driver_team), default=1.0) or 1.0
    driver_analytics: dict[str, Any] = {}

    for row in final_drv_standings:
        code = row["code"]
        tid = driver_team.get(code, "mcl")
        mate = teammate_of.get(code)
        team_total = constructor_pts.get(tid, 0.0) or 1.0
        team_share_pct = round((driver_pts[code] / team_total) * 100.0, 1)
        mate_pts = driver_pts.get(mate, 0.0) if mate else 0.0
        starts = driver_starts[code] or 1

        # Teammate H2H across all 22 rounds
        race_h2h_w = 0
        race_h2h_l = 0
        quali_h2h_w = 0
        quali_h2h_l = 0
        if mate:
            for r_obj in rounds_out:
                cls_map = {c["code"]: c for c in r_obj["classification"]}
                if code in cls_map and mate in cls_map:
                    c1, c2 = cls_map[code], cls_map[mate]
                    p1 = c1["position"] if c1["state"] != "out" else 99
                    p2 = c2["position"] if c2["state"] != "out" else 99
                    if p1 < p2:
                        race_h2h_w += 1
                    elif p2 < p1:
                        race_h2h_l += 1
                    if c1["grid"] < c2["grid"]:
                        quali_h2h_w += 1
                    elif c2["grid"] < c1["grid"]:
                        quali_h2h_l += 1

        valid_finishes = [p for p in driver_finishes[code] if p < 99]
        avg_finish = round(sum(valid_finishes) / len(valid_finishes), 2) if valid_finishes else 22.0
        avg_grid = round(sum(driver_grids[code]) / len(driver_grids[code]), 2) if driver_grids[code] else 22.0
        best_finish = min(valid_finishes) if valid_finishes else None

        # Finish distribution P1..P22 + NC
        dist_counts: dict[str, int] = defaultdict(int)
        for p in driver_finishes[code]:
            key = "NC" if p >= 99 else f"P{p}"
            dist_counts[key] += 1
        finish_dist = [
            {"bucket": f"P{pos}", "count": dist_counts.get(f"P{pos}", 0)}
            for pos in range(1, 23)
            if dist_counts.get(f"P{pos}", 0) > 0
        ]
        if dist_counts.get("NC", 0) > 0:
            finish_dist.append({"bucket": "NC", "count": dist_counts["NC"]})

        # SPS (0-100): Points Share 40% + Podium/Win Ratio 25% + Avg Finish 20% + Reliability 15%
        pts_norm = min(1.0, driver_pts[code] / max_driver_pts)
        pod_norm = min(1.0, driver_podiums[code] / max(1, starts * 0.8))
        fin_norm = max(0.0, (22.0 - avg_finish) / 21.0)
        rel_norm = max(0.0, 1.0 - (driver_dnfs[code] / starts))
        sps = round((pts_norm * 40 + pod_norm * 25 + fin_norm * 20 + rel_norm * 15), 1)

        # TMS (0-100): Race H2H 35% + Quali H2H 35% + Team Points Share 30%
        race_h2h_pct = race_h2h_w / max(1, race_h2h_w + race_h2h_l)
        quali_h2h_pct = quali_h2h_w / max(1, quali_h2h_w + quali_h2h_l)
        share_norm = min(1.0, team_share_pct / 75.0)
        tms = round((race_h2h_pct * 35 + quali_h2h_pct * 35 + share_norm * 30), 1)

        ident = driver_identity.get(code, {"firstName": code, "lastName": code, "fullName": code, "number": 0})
        driver_analytics[code] = {
            "code": code,
            "firstName": ident["firstName"],
            "lastName": ident["lastName"],
            "fullName": ident["fullName"],
            "number": ident["number"],
            "teamId": tid,
            "teammateCode": mate,
            "isRookie": code in ROOKIE_CODES_2026,
            "rank": row["position"],
            "points": row["points"],
            "racePoints": row["racePoints"],
            "sprintPoints": row["sprintPoints"],
            "wins": driver_wins[code],
            "sprintWins": driver_sprint_wins[code],
            "podiums": driver_podiums[code],
            "poles": driver_poles[code],
            "sprintPoles": driver_sprint_poles[code],
            "fastestLaps": driver_fls[code],
            "pointsFinishes": driver_points_finishes[code],
            "dnfs": driver_dnfs[code],
            "starts": driver_starts[code],
            "lapsCompleted": driver_laps_completed[code],
            "lapsLed": driver_laps_led[code],
            "overtakesMade": driver_overtakes[code],
            "positionsGainedTotal": driver_pos_gained[code],
            "bestFinish": best_finish,
            "avgFinish": avg_finish,
            "avgGrid": avg_grid,
            "sps": sps,
            "spsGrade": _score_to_grade(sps),
            "tms": tms,
            "tmsGrade": _score_to_grade(tms),
            "teamSharePct": team_share_pct,
            "leadVsTeammate": round(driver_pts[code] - mate_pts, 1),
            "avgPointsVsTeammate": round((driver_pts[code] - mate_pts) / starts, 2),
            "raceH2H": {"wins": race_h2h_w, "losses": race_h2h_l},
            "qualiH2H": {"wins": quali_h2h_w, "losses": quali_h2h_l},
            "finishDistribution": finish_dist,
            "gridToFinish": drv_grid_to_finish[code],
            "pointsByRound": drv_pts_by_round[code],
            "rankByRound": drv_rank_by_round[code],
            "winsByRound": drv_wins_by_round[code],
            "podiumsByRound": drv_pods_by_round[code],
            "polesByRound": drv_poles_by_round[code],
            "lapsLedByRound": drv_led_by_round[code],
        }

    constructor_analytics: dict[str, Any] = {}
    for row in final_con_standings:
        tid = row["teamId"]
        constructor_analytics[tid] = {
            "teamId": tid,
            "chassis": TEAM_CHASSIS_2026.get(tid, tid.upper()),
            "rank": row["position"],
            "points": row["points"],
            "racePoints": row["racePoints"],
            "sprintPoints": row["sprintPoints"],
            "wins": constructor_wins[tid],
            "podiums": constructor_podiums[tid],
            "poles": constructor_poles[tid],
            "pointsFinishes": constructor_pts_finishes[tid],
            "dnfs": constructor_dnfs[tid],
            "lapsCompleted": constructor_laps[tid],
            "mileageKm": round(constructor_mileage[tid], 1),
            "drivers": team_drivers.get(tid, []),
            "pointsByRound": con_pts_by_round[tid],
            "rankByRound": con_rank_by_round[tid],
            "racePointsByRound": con_race_pts_by_round[tid],
            "sprintPointsByRound": con_sprint_pts_by_round[tid],
        }

    most_wins = max(driver_wins.items(), key=lambda kv: kv[1], default=("ANT", 0))
    most_pods = max(driver_podiums.items(), key=lambda kv: kv[1], default=("ANT", 0))
    most_poles = max(driver_poles.items(), key=lambda kv: kv[1], default=("ANT", 0))
    most_fls = max(driver_fls.items(), key=lambda kv: kv[1], default=("ANT", 0))
    most_ov = max(driver_overtakes.items(), key=lambda kv: kv[1], default=("VER", 0))
    best_avg_fin = min(driver_analytics.values(), key=lambda d: d["avgFinish"])
    most_pos_gained = max(driver_analytics.values(), key=lambda d: d["positionsGainedTotal"])
    top_mileage_team = max(constructor_analytics.values(), key=lambda c: c["mileageKm"])

    bento_highlights = [
        {"id": "most-wins", "label": "MOST WINS", "value": str(most_wins[1]), "holderCode": most_wins[0], "detail": "2026 GP wins"},
        {"id": "most-podiums", "label": "MOST PODIUMS", "value": str(most_pods[1]), "holderCode": most_pods[0], "detail": "2026 GP podiums"},
        {"id": "most-poles", "label": "MOST POLES", "value": str(most_poles[1]), "holderCode": most_poles[0], "detail": "Qualifying P1"},
        {"id": "best-avg-finish", "label": "BEST AVG FINISH", "value": f"P{best_avg_fin['avgFinish']}", "holderCode": best_avg_fin["code"], "detail": "Mean classified pos"},
        {"id": "most-gained", "label": "MOST POSITIONS GAINED", "value": f"+{most_pos_gained['positionsGainedTotal']}", "holderCode": most_pos_gained["code"], "detail": "Net grid-to-flag"},
        {"id": "largest-margin", "label": "LARGEST WINNING MARGIN", "value": f"+{largest_margin['marginSec']:.3f}s" if largest_margin else "—", "holderCode": largest_margin["winnerCode"] if largest_margin else "ANT", "detail": largest_margin["raceName"] if largest_margin else ""},
        {"id": "closest-margin", "label": "CLOSEST WINNING MARGIN", "value": f"+{closest_margin['marginSec']:.3f}s" if closest_margin else "—", "holderCode": closest_margin["winnerCode"] if closest_margin else "ANT", "detail": closest_margin["raceName"] if closest_margin else ""},
        {"id": "biggest-comeback", "label": "BIGGEST COMEBACK", "value": f"+{biggest_comeback['gained']} pos" if biggest_comeback else "—", "holderCode": biggest_comeback["code"] if biggest_comeback else "VER", "detail": f"P{biggest_comeback['grid']} → P{biggest_comeback['finish']} · {biggest_comeback['raceName']}" if biggest_comeback else ""},
        {"id": "team-mileage", "label": "TEAM MILEAGE LEADER", "value": f"{int(round(top_mileage_team['mileageKm'])):,} km", "holderCode": top_mileage_team["drivers"][0] if top_mileage_team["drivers"] else "ANT", "teamId": top_mileage_team["teamId"], "detail": f"{top_mileage_team['lapsCompleted']} laps"},
    ]

    rookie_leader = max(
        (d for d in driver_analytics.values() if d["isRookie"]),
        key=lambda d: d["points"],
        default=driver_analytics.get("LIN"),
    )
    records_feed = [
        {"id": "rec-wdc", "category": "Driver", "title": "Drivers' Championship Leader", "value": f"{final_drv_standings[0]['points']} PTS", "subtitle": f"{final_drv_standings[0]['code']} · {most_wins[1]} wins, {most_pods[1]} podiums", "driverCode": final_drv_standings[0]["code"]},
        {"id": "rec-wcc", "category": "Team", "title": "Constructors' Championship Leader", "value": f"{final_con_standings[0]['points']} PTS", "subtitle": f"{final_con_standings[0]['teamId'].upper()} · {final_con_standings[0]['wins']} wins, {int(round(top_mileage_team['mileageKm'])):,} km", "teamId": final_con_standings[0]["teamId"]},
        {"id": "rec-rookie", "category": "Rookie", "title": "Top 2026 Rookie", "value": f"{rookie_leader['points']} PTS" if rookie_leader else "—", "subtitle": f"{rookie_leader['code']} · SPS {rookie_leader['sps']} (Grade {rookie_leader['spsGrade']})" if rookie_leader else "", "driverCode": rookie_leader["code"] if rookie_leader else "LIN"},
        {"id": "rec-ov", "category": "Race", "title": "Season Overtakes Leader", "value": f"{most_ov[1]}", "subtitle": f"{most_ov[0]} · 22-round total", "driverCode": most_ov[0]},
        {"id": "rec-close", "category": "Track", "title": "Closest Winning Margin", "value": f"+{closest_margin['marginSec']:.3f}s" if closest_margin else "—", "subtitle": f"{closest_margin['winnerCode']} over {closest_margin['runnerUpCode']} · {closest_margin['raceName']}" if closest_margin else "", "round": closest_margin["round"] if closest_margin else 1},
        {"id": "rec-comeback", "category": "Race", "title": "Largest Grid Recovery", "value": f"+{biggest_comeback['gained']} POS" if biggest_comeback else "—", "subtitle": f"{biggest_comeback['code']} P{biggest_comeback['grid']} → P{biggest_comeback['finish']} · {biggest_comeback['raceName']}" if biggest_comeback else "", "driverCode": biggest_comeback["code"] if biggest_comeback else "VER"},
    ]

    season_2026_payload = {
        "year": 2026,
        "source": f"TracingInsights/2026 ({len(rounds_out)} Championship Rounds)",
        "roundsCount": len(rounds_out),
        "featuredRound": FEATURED_TELEMETRY_ROUND,
        "nextRaceTarget": NEXT_RACE_TARGET,
        "driverStandings": final_drv_standings,
        "constructorStandings": final_con_standings,
        "driverAnalytics": driver_analytics,
        "constructorAnalytics": constructor_analytics,
        "bentoHighlights": bento_highlights,
        "recordsFeed": records_feed,
        "fastestLapsTable": fastest_laps_table,
        "highlights": [
            {"label": "MOST WINS", "value": str(most_wins[1]), "holderCode": most_wins[0]},
            {"label": "MOST PODIUMS", "value": str(most_pods[1]), "holderCode": most_pods[0]},
            {"label": "POLE POSITIONS", "value": str(most_poles[1]), "holderCode": most_poles[0]},
            {"label": "FASTEST LAPS", "value": str(most_fls[1]), "holderCode": most_fls[0]},
            {"label": "MOST OVERTAKES", "value": str(most_ov[1]), "holderCode": most_ov[0]},
        ],
        "rounds": rounds_out,
    }

    (generated_dir / "season2026.json").write_text(
        json.dumps(season_2026_payload, separators=(",", ":"), ensure_ascii=False),
        encoding="utf-8",
    )

    featured_bundle = next((b for b in bundles if b["meta"]["round"] == FEATURED_TELEMETRY_ROUND), bundles[-1])
    feat_quali = _parse_qualifying_order(featured_bundle["quali_sl"])
    feat_grid = {q["code"]: q["position"] for q in feat_quali}
    sample_timeline = build_round_timeline(
        featured_bundle["meta"],
        featured_bundle["race"]["drivers.json"],
        featured_bundle["race"]["session_laptimes.json"],
        featured_bundle["race"]["session_info.json"],
        featured_bundle["race"].get("team_radio.json"),
        feat_grid,
    )
    (generated_dir / "sampleTimeline2026.json").write_text(
        json.dumps(sample_timeline, separators=(",", ":"), ensure_ascii=False),
        encoding="utf-8",
    )
    feat_gp = featured_bundle["meta"]["ti_folder"]
    feat_sl = featured_bundle["race"]["session_laptimes.json"] or {}
    feat_drvs = sorted({d["driver"] for d in (featured_bundle["race"]["drivers.json"] or {}).get("drivers", [])})

    def fetch_drv_tel(code: str) -> tuple[str, int | None, list[dict[str, Any]]]:
        lap_num = _pick_representative_lap(feat_sl, code)
        if lap_num is None:
            return code, None, []
        raw_tel = fetch_or_cache_json([feat_gp, "Race", code, f"{lap_num}_tel.json"], cache_dir)
        if not raw_tel:
            return code, lap_num, []
        return code, lap_num, _downsample_lap_telemetry(raw_tel, target_pts=100)

    with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
        tel_results = list(pool.map(fetch_drv_tel, feat_drvs))

    drivers_tel: dict[str, Any] = {}
    for code, lap_num, samples in tel_results:
        if samples:
            drivers_tel[code] = {"lap": lap_num, "samples": samples}

    sample_tel_payload = {
        "year": 2026,
        "round": featured_bundle["meta"]["round"],
        "raceName": featured_bundle["meta"]["name"],
        "circuitId": featured_bundle["meta"]["circuitId"],
        "session": "Race",
        "source": f"TracingInsights/2026/{feat_gp}/Race",
        "drivers": drivers_tel,
    }
    (generated_dir / "sampleTelemetry2026.json").write_text(
        json.dumps(sample_tel_payload, separators=(",", ":"), ensure_ascii=False),
        encoding="utf-8",
    )

    return {
        "rounds_cached": len(rounds_out),
        "telemetry_drivers_cached": len(drivers_tel),
        "leader": final_drv_standings[0] if final_drv_standings else None,
        "constructor_leader": final_con_standings[0] if final_con_standings else None,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Fetch, cache, and aggregate real 2026 F1 data from TracingInsights/2026.")
    parser.add_argument("--cache-dir", type=Path, default=DEFAULT_CACHE_DIR)
    parser.add_argument("--out-dir", type=Path, default=DEFAULT_GENERATED_DIR)
    args = parser.parse_args()
    res = run_2026_ingest(cache_dir=args.cache_dir, generated_dir=args.out_dir)
    print(json.dumps(res, indent=2))


if __name__ == "__main__":
    main()
