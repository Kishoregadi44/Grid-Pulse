"""F1 2026 Race Control & Historical-Trained Prediction REST API.

Serves real 2026 data (sourced & cached from TracingInsights/2026) and
predictive analytics calibrated strictly on 1950–2025 data in SQLite.

Supports FastAPI + Uvicorn when installed, and ships with a zero-dependency
Python standard-library ``ThreadingHTTPServer`` fallback exposing the exact
same ``/api/v1/*`` JSON contract and CORS headers.
"""

from __future__ import annotations

import argparse
import gzip
import json
import re
import sqlite3
import statistics
import sys
from contextlib import closing
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, unquote, urlparse

if str(Path(__file__).resolve().parents[2]) not in sys.path:
    sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from backend.etl.ingest import (
    DEFAULT_DB_PATH,
    DEFAULT_GENERATED_DIR,
    TEAM_COLORS,
    resolve_constructor_color,
    resolve_team_id,
    year_to_era,
)
from backend.etl.ingest_tracinginsights_2026 import (
    CALENDAR_2026,
    DEFAULT_CACHE_DIR,
    FEATURED_TELEMETRY_ROUND,
    _downsample_lap_telemetry,
    _downsample_track_outline,
    _fmt_lap_time,
    _fmt_sector,
    _map_compound,
    _parse_qualifying_order,
    _parse_race_classification,
    _parse_rcm,
    _parse_weather,
    _pick_representative_lap,
    build_round_timeline,
    fetch_or_cache_json,
)
from backend.etl.replay_telemetry import (
    build_round_replay_positions,
    build_round_replay_timeline,
    compile_driver_full_telemetry,
)

ROUND_2026_RE = re.compile(r"^/api/v1/2026/rounds/(?P<round>\d+)$")
ROUND_TIMELINE_2026_RE = re.compile(r"^/api/v1/2026/rounds/(?P<round>\d+)/timeline$")
ROUND_REPLAY_2026_RE = re.compile(r"^/api/v1/2026/rounds/(?P<round>\d+)/replay$")
ROUND_REPLAY_POS_2026_RE = re.compile(r"^/api/v1/2026/rounds/(?P<round>\d+)/replay-positions$")
ROUND_REPLAY_TEL_2026_RE = re.compile(r"^/api/v1/2026/rounds/(?P<round>\d+)/replay-telemetry$")
DRIVER_2026_RE = re.compile(r"^/api/v1/2026/drivers/(?P<code>[^/]+)$")
TELEMETRY_COMPARE_2026_RE = re.compile(r"^/api/v1/2026/telemetry/(?P<round>\d+)/compare$")
TELEMETRY_2026_RE = re.compile(
    r"^/api/v1/2026/telemetry/(?P<round>\d+)/(?P<session>[^/]+)/(?P<driver>[^/]+)$"
)
PREDICTIONS_ROUND_RE = re.compile(r"^/api/v1/predictions/(?P<round>\d+)$")

DRIVER_META_2026: dict[str, tuple[str, str]] = {
    "VER": ("Max Verstappen", "rbr"),
    "NOR": ("Lando Norris", "mcl"),
    "PIA": ("Oscar Piastri", "mcl"),
    "LEC": ("Charles Leclerc", "fer"),
    "HAM": ("Lewis Hamilton", "fer"),
    "RUS": ("George Russell", "mer"),
    "ANT": ("Andrea Kimi Antonelli", "mer"),
    "HAD": ("Isack Hadjar", "rbr"),
    "ALO": ("Fernando Alonso", "ast"),
    "STR": ("Lance Stroll", "ast"),
    "GAS": ("Pierre Gasly", "alp"),
    "COL": ("Franco Colapinto", "alp"),
    "ALB": ("Alexander Albon", "wil"),
    "SAI": ("Carlos Sainz", "wil"),
    "LAW": ("Liam Lawson", "rb"),
    "LIN": ("Arvid Lindblad", "rb"),
    "OCO": ("Esteban Ocon", "haas"),
    "BEA": ("Oliver Bearman", "haas"),
    "HUL": ("Nico Hülkenberg", "audi"),
    "BOR": ("Gabriel Bortoleto", "audi"),
    "PER": ("Sergio Pérez", "cad"),
    "BOT": ("Valtteri Bottas", "cad"),
}

TEAM_NAMES_2026: dict[str, str] = {
    "mcl": "McLaren F1 Team",
    "fer": "Scuderia Ferrari",
    "mer": "Mercedes-AMG Petronas F1 Team",
    "rbr": "Oracle Red Bull Racing",
    "ast": "Aston Martin Aramco F1 Team",
    "alp": "BWT Alpine F1 Team",
    "wil": "Atlassian Williams Racing",
    "rb": "Visa Cash App Racing Bulls F1 Team",
    "haas": "MoneyGram Haas F1 Team",
    "audi": "Audi F1 Team",
    "cad": "Cadillac F1 Team",
}

SESSION_FOLDER_MAP: dict[str, str] = {
    "race": "Race",
    "qualifying": "Qualifying",
    "sprint": "Sprint",
    "sprint_qualifying": "Sprint Qualifying",
    "practice": "Practice 1",
    "fp1": "Practice 1",
    "fp2": "Practice 2",
    "fp3": "Practice 3",
}


class ApiError(Exception):
    """Structured API error mapped cleanly to HTTP status codes."""

    def __init__(self, status: int, code: str, message: str) -> None:
        super().__init__(message)
        self.status = status
        self.code = code
        self.message = message


class AnalyticsService:
    """Query service backed by SQLite (1950–2025 training), 2026 TracingInsights cache, and ML predictions."""

    def __init__(
        self,
        db_path: Path = DEFAULT_DB_PATH,
        generated_dir: Path = DEFAULT_GENERATED_DIR,
        ti_cache_dir: Path = DEFAULT_CACHE_DIR,
    ) -> None:
        self.db_path = Path(db_path)
        self.generated_dir = Path(generated_dir)
        self.ti_cache_dir = Path(ti_cache_dir)

    def _connect(self) -> sqlite3.Connection:
        if not self.db_path.exists():
            raise ApiError(
                503,
                "database_not_initialized",
                f"Analytics database not found at {self.db_path}. Run backend/etl/ingest.py first.",
            )
        conn = sqlite3.connect(str(self.db_path))
        conn.row_factory = sqlite3.Row
        return conn

    def _read_generated(self, filename: str) -> Any:
        path = self.generated_dir / filename
        if not path.exists():
            raise ApiError(
                503,
                "artifacts_not_initialized",
                f"Pre-aggregated artifact {filename} missing.",
            )
        return json.loads(path.read_text(encoding="utf-8"))

    def health(self) -> dict[str, Any]:
        with closing(self._connect()) as conn:
            seasons_count = conn.execute("SELECT COUNT(*) FROM seasons").fetchone()[0]
            races_count = conn.execute("SELECT COUNT(*) FROM races").fetchone()[0]
            train_races = conn.execute(
                "SELECT COUNT(DISTINCT ra.race_id) FROM races ra JOIN results res ON res.race_id = ra.race_id WHERE ra.year BETWEEN 1950 AND 2025"
            ).fetchone()[0]
            pit_eff_count = conn.execute("SELECT COUNT(*) FROM pit_stop_efficiency").fetchone()[0]
        s26 = self._read_generated("season2026.json")
        return {
            "status": "ok",
            "activeSeason": 2026,
            "rounds2026": s26.get("roundsCount", 22),
            "historicalTrainingYears": "1950-2025",
            "historicalTrainingRaces": train_races,
            "seasonsCount": seasons_count,
            "racesCount": races_count,
            "pitEfficiencyCount": pit_eff_count,
        }

    def overview_2026(self) -> dict[str, Any]:
        s26 = self._read_generated("season2026.json")
        preds = self._read_generated("predictions2026.json")
        return {
            "year": 2026,
            "source": s26["source"],
            "roundsCount": s26["roundsCount"],
            "featuredRound": s26["featuredRound"],
            "nextRaceTarget": s26.get("nextRaceTarget"),
            "driverStandings": s26["driverStandings"],
            "constructorStandings": s26["constructorStandings"],
            "bentoHighlights": s26["bentoHighlights"],
            "recordsFeed": s26["recordsFeed"],
            "fastestLapsTable": s26["fastestLapsTable"],
            "highlights": s26["highlights"],
            "rounds": [
                {
                    "round": r["round"],
                    "name": r["name"],
                    "circuitId": r["circuitId"],
                    "date": r["date"],
                    "dateRange": r["dateRange"],
                    "hasSprint": r["hasSprint"],
                    "status": r["status"],
                    "totalLaps": r["totalLaps"],
                    "poleCode": r.get("poleCode"),
                    "winnerCode": r.get("winnerCode"),
                    "sprintPoleCode": r.get("sprintPoleCode"),
                    "sprintWinnerCode": r.get("sprintWinnerCode"),
                    "winningMarginSec": r.get("winningMarginSec"),
                    "fastestLap": r.get("fastestLap"),
                    "totalPitStops": r.get("totalPitStops"),
                    "totalOvertakes": r.get("totalOvertakes"),
                }
                for r in s26["rounds"]
            ],
            "predictionModel": {
                "modelVersion": preds["modelVersion"],
                "trainingYears": preds["trainingYears"],
                "trainingRacesCount": preds["trainingRacesCount"],
                "pitEfficiencyRowsUsed": preds["pitEfficiencyRowsUsed"],
            },
        }

    def round_2026(self, round_num: int, session: str = "race") -> dict[str, Any]:
        s26 = self._read_generated("season2026.json")
        rounds = s26.get("rounds", [])
        round_obj = next((r for r in rounds if r["round"] == round_num), None)
        if round_obj is None:
            raise ApiError(404, "round_not_found", f"2026 round {round_num} not found.")

        session_key = (session or "race").strip().lower()
        ti_folder = round_obj.get("tiFolder")
        ti_session = SESSION_FOLDER_MAP.get(session_key, "Race")

        classification = round_obj["classification"]
        weather = round_obj["weather"]
        rcm = round_obj["raceControlLog"]
        fastest_lap = round_obj["fastestLap"]
        total_pits = round_obj["totalPitStops"]

        if ti_folder and ti_session != "Race":
            drv_raw = fetch_or_cache_json([ti_folder, ti_session, "drivers.json"], self.ti_cache_dir)
            sl_raw = fetch_or_cache_json([ti_folder, ti_session, "session_laptimes.json"], self.ti_cache_dir)
            si_raw = fetch_or_cache_json([ti_folder, ti_session, "session_info.json"], self.ti_cache_dir)
            w_raw = fetch_or_cache_json([ti_folder, ti_session, "weather.json"], self.ti_cache_dir)
            rcm_raw = fetch_or_cache_json([ti_folder, ti_session, "rcm.json"], self.ti_cache_dir)
            if sl_raw and sl_raw.get("drv"):
                if ti_session == "Sprint":
                    classification, fastest_lap, _ = _parse_race_classification(drv_raw, sl_raw, si_raw)
                    total_pits = sum(row["pitStops"] for row in classification)
                else:
                    classification = self._parse_practice_or_quali_classification(drv_raw, sl_raw)
                    if classification:
                        fastest_lap = {
                            "code": classification[0]["code"],
                            "time": classification[0]["bestLap"],
                        }
            if w_raw:
                weather = _parse_weather(w_raw)
            if rcm_raw:
                rcm = _parse_rcm(rcm_raw, limit=15)

        return {
            **round_obj,
            "requestedSession": session_key,
            "classification": classification,
            "weather": weather,
            "raceControlLog": rcm,
            "fastestLap": fastest_lap,
            "totalPitStops": total_pits,
        }

    def standings_2026(self, *, round_num: int | None = None) -> dict[str, Any]:
        s26 = self._read_generated("season2026.json")
        preds = self._read_generated("predictions2026.json")
        rounds = s26["rounds"]

        if round_num is not None:
            r_obj = next((r for r in rounds if r["round"] == round_num), None)
            if r_obj is None:
                raise ApiError(404, "round_not_found", f"2026 round {round_num} not found.")
            drv_standings = r_obj["driverStandingsAfterRound"]
            con_standings = r_obj["constructorStandingsAfterRound"]
        else:
            drv_standings = s26["driverStandings"]
            con_standings = s26["constructorStandings"]

        return {
            "year": 2026,
            "round": round_num or s26["roundsCount"],
            "driverStandings": drv_standings,
            "constructorStandings": con_standings,
            "driverAnalytics": s26["driverAnalytics"],
            "constructorAnalytics": s26["constructorAnalytics"],
            "driverSeasonPredictions": preds["driverSeasonPredictions"],
            "constructorSeasonPredictions": preds["constructorSeasonPredictions"],
        }

    def driver_2026(self, code: str) -> dict[str, Any]:
        s26 = self._read_generated("season2026.json")
        preds = self._read_generated("predictions2026.json")
        c = unquote(code).strip().upper()
        analytics = s26["driverAnalytics"].get(c)
        if not analytics:
            raise ApiError(404, "driver_not_found", f"2026 driver '{code}' not found.")
        pred = next((p for p in preds["driverSeasonPredictions"] if p["code"] == c), None)
        return {
            "year": 2026,
            "driver": analytics,
            "prediction": pred,
            "roundsCount": s26["roundsCount"],
        }

    def teams_2026(self) -> dict[str, Any]:
        s26 = self._read_generated("season2026.json")
        preds = self._read_generated("predictions2026.json")
        return {
            "year": 2026,
            "teams": list(s26["constructorAnalytics"].values()),
            "constructorStandings": s26["constructorStandings"],
            "constructorSeasonPredictions": preds["constructorSeasonPredictions"],
            "teamHistoricalPitSec": preds.get("teamHistoricalPitSec", {}),
        }

    def telemetry_2026(
        self,
        round_num: int,
        session: str,
        driver: str,
        *,
        lap: int | None = None,
    ) -> dict[str, Any]:
        round_meta = next((r for r in CALENDAR_2026 if r["round"] == round_num), None)
        if round_meta is None:
            raise ApiError(404, "round_not_found", f"Round {round_num} not found in 2026 calendar.")

        driver_upper = unquote(driver).strip().upper()
        session_key = unquote(session).strip().lower()
        ti_folder = round_meta["ti_folder"]
        ti_session = SESSION_FOLDER_MAP.get(session_key, "Race")
        if ti_session in ("Sprint", "Sprint Qualifying") and not round_meta["hasSprint"]:
            ti_session = "Race"

        sl_raw = fetch_or_cache_json([ti_folder, ti_session, "session_laptimes.json"], self.ti_cache_dir)
        corners_raw = fetch_or_cache_json([ti_folder, "Race", "corners.json"], self.ti_cache_dir)
        track_outline = _downsample_track_outline(corners_raw, target_pts=100)

        laps: list[dict[str, Any]] = []
        if sl_raw and sl_raw.get("drv"):
            for i, d_code in enumerate(sl_raw["drv"]):
                if str(d_code).upper() != driver_upper:
                    continue
                t_val = sl_raw["time"][i]
                sec = float(t_val) if isinstance(t_val, (int, float)) and float(t_val) > 0 else None
                laps.append(
                    {
                        "lap": int(sl_raw["lap"][i] or 0),
                        "timeSec": round(sec, 3) if sec is not None else None,
                        "timeFormatted": _fmt_lap_time(sec),
                        "s1": _fmt_sector(sl_raw["s1"][i]),
                        "s2": _fmt_sector(sl_raw["s2"][i]),
                        "s3": _fmt_sector(sl_raw["s3"][i]),
                        "compound": _map_compound(sl_raw["compound"][i]),
                        "tyreAge": int(sl_raw["life"][i]) if isinstance(sl_raw["life"][i], (int, float)) else 0,
                        "position": int(sl_raw["pos"][i]) if isinstance(sl_raw["pos"][i], (int, float)) else None,
                    }
                )
            laps.sort(key=lambda x: x["lap"])

        if not laps:
            return {
                "available": False,
                "year": 2026,
                "round": round_num,
                "raceName": round_meta["name"],
                "circuitId": round_meta["circuitId"],
                "session": ti_session,
                "driver": driver_upper,
                "selectedLap": None,
                "laps": [],
                "samples": [],
                "trackOutline": track_outline,
                "reason": f"No laps recorded for {driver_upper} in {round_meta['name']} ({ti_session}).",
            }

        selected_lap = lap
        if selected_lap is None:
            selected_lap = _pick_representative_lap(sl_raw, driver_upper) or laps[0]["lap"]

        raw_tel = fetch_or_cache_json([ti_folder, ti_session, driver_upper, f"{selected_lap}_tel.json"], self.ti_cache_dir)
        samples = _downsample_lap_telemetry(raw_tel, target_pts=140) if raw_tel else []

        return {
            "available": len(samples) > 0,
            "year": 2026,
            "round": round_num,
            "raceName": round_meta["name"],
            "circuitId": round_meta["circuitId"],
            "session": ti_session,
            "driver": driver_upper,
            "selectedLap": selected_lap,
            "sampleRound": round_num,
            "sampleRaceName": round_meta["name"],
            "laps": laps,
            "samples": samples,
            "trackOutline": track_outline,
            "reason": None if samples else f"High-frequency telemetry unavailable for lap {selected_lap}.",
        }

    def round_2026_timeline(self, round_num: int) -> dict[str, Any]:
        round_meta = next((r for r in CALENDAR_2026 if r["round"] == round_num), None)
        if round_meta is None:
            raise ApiError(404, "round_not_found", f"2026 round {round_num} not found.")

        if round_num == FEATURED_TELEMETRY_ROUND:
            sample_path = self.generated_dir / "sampleTimeline2026.json"
            if sample_path.exists():
                return json.loads(sample_path.read_text(encoding="utf-8"))

        gp = round_meta["ti_folder"]
        drv_raw = fetch_or_cache_json([gp, "Race", "drivers.json"], self.ti_cache_dir)
        sl_raw = fetch_or_cache_json([gp, "Race", "session_laptimes.json"], self.ti_cache_dir)
        si_raw = fetch_or_cache_json([gp, "Race", "session_info.json"], self.ti_cache_dir)
        tr_raw = fetch_or_cache_json([gp, "Race", "team_radio.json"], self.ti_cache_dir)
        quali_sl = fetch_or_cache_json([gp, "Qualifying", "session_laptimes.json"], self.ti_cache_dir)
        quali_order = _parse_qualifying_order(quali_sl)
        grid_by_driver = {q["code"]: q["position"] for q in quali_order}
        return build_round_timeline(round_meta, drv_raw, sl_raw, si_raw, tr_raw, grid_by_driver)

    def round_2026_replay(self, round_num: int) -> dict[str, Any]:
        round_meta = next((r for r in CALENDAR_2026 if r["round"] == round_num), None)
        if round_meta is None:
            raise ApiError(404, "round_not_found", f"2026 round {round_num} not found.")
        return build_round_replay_timeline(round_meta, self.ti_cache_dir)

    def round_2026_replay_positions(self, round_num: int) -> dict[str, Any]:
        round_meta = next((r for r in CALENDAR_2026 if r["round"] == round_num), None)
        if round_meta is None:
            raise ApiError(404, "round_not_found", f"2026 round {round_num} not found.")
        return build_round_replay_positions(round_meta, self.ti_cache_dir)

    def round_2026_replay_telemetry(self, round_num: int, drivers: list[str]) -> dict[str, Any]:
        round_meta = next((r for r in CALENDAR_2026 if r["round"] == round_num), None)
        if round_meta is None:
            raise ApiError(404, "round_not_found", f"2026 round {round_num} not found.")
        codes = [unquote(c).strip().upper() for c in drivers if c and c.strip()][:4]
        gp = round_meta["ti_folder"]
        sl_raw = fetch_or_cache_json([gp, "Race", "session_laptimes.json"], self.ti_cache_dir)
        si_raw = fetch_or_cache_json([gp, "Race", "session_info.json"], self.ti_cache_dir)
        out: dict[str, Any] = {}
        for code in codes:
            out[code] = compile_driver_full_telemetry(
                round_meta, code, self.ti_cache_dir, sl_raw=sl_raw, si_raw=si_raw
            )
        return {
            "round": round_num,
            "raceName": round_meta["name"],
            "drivers": out,
        }

    def telemetry_2026_compare(
        self,
        round_num: int,
        *,
        driver_a: str = "ANT",
        driver_b: str = "VER",
        lap: int | None = None,
    ) -> dict[str, Any]:
        round_meta = next((r for r in CALENDAR_2026 if r["round"] == round_num), None)
        if round_meta is None:
            raise ApiError(404, "round_not_found", f"2026 round {round_num} not found.")

        code_a = unquote(driver_a).strip().upper()
        code_b = unquote(driver_b).strip().upper()
        gp = round_meta["ti_folder"]
        sl_raw = fetch_or_cache_json([gp, "Race", "session_laptimes.json"], self.ti_cache_dir)
        if not sl_raw or not sl_raw.get("drv"):
            return {
                "available": False,
                "round": round_num,
                "raceName": round_meta["name"],
                "driverA": code_a,
                "driverB": code_b,
                "lapA": None,
                "lapB": None,
                "summary": None,
                "points": [],
                "reason": "Session lap times unavailable for comparison.",
            }

        lap_a = lap or _pick_representative_lap(sl_raw, code_a)
        lap_b = lap or _pick_representative_lap(sl_raw, code_b)

        def _find_lap_row(code: str, target_lap: int | None) -> tuple[float | None, float | None]:
            if target_lap is None:
                return None, None
            for i, d_code in enumerate(sl_raw["drv"]):
                if str(d_code).upper() == code and int(sl_raw["lap"][i] or 0) == target_lap:
                    lt = float(sl_raw["time"][i]) if isinstance(sl_raw["time"][i], (int, float)) else None
                    st = float(sl_raw["sesT"][i]) if isinstance(sl_raw["sesT"][i], (int, float)) else None
                    return lt, st
            return None, None

        lt_a, ses_a = _find_lap_row(code_a, lap_a)
        lt_b, ses_b = _find_lap_row(code_b, lap_b)

        raw_a = fetch_or_cache_json([gp, "Race", code_a, f"{lap_a}_tel.json"], self.ti_cache_dir) if lap_a else None
        raw_b = fetch_or_cache_json([gp, "Race", code_b, f"{lap_b}_tel.json"], self.ti_cache_dir) if lap_b else None
        samples_a = _downsample_lap_telemetry(raw_a, target_pts=100) if raw_a else []
        samples_b = _downsample_lap_telemetry(raw_b, target_pts=100) if raw_b else []

        def _interp_at_pct(samples: list[dict[str, Any]], target_pct: float) -> dict[str, Any]:
            if len(samples) == 1:
                return samples[0]
            for idx in range(len(samples) - 1):
                p0, p1 = samples[idx], samples[idx + 1]
                if p0["pct"] <= target_pct <= p1["pct"] or idx == len(samples) - 2:
                    span = (p1["pct"] - p0["pct"]) or 1.0
                    alpha = max(0.0, min(1.0, (target_pct - p0["pct"]) / span))
                    return {
                        "distance": p0["distance"] + (p1["distance"] - p0["distance"]) * alpha,
                        "time": p0["time"] + (p1["time"] - p0["time"]) * alpha,
                        "speed": p0["speed"] + (p1["speed"] - p0["speed"]) * alpha,
                        "throttle": p0["throttle"] + (p1["throttle"] - p0["throttle"]) * alpha,
                        "brake": p0["brake"] + (p1["brake"] - p0["brake"]) * alpha,
                        "gear": p0["gear"] if alpha < 0.5 else p1["gear"],
                        "drs": p0["drs"] if alpha < 0.5 else p1["drs"],
                    }
            return samples[-1]

        points: list[dict[str, Any]] = []
        if samples_a and samples_b:
            for k in range(100):
                pct = round(k * 100.0 / 99.0, 2)
                pa = _interp_at_pct(samples_a, pct)
                pb = _interp_at_pct(samples_b, pct)
                time_delta = round(pb["time"] - pa["time"], 3)
                avg_spd_ms = ((pa["speed"] + pb["speed"]) * 0.5) / 3.6
                dist_gap_m = round(avg_spd_ms * time_delta, 1)
                points.append(
                    {
                        "idx": k,
                        "pct": pct,
                        "distance": round((pa["distance"] + pb["distance"]) * 0.5, 1),
                        "speedA": round(pa["speed"], 1),
                        "speedB": round(pb["speed"], 1),
                        "throttleA": round(pa["throttle"], 1),
                        "throttleB": round(pb["throttle"], 1),
                        "brakeA": round(pa["brake"], 1),
                        "brakeB": round(pb["brake"], 1),
                        "gearA": int(pa["gear"]),
                        "gearB": int(pb["gear"]),
                        "drsA": int(pa["drs"]),
                        "drsB": int(pb["drs"]),
                        "timeDeltaSec": time_delta,
                        "distanceGapM": dist_gap_m,
                    }
                )

        # Compute actual race gap & distance between A and B at the shared comparison lap
        ref_lap = lap if lap is not None else min(lap_a or 1, lap_b or 1)
        ref_lt_a, ref_ses_a = _find_lap_row(code_a, ref_lap)
        ref_lt_b, ref_ses_b = _find_lap_row(code_b, ref_lap)
        race_gap_sec = (
            round(abs(ref_ses_a - ref_ses_b), 3)
            if (ref_ses_a is not None and ref_ses_b is not None)
            else None
        )
        leader_code = (
            (code_a if ref_ses_a <= ref_ses_b else code_b)
            if (ref_ses_a is not None and ref_ses_b is not None)
            else code_a
        )
        avg_lap_sec = (
            ((ref_lt_a or lt_a or 88.0) + (ref_lt_b or lt_b or 88.0)) * 0.5
        )
        track_len_m = float(round_meta.get("lengthKm", 5.281)) * 1000.0
        est_dist_gap_m = (
            round((race_gap_sec / max(40.0, avg_lap_sec)) * track_len_m, 1)
            if race_gap_sec is not None
            else (abs(points[-1]["distanceGapM"]) if points else None)
        )

        return {
            "available": len(points) > 0,
            "round": round_num,
            "raceName": round_meta["name"],
            "driverA": code_a,
            "driverB": code_b,
            "lapA": lap_a,
            "lapB": lap_b,
            "summary": {
                "lapTimeA": _fmt_lap_time(lt_a),
                "lapTimeB": _fmt_lap_time(lt_b),
                "lapTimeDeltaSec": round(lt_b - lt_a, 3) if (lt_a and lt_b) else None,
                "raceGapSec": race_gap_sec,
                "estimatedDistanceGapM": est_dist_gap_m,
                "leaderCode": leader_code,
                "maxSpeedA": round(max((p["speedA"] for p in points), default=0.0), 1),
                "maxSpeedB": round(max((p["speedB"] for p in points), default=0.0), 1),
            },
            "points": points,
            "reason": None if points else "Telemetry comparison unavailable for selected lap.",
        }

    def predictions_for_round(self, round_num: int | None = None) -> dict[str, Any]:
        preds = self._read_generated("predictions2026.json")
        if round_num is None:
            return preds
        r_pred = preds["rounds"].get(str(round_num))
        if r_pred is None:
            raise ApiError(404, "round_not_found", f"Predictions for 2026 round {round_num} not found.")
        return {
            "modelVersion": preds["modelVersion"],
            "trainingYears": preds["trainingYears"],
            "trainingRacesCount": preds["trainingRacesCount"],
            "trainingResultsCount": preds["trainingResultsCount"],
            "pitEfficiencyRowsUsed": preds["pitEfficiencyRowsUsed"],
            "teamHistoricalPitSec": preds.get("teamHistoricalPitSec", {}),
            "driverSeasonPredictions": preds["driverSeasonPredictions"],
            "constructorSeasonPredictions": preds["constructorSeasonPredictions"],
            "roundPrediction": r_pred,
        }

    def _parse_practice_or_quali_classification(
        self,
        drivers_raw: dict[str, Any] | None,
        sl_raw: dict[str, Any],
    ) -> list[dict[str, Any]]:
        drv_meta = {d["driver"]: d for d in (drivers_raw or {}).get("drivers", [])}
        best_by_drv: dict[str, dict[str, Any]] = {}
        n = len(sl_raw.get("drv", []))
        for i in range(n):
            code = sl_raw["drv"][i]
            t = sl_raw["time"][i]
            if not isinstance(t, (int, float)) or float(t) <= 0:
                continue
            val = float(t)
            if code not in best_by_drv or val < best_by_drv[code]["bestSec"]:
                best_by_drv[code] = {
                    "code": code,
                    "bestSec": val,
                    "s1": sl_raw["s1"][i],
                    "s2": sl_raw["s2"][i],
                    "s3": sl_raw["s3"][i],
                    "compound": sl_raw["compound"][i],
                    "life": sl_raw["life"][i],
                    "lap": int(sl_raw["lap"][i] or 0),
                    "team": sl_raw["team"][i],
                }
        ordered = sorted(best_by_drv.values(), key=lambda x: x["bestSec"])
        pole_sec = ordered[0]["bestSec"] if ordered else 0.0
        rows: list[dict[str, Any]] = []
        for idx, item in enumerate(ordered, start=1):
            delta = item["bestSec"] - pole_sec
            prev_delta = item["bestSec"] - ordered[idx - 2]["bestSec"] if idx > 1 else 0.0
            team_name = drv_meta.get(item["code"], {}).get("team") or item.get("team", "")
            rows.append(
                {
                    "position": idx,
                    "grid": idx,
                    "positionsGained": 0,
                    "code": item["code"],
                    "teamId": DRIVER_META_2026.get(item["code"], (item["code"], "mcl"))[1],
                    "gap": "Leader" if idx == 1 else f"+{delta:.3f}",
                    "interval": "—" if idx == 1 else f"+{prev_delta:.3f}",
                    "tyre": _map_compound(item["compound"]),
                    "tyreAge": int(item["life"]) if isinstance(item["life"], (int, float)) else 1,
                    "pitStops": 0,
                    "lastLap": _fmt_lap_time(item["bestSec"]),
                    "bestLap": _fmt_lap_time(item["bestSec"]),
                    "sector1": _fmt_sector(item["s1"]),
                    "sector2": _fmt_sector(item["s2"]),
                    "sector3": _fmt_sector(item["s3"]),
                    "drs": False,
                    "state": "running",
                    "lapsCompleted": item["lap"],
                    "lapsLed": 0,
                }
            )
        for code in sorted(set(drv_meta.keys()) - set(best_by_drv.keys())):
            rows.append(
                {
                    "position": len(rows) + 1,
                    "grid": len(rows) + 1,
                    "positionsGained": 0,
                    "code": code,
                    "teamId": DRIVER_META_2026.get(code, (code, "mcl"))[1],
                    "gap": "NO TIME",
                    "interval": "—",
                    "tyre": "S",
                    "tyreAge": 0,
                    "pitStops": 0,
                    "lastLap": "—",
                    "bestLap": "—",
                    "sector1": "—",
                    "sector2": "—",
                    "sector3": "—",
                    "drs": False,
                    "state": "out",
                    "lapsCompleted": 0,
                    "lapsLed": 0,
                }
            )
        return rows

    # Historical DB analytics endpoints (retained for prediction calibration inspection)
    def overview(self) -> dict[str, Any]:
        return self._read_generated("overview.json")

    def pit_stops(
        self,
        *,
        season: int | None = None,
        era: str | None = None,
        constructor: str | None = None,
        limit: int = 50,
    ) -> dict[str, Any]:
        data: dict[str, Any] = self._read_generated("pitEfficiency.json")
        by_season = data["bySeasonConstructor"]
        fastest = data["fastestStops"]

        if season is not None:
            by_season = [row for row in by_season if row["season"] == season]
            fastest = [row for row in fastest if row["season"] == season]
        elif era and era != "all":
            by_season = [row for row in by_season if row["era"] == era]
            fastest = [row for row in fastest if year_to_era(row["season"]) == era]

        if constructor:
            q = constructor.strip().lower()
            by_season = [
                row
                for row in by_season
                if q in row["constructorName"].lower()
                or q == row["constructorRef"].lower()
                or q == (row.get("teamId") or "").lower()
            ]

        overall = data["overallByConstructor"]
        total_stops_sum = sum(r["totalStops"] for r in overall)
        clean_stops_sum = sum(r["cleanStops"] for r in overall)
        avg = (
            round(sum(r["avgPitSec"] * r["cleanStops"] for r in overall) / clean_stops_sum, 3)
            if clean_stops_sum
            else None
        )
        return {
            "overallByConstructor": overall[:limit],
            "bySeasonConstructor": by_season[:limit],
            "fastestStops": fastest[:limit],
            "summary": {
                "totalStops": total_stops_sum,
                "cleanStops": clean_stops_sum,
                "avgPitSec": avg,
                "fastestPitSec": min((r["fastestPitSec"] for r in overall), default=None),
            },
        }


def _parse_optional_int(query: dict[str, list[str]], key: str) -> int | None:
    raw = query.get(key, [None])[0]
    if raw is None or raw.strip() == "":
        return None
    try:
        return int(raw)
    except ValueError as exc:
        raise ApiError(400, "invalid_parameter", f"Query parameter '{key}' must be an integer.") from exc


def _parse_bounded_int(
    query: dict[str, list[str]],
    key: str,
    default: int,
    minimum: int,
    maximum: int,
) -> int:
    val = _parse_optional_int(query, key)
    if val is None:
        return default
    return max(minimum, min(maximum, val))


def _get_cors_allowed_origins() -> list[str]:
    import os

    raw = os.environ.get("CORS_ALLOWED_ORIGINS", "").strip()
    if raw:
        return [o.strip().rstrip("/") for o in raw.split(",") if o.strip()]
    return ["http://localhost:5173", "http://127.0.0.1:5173"]


def _resolve_cors_origin(request_origin: str | None) -> str:
    allowed = _get_cors_allowed_origins()
    if "*" in allowed:
        return "*"
    if request_origin and request_origin.rstrip("/") in allowed:
        return request_origin.rstrip("/")
    return allowed[0] if allowed else ""


def _get_rate_limit_per_min() -> int:
    import os

    try:
        return max(10, int(os.environ.get("API_RATE_LIMIT_PER_MIN", "120")))
    except ValueError:
        return 120


def create_stdlib_server(
    host: str = "127.0.0.1",
    port: int = 8000,
    service: AnalyticsService | None = None,
) -> ThreadingHTTPServer:
    """Create a zero-dependency threaded HTTP server exposing all /api/v1/* endpoints."""
    import threading
    import time

    svc = service or AnalyticsService()
    rate_limit = _get_rate_limit_per_min()
    rate_lock = threading.Lock()
    rate_buckets: dict[str, list[float]] = {}

    class AnalyticsHandler(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"

        def log_message(self, format: str, *args: Any) -> None:  # noqa: A002
            return

        def _is_rate_limited(self) -> bool:
            ip = self.client_address[0] if self.client_address else "unknown"
            now = time.monotonic()
            cutoff = now - 60.0
            with rate_lock:
                hits = [t for t in rate_buckets.get(ip, []) if t > cutoff]
                if len(hits) >= rate_limit:
                    rate_buckets[ip] = hits
                    return True
                hits.append(now)
                rate_buckets[ip] = hits
            return False

        def _send_json(self, status: int, payload: Any, cache_immutable: bool = False) -> None:
            body = json.dumps(payload, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
            accept_enc = self.headers.get("Accept-Encoding", "")
            use_gzip = "gzip" in accept_enc and len(body) > 4096
            if use_gzip:
                body = gzip.compress(body, compresslevel=5)
            origin = _resolve_cors_origin(self.headers.get("Origin"))
            self.send_response(status)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            if use_gzip:
                self.send_header("Content-Encoding", "gzip")
                self.send_header("Vary", "Accept-Encoding")
            if cache_immutable and status == 200:
                self.send_header("Cache-Control", "public, max-age=86400, immutable")
            else:
                self.send_header("Cache-Control", "public, max-age=60")
            self.send_header("Content-Length", str(len(body)))
            if origin:
                self.send_header("Access-Control-Allow-Origin", origin)
                self.send_header("Vary", "Origin")
            self.send_header("Access-Control-Allow-Methods", "GET, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Content-Type")
            self.end_headers()
            self.wfile.write(body)

        def do_OPTIONS(self) -> None:  # noqa: N802
            origin = _resolve_cors_origin(self.headers.get("Origin"))
            self.send_response(HTTPStatus.NO_CONTENT)
            if origin:
                self.send_header("Access-Control-Allow-Origin", origin)
                self.send_header("Vary", "Origin")
            self.send_header("Access-Control-Allow-Methods", "GET, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Content-Type")
            self.send_header("Content-Length", "0")
            self.end_headers()

        def do_GET(self) -> None:  # noqa: N802
            if self._is_rate_limited():
                self._send_json(429, {"error": {"code": "rate_limited", "message": "Too many requests"}})
                return
            parsed = urlparse(self.path)
            path = parsed.path.rstrip("/") or "/"
            query = parse_qs(parsed.query)

            try:
                if path == "/api/v1/health":
                    self._send_json(200, svc.health())
                elif path == "/api/v1/2026/overview":
                    self._send_json(200, svc.overview_2026())
                elif (m_rp := ROUND_REPLAY_2026_RE.match(path)) is not None:
                    self._send_json(200, svc.round_2026_replay(int(m_rp.group("round"))), cache_immutable=True)
                elif (m_rpp := ROUND_REPLAY_POS_2026_RE.match(path)) is not None:
                    self._send_json(200, svc.round_2026_replay_positions(int(m_rpp.group("round"))), cache_immutable=True)
                elif (m_rpt := ROUND_REPLAY_TEL_2026_RE.match(path)) is not None:
                    raw_drvs = query.get("drivers", [""])[0]
                    drv_list = [d for d in raw_drvs.split(",") if d.strip()]
                    self._send_json(200, svc.round_2026_replay_telemetry(int(m_rpt.group("round")), drv_list))
                elif (m_tl := ROUND_TIMELINE_2026_RE.match(path)) is not None:
                    self._send_json(200, svc.round_2026_timeline(int(m_tl.group("round"))))
                elif (m_rnd := ROUND_2026_RE.match(path)) is not None:
                    self._send_json(
                        200,
                        svc.round_2026(
                            int(m_rnd.group("round")),
                            session=query.get("session", ["race"])[0] or "race",
                        ),
                    )
                elif path == "/api/v1/2026/standings":
                    self._send_json(
                        200,
                        svc.standings_2026(round_num=_parse_optional_int(query, "round")),
                    )
                elif (m_drv := DRIVER_2026_RE.match(path)) is not None:
                    self._send_json(200, svc.driver_2026(m_drv.group("code")))
                elif path == "/api/v1/2026/teams":
                    self._send_json(200, svc.teams_2026())
                elif (m_cmp := TELEMETRY_COMPARE_2026_RE.match(path)) is not None:
                    self._send_json(
                        200,
                        svc.telemetry_2026_compare(
                            int(m_cmp.group("round")),
                            driver_a=query.get("driverA", ["ANT"])[0] or "ANT",
                            driver_b=query.get("driverB", ["VER"])[0] or "VER",
                            lap=_parse_optional_int(query, "lap"),
                        ),
                    )
                elif (m_tel := TELEMETRY_2026_RE.match(path)) is not None:
                    self._send_json(
                        200,
                        svc.telemetry_2026(
                            int(m_tel.group("round")),
                            m_tel.group("session"),
                            m_tel.group("driver"),
                            lap=_parse_optional_int(query, "lap"),
                        ),
                    )
                elif path == "/api/v1/predictions":
                    self._send_json(200, svc.predictions_for_round(None))
                elif (m_pred := PREDICTIONS_ROUND_RE.match(path)) is not None:
                    self._send_json(200, svc.predictions_for_round(int(m_pred.group("round"))))
                elif path == "/api/v1/analytics/overview":
                    self._send_json(200, svc.overview())
                elif path == "/api/v1/analytics/pit-stops":
                    self._send_json(
                        200,
                        svc.pit_stops(
                            season=_parse_optional_int(query, "season"),
                            era=query.get("era", [None])[0],
                            constructor=query.get("constructor", [None])[0],
                            limit=_parse_bounded_int(query, "limit", 50, 1, 500),
                        ),
                    )
                else:
                    self._send_json(
                        404,
                        {"error": {"code": "not_found", "message": f"Unknown endpoint: {path}"}},
                    )
            except ApiError as exc:
                self._send_json(exc.status, {"error": {"code": exc.code, "message": exc.message}})
            except Exception:
                self._send_json(
                    500,
                    {"error": {"code": "internal_error", "message": "Unexpected server error"}},
                )

    return ThreadingHTTPServer((host, port), AnalyticsHandler)


def create_fastapi_app(service: AnalyticsService | None = None) -> Any:
    """Build a FastAPI application when fastapi is installed; returns None otherwise."""
    try:
        from fastapi import FastAPI, Query
        from fastapi.middleware.cors import CORSMiddleware
        from fastapi.responses import JSONResponse
    except ImportError:
        return None

    svc = service or AnalyticsService()
    fastapi_app = FastAPI(title="F1 Race Control 2026 + Historical Prediction API", version="2.0.0")
    fastapi_app.add_middleware(
        CORSMiddleware,
        allow_origins=_get_cors_allowed_origins(),
        allow_methods=["GET", "OPTIONS"],
        allow_headers=["*"],
    )

    @fastapi_app.exception_handler(ApiError)
    async def handle_api_error(_request: Any, exc: ApiError) -> JSONResponse:
        return JSONResponse(
            status_code=exc.status,
            content={"error": {"code": exc.code, "message": exc.message}},
        )

    @fastapi_app.get("/api/v1/health")
    def get_health() -> dict[str, Any]:
        return svc.health()

    @fastapi_app.get("/api/v1/2026/overview")
    def get_2026_overview() -> dict[str, Any]:
        return svc.overview_2026()

    @fastapi_app.get("/api/v1/2026/rounds/{round}/replay")
    def get_2026_round_replay(round: int) -> dict[str, Any]:  # noqa: A002
        return svc.round_2026_replay(round)

    @fastapi_app.get("/api/v1/2026/rounds/{round}/replay-positions")
    def get_2026_round_replay_positions(round: int) -> dict[str, Any]:  # noqa: A002
        return svc.round_2026_replay_positions(round)

    @fastapi_app.get("/api/v1/2026/rounds/{round}/replay-telemetry")
    def get_2026_round_replay_telemetry(round: int, drivers: str = "") -> dict[str, Any]:  # noqa: A002
        drv_list = [d for d in drivers.split(",") if d.strip()]
        return svc.round_2026_replay_telemetry(round, drv_list)

    @fastapi_app.get("/api/v1/2026/rounds/{round}/timeline")
    def get_2026_round_timeline(round: int) -> dict[str, Any]:  # noqa: A002
        return svc.round_2026_timeline(round)

    @fastapi_app.get("/api/v1/2026/rounds/{round}")
    def get_2026_round(round: int, session: str = "race") -> dict[str, Any]:  # noqa: A002
        return svc.round_2026(round, session=session)

    @fastapi_app.get("/api/v1/2026/standings")
    def get_2026_standings(round: int | None = None) -> dict[str, Any]:  # noqa: A002
        return svc.standings_2026(round_num=round)

    @fastapi_app.get("/api/v1/2026/drivers/{code}")
    def get_2026_driver(code: str) -> dict[str, Any]:
        return svc.driver_2026(code)

    @fastapi_app.get("/api/v1/2026/teams")
    def get_2026_teams() -> dict[str, Any]:
        return svc.teams_2026()

    @fastapi_app.get("/api/v1/2026/telemetry/{round}/compare")
    def get_2026_telemetry_compare(
        round: int,  # noqa: A002
        driverA: str = "ANT",  # noqa: N803
        driverB: str = "VER",  # noqa: N803
        lap: int | None = None,
    ) -> dict[str, Any]:
        return svc.telemetry_2026_compare(round, driver_a=driverA, driver_b=driverB, lap=lap)

    @fastapi_app.get("/api/v1/2026/telemetry/{round}/{session}/{driver}")
    def get_2026_telemetry(
        round: int,  # noqa: A002
        session: str,
        driver: str,
        lap: int | None = None,
    ) -> dict[str, Any]:
        return svc.telemetry_2026(round, session, driver, lap=lap)

    @fastapi_app.get("/api/v1/predictions")
    def get_all_predictions() -> dict[str, Any]:
        return svc.predictions_for_round(None)

    @fastapi_app.get("/api/v1/predictions/{round}")
    def get_round_predictions(round: int) -> dict[str, Any]:  # noqa: A002
        return svc.predictions_for_round(round)

    @fastapi_app.get("/api/v1/analytics/overview")
    def get_overview() -> dict[str, Any]:
        return svc.overview()

    @fastapi_app.get("/api/v1/analytics/pit-stops")
    def get_pit_stops(
        season: int | None = None,
        era: str | None = None,
        constructor: str | None = None,
        limit: int = Query(default=50, ge=1, le=500),
    ) -> dict[str, Any]:
        return svc.pit_stops(season=season, era=era, constructor=constructor, limit=limit)

    return fastapi_app


app = create_fastapi_app()


def main() -> None:
    parser = argparse.ArgumentParser(description="Run the F1 2026 + Predictions REST API server.")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8000)
    parser.add_argument("--db", type=Path, default=DEFAULT_DB_PATH)
    parser.add_argument("--generated-dir", type=Path, default=DEFAULT_GENERATED_DIR)
    parser.add_argument("--ti-cache-dir", type=Path, default=DEFAULT_CACHE_DIR)
    args = parser.parse_args()

    svc = AnalyticsService(
        db_path=args.db,
        generated_dir=args.generated_dir,
        ti_cache_dir=args.ti_cache_dir,
    )
    fastapi_app = create_fastapi_app(svc)
    if fastapi_app is not None:
        import uvicorn

        uvicorn.run(fastapi_app, host=args.host, port=args.port)
        return

    server = create_stdlib_server(host=args.host, port=args.port, service=svc)
    print(f"Serving F1 2026 Analytics & Prediction API on http://{args.host}:{args.port}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
