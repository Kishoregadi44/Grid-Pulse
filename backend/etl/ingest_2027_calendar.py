"""Parser for `2027 calender.txt` generating `src/lib/data/generated/calendar2027.json`."""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

PROJECT_ROOT = Path(__file__).resolve().parents[2]
DEFAULT_CALENDAR_2027_TXT = PROJECT_ROOT / "2027 calender.txt"
DEFAULT_CALENDAR_2027_JSON = (
    PROJECT_ROOT
    / "race-control-prime-main"
    / "race-control-prime-main"
    / "src"
    / "lib"
    / "data"
    / "generated"
    / "calendar2027.json"
)

GP_TO_CIRCUIT_ID: dict[str, str] = {
    "Bahrain Grand Prix": "bahrain",
    "Saudi Arabian Grand Prix": "jeddah",
    "Australian Grand Prix": "albert_park",
    "Japanese Grand Prix": "suzuka",
    "Chinese Grand Prix": "shanghai",
    "Miami Grand Prix": "miami",
    "Canadian Grand Prix": "villeneuve",
    "Monaco Grand Prix": "monaco",
    "Portuguese Grand Prix": "portimao",
    "British Grand Prix": "silverstone",
    "Austrian Grand Prix": "red_bull_ring",
    "Belgian Grand Prix": "spa",
    "Hungarian Grand Prix": "hungaroring",
    "Italian Grand Prix": "monza",
    "Spanish Grand Prix": "madrid",
    "Azerbaijan Grand Prix": "baku",
    "Turkish Grand Prix": "istanbul",
    "Singapore Grand Prix": "marina_bay",
    "United States Grand Prix": "americas",
    "Mexico City Grand Prix": "rodriguez",
    "Brazilian Grand Prix": "interlagos",
    "Las Vegas Grand Prix": "vegas",
    "Qatar Grand Prix": "lusail",
    "Abu Dhabi Grand Prix": "yas_marina",
}

MONTH_NUM: dict[str, str] = {
    "Jan": "01",
    "Feb": "02",
    "Mar": "03",
    "Apr": "04",
    "May": "05",
    "Jun": "06",
    "Jul": "07",
    "Aug": "08",
    "Sep": "09",
    "Oct": "10",
    "Nov": "11",
    "Dec": "12",
}

SESSION_TYPE_MAP: dict[str, str] = {
    "Free Practice 1": "practice",
    "Free Practice 2": "practice",
    "Free Practice 3": "practice",
    "Sprint Qualifying": "qualifying",
    "Sprint": "sprint",
    "Qualifying": "qualifying",
    "Grand Prix": "race",
}


def _to_iso_date(day_month: str, year: int = 2027) -> str:
    parts = day_month.strip().split()
    day = int(parts[0])
    month = MONTH_NUM[parts[1]]
    return f"{year}-{month}-{day:02d}"


def _format_date_range(first_day_month: str, last_day_month: str) -> str:
    d1, m1 = first_day_month.strip().split()
    d2, m2 = last_day_month.strip().split()
    if m1 == m2:
        return f"{m1} {int(d1):02d} – {int(d2):02d}"
    return f"{m1} {int(d1):02d} – {m2} {int(d2):02d}"


def parse_2027_calendar(txt_path: Path = DEFAULT_CALENDAR_2027_TXT) -> dict[str, Any]:
    """Parse all 24 rounds and weekend sessions from `2027 calender.txt`."""
    if not txt_path.exists():
        raise FileNotFoundError(f"2027 calendar file not found: {txt_path}")

    lines = [line.strip() for line in txt_path.read_text(encoding="utf-8").splitlines() if line.strip()]
    rounds: list[dict[str, Any]] = []
    idx = 0
    round_num = 0

    while idx < len(lines):
        gp_name = lines[idx]
        if gp_name not in GP_TO_CIRCUIT_ID:
            raise ValueError(f"Unexpected Grand Prix header at line {idx + 1}: {gp_name!r}")
        round_num += 1
        circuit_id = GP_TO_CIRCUIT_ID[gp_name]
        idx += 1

        # Optional status line (e.g., "TBC")
        if idx < len(lines) and lines[idx] == "TBC":
            idx += 1

        sessions: list[dict[str, str]] = []
        while idx < len(lines) and lines[idx] not in GP_TO_CIRCUIT_ID:
            session_line = lines[idx]
            match = re.match(r"^(Free Practice [123]|Sprint Qualifying|Sprint|Qualifying|Grand Prix)\s+(\d{1,2}\s+[A-Za-z]{3})$", session_line)
            if not match:
                raise ValueError(f"Unexpected session line at {idx + 1}: {session_line!r}")
            session_name, date_str = match.group(1), match.group(2)
            idx += 1
            if idx >= len(lines):
                raise ValueError(f"Missing time for session {session_name} in {gp_name}")
            time_str = lines[idx]
            idx += 1

            iso_date = _to_iso_date(date_str, 2027)
            sessions.append(
                {
                    "name": session_name,
                    "type": SESSION_TYPE_MAP[session_name],
                    "date": iso_date,
                    "dateLabel": date_str,
                    "time": time_str,
                }
            )

        if not sessions:
            raise ValueError(f"No sessions parsed for {gp_name}")

        race_session = next((s for s in sessions if s["name"] == "Grand Prix"), sessions[-1])
        first_date_lbl = sessions[0]["dateLabel"]
        last_date_lbl = race_session["dateLabel"]
        has_sprint = any(s["name"] == "Sprint" for s in sessions)

        rounds.append(
            {
                "round": round_num,
                "circuitId": circuit_id,
                "name": gp_name,
                "date": race_session["date"],
                "dateRange": _format_date_range(first_date_lbl, last_date_lbl),
                "status": "upcoming",
                "hasSprint": has_sprint,
                "sessions": sessions,
            }
        )

    return {
        "year": 2027,
        "status": "upcoming",
        "hasDriverData": False,
        "telemetryAvailable": False,
        "notice": "2027 World Championship has not started. Driver standings, classification, and live telemetry are unavailable.",
        "roundsCount": len(rounds),
        "rounds": rounds,
    }


def write_2027_calendar(
    txt_path: Path = DEFAULT_CALENDAR_2027_TXT,
    out_path: Path = DEFAULT_CALENDAR_2027_JSON,
) -> dict[str, Any]:
    payload = parse_2027_calendar(txt_path)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(payload, indent=2, ensure_ascii=False), encoding="utf-8")
    return payload


if __name__ == "__main__":
    result = write_2027_calendar()
    print(f"Wrote {result['roundsCount']} rounds for 2027 to {DEFAULT_CALENDAR_2027_JSON}")
