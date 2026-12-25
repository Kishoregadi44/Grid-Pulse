"""Export dashboard details from the existing 2026 cache. No invented records."""
from __future__ import annotations

import csv
import json
from datetime import datetime, timedelta, timezone
from pathlib import Path

from backend.etl.ingest_tracinginsights_2026 import (
    CALENDAR_2026, DEFAULT_CACHE_DIR, DEFAULT_GENERATED_DIR,
    _parse_qualifying_order, build_round_timeline,
)

ROOT = Path(__file__).resolve().parents[2]


def read(path):
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else None


def category(message, flag, raw_category):
    upper = message.upper()
    # Safety-car-line infringements are steward decisions, not track-state changes.
    if any(s in upper for s in ("STEWARD", "PENALTY", "INVESTIGATION", "INVESTIGATED", "INCIDENT")):
        return "Stewards"
    if any(s in upper for s in ("SAFETY CAR", "VSC", "TRACK CLEAR", "SESSION SUSPENDED", "SESSION RESUMED")):
        return "Track Status"
    if flag and flag != "NONE":
        return "Flags"
    if "TRACK LIMIT" in upper or "LAP DELETED" in upper:
        return "Track Limits"
    if "PIT" in upper and any(s in upper for s in ("OPEN", "CLOSED", "CLEAR")):
        return "Pit Lane"
    return "Flags" if raw_category.upper() == "FLAG" else "Infos"


def export_details():
    races = list(csv.DictReader((ROOT / "F1 dataset updated/races.csv").open(encoding="utf-8-sig")))
    races = [r for r in races if r["year"] == "2026"]
    result = {"year": 2026, "source": "Existing TracingInsights/2026 cache; existing races.csv timetable matched by event date", "rounds": {}}
    for meta in CALENDAR_2026:
        base = DEFAULT_CACHE_DIR / meta["ti_folder"]
        race = base / "Race"
        info = read(race / "session_info.json") or {}
        laps = read(race / "session_laptimes.json") or {}
        drivers = read(race / "drivers.json") or {}
        qual = _parse_qualifying_order(read(base / "Qualifying/session_laptimes.json"))
        sq = _parse_qualifying_order(read(base / "Sprint Qualifying/session_laptimes.json"))
        timeline = build_round_timeline(meta, drivers, laps, info, read(race / "team_radio.json"), {q["code"]: q["position"] for q in qual})
        timeline_dir = DEFAULT_GENERATED_DIR.parents[3] / "public/data/timelines-2026"
        timeline_dir.mkdir(parents=True, exist_ok=True)
        (timeline_dir / f"{meta['round']}.json").write_text(json.dumps(timeline, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        if meta["round"] == CALENDAR_2026[-1]["round"]:
            (DEFAULT_GENERATED_DIR / "sampleTimeline2026.json").write_text(json.dumps(timeline, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        t0 = datetime.fromisoformat(info["t0_date"]).replace(tzinfo=timezone.utc) if info.get("t0_date") else None
        raw = read(race / "rcm.json") or {}
        messages = []
        for i, msg in enumerate(raw.get("msg", [])):
            if not msg:
                continue
            stamp = str(raw.get("time", [])[i])
            try:
                timestamp = datetime.fromisoformat(stamp.replace("Z", "+00:00")).replace(tzinfo=timezone.utc)
                seconds = (timestamp - t0).total_seconds() if t0 else None
            except ValueError:
                seconds = None
            flag = str(raw.get("flag", [None] * len(raw["msg"]))[i] or "").upper()
            cat = str(raw.get("cat", [""] * len(raw["msg"]))[i] or "")
            kind = category(str(msg), flag, cat)
            messages.append({"id": f"{meta['round']}-{i}", "time": stamp[11:19], "timestamp": stamp, "sessionTimeSec": seconds, "message": msg, "flag": flag, "category": kind})
        sessions = []
        matched = next((r for r in races if r["date"] == meta["date"]), None)
        meeting = info.get("session_info", {})
        offset = meeting.get("GmtOffset", "00:00:00")
        for name, prefix in [("Practice 1", "fp1"), ("Practice 2", "fp2"), ("Practice 3", "fp3"), ("Qualifying", "quali"), ("Sprint Qualifying", "sprint_quali"), ("Sprint", "sprint"), ("Race", "")]:
            cached = read(base / name / "session_info.json")
            si = (cached or {}).get("session_info", {})
            if si.get("StartDate") and si.get("GmtOffset"):
                off = si['GmtOffset']
                sign = -1 if off.startswith('-') else 1
                hh, mm, *_ = off.lstrip('+-').split(':')
                tz = timezone(sign * timedelta(hours=int(hh), minutes=int(mm)))
                dt = datetime.fromisoformat(si["StartDate"]).replace(tzinfo=tz)
                sessions.append({"name": name, "startUtc": dt.astimezone(timezone.utc).isoformat(), "trackOffset": off, "source": "TracingInsights session_info"})
            elif matched:
                date, time = matched.get(f"{prefix}_date" if prefix else "date", ""), matched.get(f"{prefix}_time" if prefix else "time", "")
                if date and time and "N" not in date + time:
                    sessions.append({"name": name, "startUtc": f"{date}T{time}Z", "trackOffset": offset, "source": "Existing races.csv"})
        sessions.sort(key=lambda s: s["startUtc"])
        result["rounds"][str(meta["round"])] = {
            "raceControl": messages, "trackStatus": info.get("track_status", {}),
            "sessions": sessions, "qualifying": qual, "sprintQualifying": sq,
            "pitStops": timeline["pitStops"], "sessionStartTimeSec": info.get("session_start_time"),
        }
    out = DEFAULT_GENERATED_DIR / "dashboardDetails2026.json"
    out.write_text(json.dumps(result, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    return {"rounds": len(result["rounds"]), "raceControlMessages": sum(len(r["raceControl"]) for r in result["rounds"].values()), "output": str(out)}


if __name__ == "__main__":
    print(json.dumps(export_details(), indent=2))
