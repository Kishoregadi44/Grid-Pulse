"""Idempotent ETL pipeline for F1 historical (1950-2026) and pit-stop datasets.

Loads all 14 Ergast CSV tables from ``F1 dataset updated/`` plus
``Formula1_Pitstop_Data_1950-2024_all_rounds.csv`` into SQLite
(``backend/data/f1_analytics.db``), and writes compact pre-aggregated JSON
artifacts into ``race-control-prime-main/race-control-prime-main/src/lib/data/generated/``
so SSR and static frontend builds work without a running Python process.
"""

from __future__ import annotations

import argparse
import csv
import json
import sqlite3
import statistics
from collections import defaultdict
from dataclasses import dataclass
from pathlib import Path
from typing import Any

PROJECT_ROOT = Path(__file__).resolve().parents[2]
DEFAULT_DATASET_DIR = PROJECT_ROOT / "F1 dataset updated"
DEFAULT_PIT_EFF_CSV = (
    PROJECT_ROOT
    / "F1 Pit Stop Efficiency dataset"
    / "Formula1_Pitstop_Data_1950-2024_all_rounds.csv"
)
DEFAULT_SCHEMA_PATH = PROJECT_ROOT / "backend" / "schema.sql"
DEFAULT_DB_PATH = PROJECT_ROOT / "backend" / "data" / "f1_analytics.db"
DEFAULT_GENERATED_DIR = (
    PROJECT_ROOT
    / "race-control-prime-main"
    / "race-control-prime-main"
    / "src"
    / "lib"
    / "data"
    / "generated"
)

TEAM_COLORS: dict[str, str] = {
    "mcl": "#ff8000",
    "fer": "#e8002d",
    "mer": "#00d7b6",
    "rbr": "#3671c6",
    "ast": "#229971",
    "alp": "#0093cc",
    "wil": "#1868db",
    "rb": "#6c98ff",
    "haas": "#b6babd",
    "audi": "#3fb950",
    "cad": "#c9a24b",
}

HISTORICAL_CONSTRUCTOR_COLORS: dict[str, str] = {
    "renault": "#fff500",
    "lotus_f1": "#c9a24b",
    "team_lotus": "#1b5e20",
    "lotus-climax": "#1b5e20",
    "lotus-ford": "#1b5e20",
    "brabham": "#00695c",
    "tyrrell": "#1565c0",
    "benetton": "#00a8e8",
    "brawn": "#b2ff59",
    "bar": "#e0e0e0",
    "honda": "#d32f2f",
    "force_india": "#f596c8",
    "racing_point": "#f596c8",
    "alfa": "#900000",
    "cooper": "#2e7d32",
    "brm": "#1b5e20",
    "matra": "#1976d2",
    "jordan": "#fdd835",
    "stewart": "#eceff1",
    "jaguar": "#006644",
    "toyota": "#d50000",
    "ligier": "#0288d1",
    "maserati": "#b71c1c",
}

CONSTRUCTOR_REF_TO_TEAM_ID: dict[str, str] = {
    "mclaren": "mcl",
    "ferrari": "fer",
    "mercedes": "mer",
    "red_bull": "rbr",
    "aston_martin": "ast",
    "alpine": "alp",
    "williams": "wil",
    "rb": "rb",
    "alphatauri": "rb",
    "toro_rosso": "rb",
    "haas": "haas",
    "audi": "audi",
    "sauber": "audi",
    "bmw_sauber": "audi",
    "cadillac": "cad",
}

ERAS: list[dict[str, Any]] = [
    {"id": "classic", "label": "Classic Era (1950-1982)", "fromYear": 1950, "toYear": 1982},
    {"id": "modern-na", "label": "Turbo / V10 / V8 (1983-2013)", "fromYear": 1983, "toYear": 2013},
    {"id": "turbo-hybrid", "label": "Turbo-Hybrid (2014-2021)", "fromYear": 2014, "toYear": 2021},
    {"id": "ground-effect", "label": "Ground Effect (2022-2025)", "fromYear": 2022, "toYear": 2025},
    {"id": "2026-regs", "label": "2026 Active Aero (2026)", "fromYear": 2026, "toYear": 2026},
]


def year_to_era(year: int) -> str:
    """Return the regulation era id for a given season year."""
    for era in ERAS:
        if era["fromYear"] <= year <= era["toYear"]:
            return str(era["id"])
    return "2026-regs" if year > 2026 else "classic"


def resolve_team_id(constructor_ref: str, year: int | None = None) -> str | None:
    """Resolve an Ergast constructorRef to a 2026 TeamId when applicable."""
    if constructor_ref == "alfa" and year is not None and 2019 <= year <= 2023:
        return "audi"
    return CONSTRUCTOR_REF_TO_TEAM_ID.get(constructor_ref)


def resolve_constructor_color(constructor_ref: str, year: int | None = None) -> str:
    """Pick a deterministic hex color for a constructor."""
    team_id = resolve_team_id(constructor_ref, year)
    if team_id and team_id in TEAM_COLORS:
        return TEAM_COLORS[team_id]
    if constructor_ref in HISTORICAL_CONSTRUCTOR_COLORS:
        return HISTORICAL_CONSTRUCTOR_COLORS[constructor_ref]
    return "#94a3b8"


def _to_int(val: str | None) -> int | None:
    if val is None:
        return None
    s = val.strip()
    if not s or s == "\\N":
        return None
    try:
        return int(s)
    except ValueError:
        try:
            return int(float(s))
        except ValueError:
            return None


def _to_float(val: str | None) -> float | None:
    if val is None:
        return None
    s = val.strip()
    if not s or s == "\\N":
        return None
    try:
        return float(s)
    except ValueError:
        return None


def _to_str(val: str | None) -> str | None:
    if val is None:
        return None
    s = val.strip()
    if not s or s == "\\N":
        return None
    return s


def _read_csv(path: Path) -> list[dict[str, str]]:
    if not path.exists():
        raise FileNotFoundError(f"Required CSV file not found: {path}")
    with path.open("r", encoding="utf-8", errors="replace", newline="") as handle:
        return list(csv.DictReader(handle))


@dataclass(frozen=True)
class EtlSummary:
    """Counts produced by a single ETL execution."""

    db_path: str
    generated_dir: str
    seasons_count: int
    races_count: int
    drivers_count: int
    constructors_count: int
    results_count: int
    pit_stops_count: int
    pit_efficiency_count: int
    lap_times_count: int

    def to_dict(self) -> dict[str, Any]:
        return {
            "db_path": self.db_path,
            "generated_dir": self.generated_dir,
            "seasons_count": self.seasons_count,
            "races_count": self.races_count,
            "drivers_count": self.drivers_count,
            "constructors_count": self.constructors_count,
            "results_count": self.results_count,
            "pit_stops_count": self.pit_stops_count,
            "pit_efficiency_count": self.pit_efficiency_count,
            "lap_times_count": self.lap_times_count,
        }


def _ingest_sqlite(
    db_path: Path,
    schema_path: Path,
    dataset_dir: Path,
    pit_eff_csv: Path,
) -> dict[str, int]:
    """Load all 14 Ergast tables + pit_stop_efficiency idempotently into SQLite."""
    db_path.parent.mkdir(parents=True, exist_ok=True)
    schema_sql = schema_path.read_text(encoding="utf-8")

    conn = sqlite3.connect(str(db_path))
    try:
        conn.execute("PRAGMA journal_mode = WAL;")
        conn.execute("PRAGMA synchronous = NORMAL;")
        conn.execute("PRAGMA foreign_keys = OFF;")
        conn.executescript(schema_sql)

        tables_clear_order = [
            "pit_stop_efficiency",
            "pit_stops",
            "lap_times",
            "constructor_results",
            "constructor_standings",
            "driver_standings",
            "qualifying",
            "sprint_results",
            "results",
            "status",
            "races",
            "drivers",
            "constructors",
            "circuits",
            "seasons",
        ]

        counts: dict[str, int] = {}
        with conn:
            for tbl in tables_clear_order:
                conn.execute(f"DELETE FROM {tbl};")

            seasons_rows = [
                (_to_int(r["year"]), _to_str(r.get("url")))
                for r in _read_csv(dataset_dir / "seasons.csv")
            ]
            conn.executemany("INSERT INTO seasons (year, url) VALUES (?, ?);", seasons_rows)
            counts["seasons"] = len(seasons_rows)

            circuits_rows = [
                (
                    _to_int(r["circuitId"]),
                    r["circuitRef"],
                    r["name"],
                    _to_str(r.get("location")),
                    _to_str(r.get("country")),
                    _to_float(r.get("lat")),
                    _to_float(r.get("lng")),
                    _to_int(r.get("alt")),
                    _to_str(r.get("url")),
                )
                for r in _read_csv(dataset_dir / "circuits.csv")
            ]
            conn.executemany(
                "INSERT INTO circuits (circuit_id, circuit_ref, name, location, country, lat, lng, alt, url) "
                "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);",
                circuits_rows,
            )
            counts["circuits"] = len(circuits_rows)

            constructors_rows = [
                (
                    _to_int(r["constructorId"]),
                    r["constructorRef"],
                    r["name"],
                    _to_str(r.get("nationality")),
                    _to_str(r.get("url")),
                )
                for r in _read_csv(dataset_dir / "constructors.csv")
            ]
            conn.executemany(
                "INSERT INTO constructors (constructor_id, constructor_ref, name, nationality, url) "
                "VALUES (?, ?, ?, ?, ?);",
                constructors_rows,
            )
            counts["constructors"] = len(constructors_rows)

            drivers_rows = [
                (
                    _to_int(r["driverId"]),
                    r["driverRef"],
                    _to_int(r.get("number")),
                    _to_str(r.get("code")),
                    r["forename"],
                    r["surname"],
                    _to_str(r.get("dob")),
                    _to_str(r.get("nationality")),
                    _to_str(r.get("url")),
                )
                for r in _read_csv(dataset_dir / "drivers.csv")
            ]
            conn.executemany(
                "INSERT INTO drivers (driver_id, driver_ref, number, code, forename, surname, dob, nationality, url) "
                "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);",
                drivers_rows,
            )
            counts["drivers"] = len(drivers_rows)

            races_rows = [
                (
                    _to_int(r["raceId"]),
                    _to_int(r["year"]),
                    _to_int(r["round"]),
                    _to_int(r["circuitId"]),
                    r["name"],
                    _to_str(r.get("date")),
                    _to_str(r.get("time")),
                    _to_str(r.get("url")),
                    _to_str(r.get("fp1_date")),
                    _to_str(r.get("fp1_time")),
                    _to_str(r.get("fp2_date")),
                    _to_str(r.get("fp2_time")),
                    _to_str(r.get("fp3_date")),
                    _to_str(r.get("fp3_time")),
                    _to_str(r.get("quali_date")),
                    _to_str(r.get("quali_time")),
                    _to_str(r.get("sprint_date")),
                    _to_str(r.get("sprint_time")),
                )
                for r in _read_csv(dataset_dir / "races.csv")
            ]
            conn.executemany(
                "INSERT INTO races (race_id, year, round, circuit_id, name, date, time, url, "
                "fp1_date, fp1_time, fp2_date, fp2_time, fp3_date, fp3_time, quali_date, quali_time, sprint_date, sprint_time) "
                "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);",
                races_rows,
            )
            counts["races"] = len(races_rows)

            status_rows = [
                (_to_int(r["statusId"]), r["status"])
                for r in _read_csv(dataset_dir / "status.csv")
            ]
            conn.executemany("INSERT INTO status (status_id, status) VALUES (?, ?);", status_rows)
            counts["status"] = len(status_rows)

            results_rows = [
                (
                    _to_int(r["resultId"]),
                    _to_int(r["raceId"]),
                    _to_int(r["driverId"]),
                    _to_int(r["constructorId"]),
                    _to_int(r.get("number")),
                    _to_int(r.get("grid")),
                    _to_int(r.get("position")),
                    _to_str(r.get("positionText")),
                    _to_int(r["positionOrder"]) or 0,
                    _to_float(r.get("points")) or 0.0,
                    _to_int(r.get("laps")),
                    _to_str(r.get("time")),
                    _to_int(r.get("milliseconds")),
                    _to_int(r.get("fastestLap")),
                    _to_int(r.get("rank")),
                    _to_str(r.get("fastestLapTime")),
                    _to_float(r.get("fastestLapSpeed")),
                    _to_int(r.get("statusId")),
                )
                for r in _read_csv(dataset_dir / "results.csv")
            ]
            conn.executemany(
                "INSERT INTO results (result_id, race_id, driver_id, constructor_id, number, grid, "
                "position, position_text, position_order, points, laps, time, milliseconds, "
                "fastest_lap, rank, fastest_lap_time, fastest_lap_speed, status_id) "
                "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);",
                results_rows,
            )
            counts["results"] = len(results_rows)

            sprint_rows = [
                (
                    _to_int(r["resultId"]),
                    _to_int(r["raceId"]),
                    _to_int(r["driverId"]),
                    _to_int(r["constructorId"]),
                    _to_int(r.get("number")),
                    _to_int(r.get("grid")),
                    _to_int(r.get("position")),
                    _to_str(r.get("positionText")),
                    _to_int(r["positionOrder"]) or 0,
                    _to_float(r.get("points")) or 0.0,
                    _to_int(r.get("laps")),
                    _to_str(r.get("time")),
                    _to_int(r.get("milliseconds")),
                    _to_int(r.get("fastestLap")),
                    _to_str(r.get("fastestLapTime")),
                    _to_int(r.get("statusId")),
                    _to_int(r.get("rank")),
                )
                for r in _read_csv(dataset_dir / "sprint_results.csv")
            ]
            conn.executemany(
                "INSERT INTO sprint_results (result_id, race_id, driver_id, constructor_id, number, grid, "
                "position, position_text, position_order, points, laps, time, milliseconds, "
                "fastest_lap, fastest_lap_time, status_id, rank) "
                "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);",
                sprint_rows,
            )
            counts["sprint_results"] = len(sprint_rows)

            qualifying_rows = [
                (
                    _to_int(r["qualifyId"]),
                    _to_int(r["raceId"]),
                    _to_int(r["driverId"]),
                    _to_int(r["constructorId"]),
                    _to_int(r.get("number")),
                    _to_int(r.get("position")),
                    _to_str(r.get("q1")),
                    _to_str(r.get("q2")),
                    _to_str(r.get("q3")),
                )
                for r in _read_csv(dataset_dir / "qualifying.csv")
            ]
            conn.executemany(
                "INSERT INTO qualifying (qualify_id, race_id, driver_id, constructor_id, number, position, q1, q2, q3) "
                "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);",
                qualifying_rows,
            )
            counts["qualifying"] = len(qualifying_rows)

            ds_rows = [
                (
                    _to_int(r["driverStandingsId"]),
                    _to_int(r["raceId"]),
                    _to_int(r["driverId"]),
                    _to_float(r.get("points")) or 0.0,
                    _to_int(r.get("position")),
                    _to_str(r.get("positionText")),
                    _to_int(r.get("wins")) or 0,
                )
                for r in _read_csv(dataset_dir / "driver_standings.csv")
            ]
            conn.executemany(
                "INSERT INTO driver_standings (driver_standings_id, race_id, driver_id, points, position, position_text, wins) "
                "VALUES (?, ?, ?, ?, ?, ?, ?);",
                ds_rows,
            )
            counts["driver_standings"] = len(ds_rows)

            cs_rows = [
                (
                    _to_int(r["constructorStandingsId"]),
                    _to_int(r["raceId"]),
                    _to_int(r["constructorId"]),
                    _to_float(r.get("points")) or 0.0,
                    _to_int(r.get("position")),
                    _to_str(r.get("positionText")),
                    _to_int(r.get("wins")) or 0,
                )
                for r in _read_csv(dataset_dir / "constructor_standings.csv")
            ]
            conn.executemany(
                "INSERT INTO constructor_standings (constructor_standings_id, race_id, constructor_id, points, position, position_text, wins) "
                "VALUES (?, ?, ?, ?, ?, ?, ?);",
                cs_rows,
            )
            counts["constructor_standings"] = len(cs_rows)

            cr_rows = [
                (
                    _to_int(r["constructorResultsId"]),
                    _to_int(r["raceId"]),
                    _to_int(r["constructorId"]),
                    _to_float(r.get("points")) or 0.0,
                    _to_str(r.get("status")),
                )
                for r in _read_csv(dataset_dir / "constructor_results.csv")
            ]
            conn.executemany(
                "INSERT INTO constructor_results (constructor_results_id, race_id, constructor_id, points, status) "
                "VALUES (?, ?, ?, ?, ?);",
                cr_rows,
            )
            counts["constructor_results"] = len(cr_rows)

            lap_path = dataset_dir / "lap_times.csv"
            with lap_path.open("r", encoding="utf-8", errors="replace", newline="") as handle:
                lap_reader = csv.DictReader(handle)
                batch: list[tuple[Any, ...]] = []
                lap_total = 0
                for idx, r in enumerate(lap_reader, start=1):
                    batch.append(
                        (
                            idx,
                            _to_int(r["raceId"]),
                            _to_int(r["driverId"]),
                            _to_int(r["lap"]),
                            _to_int(r.get("position")),
                            _to_str(r.get("time")),
                            _to_int(r.get("milliseconds")),
                        )
                    )
                    if len(batch) >= 50000:
                        conn.executemany(
                            "INSERT INTO lap_times (id, race_id, driver_id, lap, position, time, milliseconds) "
                            "VALUES (?, ?, ?, ?, ?, ?, ?);",
                            batch,
                        )
                        lap_total += len(batch)
                        batch.clear()
                if batch:
                    conn.executemany(
                        "INSERT INTO lap_times (id, race_id, driver_id, lap, position, time, milliseconds) "
                        "VALUES (?, ?, ?, ?, ?, ?, ?);",
                        batch,
                    )
                    lap_total += len(batch)
                counts["lap_times"] = lap_total

            ps_rows = [
                (
                    _to_int(r["raceId"]),
                    _to_int(r["driverId"]),
                    _to_int(r["stop"]),
                    _to_int(r["lap"]),
                    _to_str(r.get("time")),
                    _to_str(r.get("duration")),
                    _to_int(r.get("milliseconds")),
                )
                for r in _read_csv(dataset_dir / "pit_stops.csv")
            ]
            conn.executemany(
                "INSERT INTO pit_stops (race_id, driver_id, stop, lap, time, duration, milliseconds) "
                "VALUES (?, ?, ?, ?, ?, ?, ?);",
                ps_rows,
            )
            counts["pit_stops"] = len(ps_rows)

            pe_rows = [
                (
                    idx,
                    _to_int(r["Season"]) or 0,
                    _to_int(r["Round"]) or 0,
                    r["Circuit"],
                    r["Driver"],
                    r["Constructor"],
                    _to_int(r.get("Laps")),
                    _to_int(r.get("Position")),
                    _to_int(r.get("TotalPitStops")) or 0,
                    _to_float(r.get("AvgPitStopTime")),
                    _to_str(r.get("PitStops")),
                )
                for idx, r in enumerate(_read_csv(pit_eff_csv), start=1)
            ]
            conn.executemany(
                "INSERT INTO pit_stop_efficiency "
                "(id, season, round, circuit, driver, constructor, laps, position, "
                "total_pit_stops, avg_pit_stop_time, pit_stops_json) "
                "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);",
                pe_rows,
            )
            counts["pit_stop_efficiency"] = len(pe_rows)

        conn.execute("PRAGMA foreign_keys = ON;")
        return counts
    finally:
        conn.close()


def _write_json(path: Path, payload: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")


def _generate_frontend_artifacts(db_path: Path, out_dir: Path) -> None:
    """Query SQLite and emit compact pre-aggregated JSON artifacts for SSR/edge fallback."""
    conn = sqlite3.connect(str(db_path))
    conn.row_factory = sqlite3.Row
    try:
        # Load core lookup dictionaries
        drivers = {
            row["driver_id"]: dict(row)
            for row in conn.execute("SELECT * FROM drivers").fetchall()
        }
        constructors = {
            row["constructor_id"]: dict(row)
            for row in conn.execute("SELECT * FROM constructors").fetchall()
        }
        races = [
            dict(row)
            for row in conn.execute("SELECT * FROM races ORDER BY year ASC, round ASC").fetchall()
        ]
        race_by_id = {r["race_id"]: r for r in races}

        # Map each driver+season to primary constructor in that season
        driver_season_constructor: dict[tuple[int, int], int] = {}
        driver_primary_constructor: dict[int, int] = {}
        driver_constructor_counts: dict[int, dict[int, int]] = defaultdict(lambda: defaultdict(int))
        driver_seasons: dict[int, set[int]] = defaultdict(set)
        constructor_seasons: dict[int, set[int]] = defaultdict(set)

        for row in conn.execute(
            "SELECT r.race_id, ra.year, r.driver_id, r.constructor_id, r.position_order, r.grid, r.rank, r.points "
            "FROM results r JOIN races ra ON ra.race_id = r.race_id"
        ).fetchall():
            yr = row["year"]
            did = row["driver_id"]
            cid = row["constructor_id"]
            driver_seasons[did].add(yr)
            constructor_seasons[cid].add(yr)
            driver_season_constructor[(did, yr)] = cid
            driver_constructor_counts[did][cid] += 1

        for did, cid_counts in driver_constructor_counts.items():
            # Prefer latest season constructor, breaking ties by starts
            latest_yr = max(driver_seasons[did]) if driver_seasons[did] else None
            if latest_yr is not None and (did, latest_yr) in driver_season_constructor:
                driver_primary_constructor[did] = driver_season_constructor[(did, latest_yr)]
            else:
                driver_primary_constructor[did] = max(cid_counts.items(), key=lambda kv: kv[1])[0]

        # Sprint points per driver & constructor (career + season)
        driver_sprint_pts: dict[int, float] = defaultdict(float)
        constructor_sprint_pts: dict[int, float] = defaultdict(float)
        for row in conn.execute(
            "SELECT driver_id, constructor_id, points FROM sprint_results"
        ).fetchall():
            driver_sprint_pts[row["driver_id"]] += row["points"] or 0.0
            constructor_sprint_pts[row["constructor_id"]] += row["points"] or 0.0

        # Season completion & champions
        races_by_year: dict[int, list[dict[str, Any]]] = defaultdict(list)
        for r in races:
            races_by_year[r["year"]].append(r)

        ds_rows = conn.execute(
            "SELECT ds.race_id, ds.driver_id, ds.points, ds.position, ds.wins, ra.year, ra.round "
            "FROM driver_standings ds JOIN races ra ON ra.race_id = ds.race_id "
            "ORDER BY ra.year ASC, ra.round ASC, ds.position ASC"
        ).fetchall()
        cs_rows = conn.execute(
            "SELECT cs.race_id, cs.constructor_id, cs.points, cs.position, cs.wins, ra.year, ra.round "
            "FROM constructor_standings cs JOIN races ra ON ra.race_id = cs.race_id "
            "ORDER BY ra.year ASC, ra.round ASC, cs.position ASC"
        ).fetchall()

        ds_by_race: dict[int, list[sqlite3.Row]] = defaultdict(list)
        for row in ds_rows:
            ds_by_race[row["race_id"]].append(row)

        cs_by_race: dict[int, list[sqlite3.Row]] = defaultdict(list)
        for row in cs_rows:
            cs_by_race[row["race_id"]].append(row)

        completed_races_by_year: dict[int, int] = {
            row["year"]: row["completed_races"]
            for row in conn.execute("SELECT year, completed_races FROM v_season_summary").fetchall()
        }

        # Pit stop clean stats by race/season/constructor (1994-2026 from pit_stops joined with results)
        # Clean pit stop filter: 1.0s <= duration <= 60.0s excludes red-flag stationary periods
        ps_joined = conn.execute(
            """
            SELECT
                ra.year AS season,
                ra.round AS round,
                ra.name AS race_name,
                ps.driver_id,
                res.constructor_id,
                ps.milliseconds / 1000.0 AS sec
            FROM pit_stops ps
            JOIN races ra ON ra.race_id = ps.race_id
            JOIN results res ON res.race_id = ps.race_id AND res.driver_id = ps.driver_id
            WHERE ps.milliseconds IS NOT NULL AND ps.milliseconds > 0
            """
        ).fetchall()

        season_pit_secs: dict[int, list[float]] = defaultdict(list)
        season_fastest_pit: dict[int, dict[str, Any]] = {}
        pit_by_season_constructor: dict[tuple[int, int], list[float]] = defaultdict(list)
        pit_total_by_season_constructor: dict[tuple[int, int], int] = defaultdict(int)
        pit_overall_by_constructor: dict[int, list[float]] = defaultdict(list)
        pit_total_by_constructor: dict[int, int] = defaultdict(int)
        clean_stop_records: list[dict[str, Any]] = []

        for row in ps_joined:
            season = row["season"]
            cid = row["constructor_id"]
            did = row["driver_id"]
            sec = row["sec"]
            pit_total_by_season_constructor[(season, cid)] += 1
            pit_total_by_constructor[cid] += 1
            if 1.0 <= sec <= 60.0:
                season_pit_secs[season].append(sec)
                pit_by_season_constructor[(season, cid)].append(sec)
                pit_overall_by_constructor[cid].append(sec)
                d_info = drivers.get(did, {})
                c_info = constructors.get(cid, {})
                d_name = f"{d_info.get('forename', '')} {d_info.get('surname', '')}".strip()
                rec = {
                    "season": season,
                    "round": row["round"],
                    "raceName": row["race_name"],
                    "driverId": did,
                    "driverCode": d_info.get("code") or d_info.get("driver_ref", "").upper()[:3],
                    "driverName": d_name,
                    "constructorId": cid,
                    "constructorName": c_info.get("name", ""),
                    "teamId": resolve_team_id(c_info.get("constructor_ref", ""), season),
                    "color": resolve_constructor_color(c_info.get("constructor_ref", ""), season),
                    "durationSec": round(sec, 3),
                }
                clean_stop_records.append(rec)
                cur_fast = season_fastest_pit.get(season)
                if cur_fast is None or sec < cur_fast["durationSec"]:
                    season_fastest_pit[season] = rec

        clean_stop_records.sort(key=lambda x: x["durationSec"])
        fastest_stops = clean_stop_records[:25]

        # Count driver & constructor championships from completed final rounds
        driver_titles: dict[int, int] = defaultdict(int)
        constructor_titles: dict[int, int] = defaultdict(int)

        seasons_payload: list[dict[str, Any]] = []
        season_points_payload: dict[str, Any] = {}

        # Per-season race wins & podiums
        season_race_stats = {
            row["year"]: {"wins": row["wins"], "podiums": row["podiums"]}
            for row in conn.execute(
                """
                SELECT ra.year,
                       SUM(CASE WHEN res.position_order = 1 THEN 1 ELSE 0 END) AS wins,
                       SUM(CASE WHEN res.position_order BETWEEN 1 AND 3 THEN 1 ELSE 0 END) AS podiums
                FROM results res
                JOIN races ra ON ra.race_id = res.race_id
                GROUP BY ra.year
                """
            ).fetchall()
        }

        for year in sorted(races_by_year):
            yr_races = races_by_year[year]
            scheduled = len(yr_races)
            completed = completed_races_by_year.get(year, 0)
            last_race = yr_races[-1]
            # Find latest race with driver standings
            completed_yr_races = [r for r in yr_races if r["race_id"] in ds_by_race]
            is_complete = (last_race["race_id"] in ds_by_race) and (completed >= scheduled)

            leader_driver = None
            leader_constructor = None
            driver_champion = None
            constructor_champion = None

            if completed_yr_races:
                latest_ds_race = completed_yr_races[-1]
                top_ds = ds_by_race[latest_ds_race["race_id"]][0]
                did = top_ds["driver_id"]
                d_info = drivers[did]
                cid = driver_season_constructor.get((did, year))
                c_info = constructors.get(cid, {}) if cid else {}
                c_ref = c_info.get("constructor_ref", "")
                leader_driver = {
                    "driverId": did,
                    "code": d_info["code"] or d_info["driver_ref"][:3].upper(),
                    "name": f"{d_info['forename']} {d_info['surname']}",
                    "points": round(float(top_ds["points"]), 1),
                    "wins": int(top_ds["wins"]),
                    "constructorName": c_info.get("name", ""),
                    "teamId": resolve_team_id(c_ref, year),
                    "color": resolve_constructor_color(c_ref, year),
                }
                if is_complete:
                    driver_champion = leader_driver
                    driver_titles[did] += 1

            completed_cs_races = [r for r in yr_races if r["race_id"] in cs_by_race]
            if completed_cs_races:
                latest_cs_race = completed_cs_races[-1]
                top_cs = cs_by_race[latest_cs_race["race_id"]][0]
                cid = top_cs["constructor_id"]
                c_info = constructors[cid]
                c_ref = c_info["constructor_ref"]
                leader_constructor = {
                    "constructorId": cid,
                    "constructorRef": c_ref,
                    "name": c_info["name"],
                    "points": round(float(top_cs["points"]), 1),
                    "wins": int(top_cs["wins"]),
                    "teamId": resolve_team_id(c_ref, year),
                    "color": resolve_constructor_color(c_ref, year),
                }
                if is_complete and last_race["race_id"] in cs_by_race:
                    constructor_champion = leader_constructor
                    constructor_titles[cid] += 1

            pit_list = season_pit_secs.get(year, [])
            avg_pit = round(sum(pit_list) / len(pit_list), 3) if pit_list else None
            fast_pit = season_fastest_pit.get(year)

            seasons_payload.append(
                {
                    "year": year,
                    "era": year_to_era(year),
                    "scheduledRaces": scheduled,
                    "completedRaces": completed,
                    "isComplete": is_complete,
                    "driverChampion": driver_champion,
                    "constructorChampion": constructor_champion,
                    "leaderDriver": leader_driver,
                    "leaderConstructor": leader_constructor,
                    "totalWins": season_race_stats.get(year, {}).get("wins", 0),
                    "totalPodiums": season_race_stats.get(year, {}).get("podiums", 0),
                    "avgCleanPitSec": avg_pit,
                    "fastestPitSec": fast_pit["durationSec"] if fast_pit else None,
                    "fastestPitDriver": fast_pit["driverName"] if fast_pit else None,
                    "fastestPitConstructor": fast_pit["constructorName"] if fast_pit else None,
                }
            )

            # Build SeasonPointsProgression for this year (top 10 drivers & top 10 constructors)
            rounds_meta = [
                {
                    "round": r["round"],
                    "raceId": r["race_id"],
                    "raceName": r["name"],
                    "shortName": r["name"].replace(" Grand Prix", " GP"),
                    "date": r["date"] or "",
                }
                for r in completed_yr_races
            ]

            top_driver_ids: list[int] = []
            driver_final_meta: dict[int, tuple[float, int]] = {}
            if completed_yr_races:
                latest_rows = ds_by_race[completed_yr_races[-1]["race_id"]]
                for row in latest_rows[:10]:
                    top_driver_ids.append(row["driver_id"])
                    driver_final_meta[row["driver_id"]] = (
                        round(float(row["points"]), 1),
                        int(row["position"] or 99),
                    )

            drivers_prog = []
            for did in top_driver_ids:
                d_info = drivers[did]
                cid = driver_season_constructor.get((did, year))
                c_info = constructors.get(cid, {}) if cid else {}
                c_ref = c_info.get("constructor_ref", "")
                pts_series: list[float] = []
                last_pts = 0.0
                for r in completed_yr_races:
                    found = next((x for x in ds_by_race[r["race_id"]] if x["driver_id"] == did), None)
                    if found is not None:
                        last_pts = round(float(found["points"]), 1)
                    pts_series.append(last_pts)
                f_pts, f_pos = driver_final_meta[did]
                drivers_prog.append(
                    {
                        "driverId": did,
                        "code": d_info["code"] or d_info["driver_ref"][:3].upper(),
                        "fullName": f"{d_info['forename']} {d_info['surname']}",
                        "constructorName": c_info.get("name", ""),
                        "teamId": resolve_team_id(c_ref, year),
                        "color": resolve_constructor_color(c_ref, year),
                        "finalPoints": f_pts,
                        "finalPosition": f_pos,
                        "pointsByRound": pts_series,
                    }
                )

            top_constructor_ids: list[int] = []
            constructor_final_meta: dict[int, tuple[float, int]] = {}
            if completed_cs_races:
                latest_cs_rows = cs_by_race[completed_cs_races[-1]["race_id"]]
                for row in latest_cs_rows[:10]:
                    top_constructor_ids.append(row["constructor_id"])
                    constructor_final_meta[row["constructor_id"]] = (
                        round(float(row["points"]), 1),
                        int(row["position"] or 99),
                    )

            constructors_prog = []
            for cid in top_constructor_ids:
                c_info = constructors[cid]
                c_ref = c_info["constructor_ref"]
                pts_series = []
                last_pts = 0.0
                for r in completed_yr_races:
                    found = next((x for x in cs_by_race[r["race_id"]] if x["constructor_id"] == cid), None)
                    if found is not None:
                        last_pts = round(float(found["points"]), 1)
                    pts_series.append(last_pts)
                f_pts, f_pos = constructor_final_meta[cid]
                constructors_prog.append(
                    {
                        "constructorId": cid,
                        "name": c_info["name"],
                        "teamId": resolve_team_id(c_ref, year),
                        "color": resolve_constructor_color(c_ref, year),
                        "finalPoints": f_pts,
                        "finalPosition": f_pos,
                        "pointsByRound": pts_series,
                    }
                )

            season_points_payload[str(year)] = {
                "year": year,
                "rounds": rounds_meta,
                "drivers": drivers_prog,
                "constructors": constructors_prog,
            }

        # Driver career stats
        driver_career_payload: list[dict[str, Any]] = []
        for row in conn.execute("SELECT * FROM v_driver_career_stats").fetchall():
            did = row["driver_id"]
            starts = int(row["starts"] or 0)
            wins = int(row["wins"] or 0)
            podiums = int(row["podiums"] or 0)
            poles = int(row["poles"] or 0)
            fl = int(row["fastest_laps"] or 0)
            total_pts = round(float(row["race_points"] or 0.0) + driver_sprint_pts.get(did, 0.0), 1)
            titles = driver_titles.get(did, 0)
            yrs = sorted(driver_seasons.get(did, set()))
            eras = sorted({year_to_era(y) for y in yrs})
            prim_cid = driver_primary_constructor.get(did)
            prim_c = constructors.get(prim_cid, {}) if prim_cid else {}
            prim_ref = prim_c.get("constructor_ref", "")
            last_yr = row["last_year"]
            driver_career_payload.append(
                {
                    "driverId": did,
                    "driverRef": row["driver_ref"],
                    "code": row["code"] or row["driver_ref"][:3].upper(),
                    "fullName": row["full_name"],
                    "nationality": row["nationality"] or "",
                    "championships": titles,
                    "wins": wins,
                    "podiums": podiums,
                    "poles": poles,
                    "fastestLaps": fl,
                    "starts": starts,
                    "points": total_pts,
                    "winRate": round((wins / starts) * 100.0, 2) if starts else 0.0,
                    "podiumRate": round((podiums / starts) * 100.0, 2) if starts else 0.0,
                    "firstYear": row["first_year"],
                    "lastYear": last_yr,
                    "primaryConstructor": prim_c.get("name"),
                    "primaryTeamId": resolve_team_id(prim_ref, last_yr),
                    "teamColor": resolve_constructor_color(prim_ref, last_yr),
                    "eras": eras,
                    "seasons": yrs,
                }
            )
        driver_career_payload.sort(
            key=lambda d: (-d["championships"], -d["wins"], -d["podiums"], -d["points"], -d["starts"])
        )

        # Constructor career stats
        constructor_career_payload: list[dict[str, Any]] = []
        for row in conn.execute("SELECT * FROM v_constructor_career_stats").fetchall():
            cid = row["constructor_id"]
            c_ref = row["constructor_ref"]
            starts = int(row["starts"] or 0)
            wins = int(row["wins"] or 0)
            podiums = int(row["podiums"] or 0)
            poles = int(row["poles"] or 0)
            fl = int(row["fastest_laps"] or 0)
            total_pts = round(float(row["race_points"] or 0.0) + constructor_sprint_pts.get(cid, 0.0), 1)
            titles = constructor_titles.get(cid, 0)
            yrs = sorted(constructor_seasons.get(cid, set()))
            eras = sorted({year_to_era(y) for y in yrs})
            last_yr = row["last_year"]
            constructor_career_payload.append(
                {
                    "constructorId": cid,
                    "constructorRef": c_ref,
                    "name": row["name"],
                    "nationality": row["nationality"] or "",
                    "teamId": resolve_team_id(c_ref, last_yr),
                    "color": resolve_constructor_color(c_ref, last_yr),
                    "championships": titles,
                    "wins": wins,
                    "podiums": podiums,
                    "poles": poles,
                    "fastestLaps": fl,
                    "starts": starts,
                    "points": total_pts,
                    "winRate": round((wins / starts) * 100.0, 2) if starts else 0.0,
                    "firstYear": row["first_year"],
                    "lastYear": last_yr,
                    "eras": eras,
                    "seasons": yrs,
                }
            )
        constructor_career_payload.sort(
            key=lambda c: (-c["championships"], -c["wins"], -c["podiums"], -c["points"], -c["starts"])
        )

        # Pit Efficiency payload (by season+constructor & overall constructor from 2011-2026)
        def _pit_score(avg_sec: float, min_sec: float) -> float:
            # 100-point efficiency index centered around modern 22-26s pit-lane transit times
            raw = 100.0 - max(0.0, avg_sec - 19.5) * 7.5 - max(0.0, min_sec - 16.5) * 2.5
            return round(max(10.0, min(99.9, raw)), 1)

        by_season_constructor: list[dict[str, Any]] = []
        for (season, cid), secs in sorted(pit_by_season_constructor.items(), key=lambda kv: (-kv[0][0], sum(kv[1]) / len(kv[1]))):
            if not secs:
                continue
            c_info = constructors.get(cid, {})
            c_ref = c_info.get("constructor_ref", "")
            avg_s = sum(secs) / len(secs)
            min_s = min(secs)
            med_s = statistics.median(secs)
            by_season_constructor.append(
                {
                    "season": season,
                    "era": year_to_era(season),
                    "constructorId": cid,
                    "constructorRef": c_ref,
                    "constructorName": c_info.get("name", ""),
                    "teamId": resolve_team_id(c_ref, season),
                    "color": resolve_constructor_color(c_ref, season),
                    "totalStops": pit_total_by_season_constructor[(season, cid)],
                    "cleanStops": len(secs),
                    "avgPitSec": round(avg_s, 3),
                    "medianPitSec": round(med_s, 3),
                    "fastestPitSec": round(min_s, 3),
                    "efficiencyScore": _pit_score(avg_s, min_s),
                }
            )

        overall_pit: list[dict[str, Any]] = []
        for cid, secs in pit_overall_by_constructor.items():
            if len(secs) < 10:
                continue
            c_info = constructors.get(cid, {})
            c_ref = c_info.get("constructor_ref", "")
            avg_s = sum(secs) / len(secs)
            min_s = min(secs)
            med_s = statistics.median(secs)
            overall_pit.append(
                {
                    "constructorId": cid,
                    "constructorRef": c_ref,
                    "constructorName": c_info.get("name", ""),
                    "teamId": resolve_team_id(c_ref, 2026),
                    "color": resolve_constructor_color(c_ref, 2026),
                    "totalStops": pit_total_by_constructor[cid],
                    "cleanStops": len(secs),
                    "avgPitSec": round(avg_s, 3),
                    "medianPitSec": round(med_s, 3),
                    "fastestPitSec": round(min_s, 3),
                    "efficiencyScore": _pit_score(avg_s, min_s),
                }
            )
        overall_pit.sort(key=lambda x: x["avgPitSec"])

        pit_efficiency_payload = {
            "overallByConstructor": overall_pit,
            "bySeasonConstructor": by_season_constructor,
            "fastestStops": fastest_stops,
        }

        # Era breakdown for overview
        era_summaries = []
        for era in ERAS:
            matching_seasons = [s for s in seasons_payload if s["era"] == era["id"]]
            era_summaries.append(
                {
                    "id": era["id"],
                    "label": era["label"],
                    "fromYear": era["fromYear"],
                    "toYear": era["toYear"],
                    "seasonsCount": len(matching_seasons),
                    "racesCount": sum(s["scheduledRaces"] for s in matching_seasons),
                    "completedRaces": sum(s["completedRaces"] for s in matching_seasons),
                }
            )

        latest_completed_round_2026 = max(
            (r["round"] for r in races_by_year.get(2026, []) if r["race_id"] in ds_by_race),
            default=0,
        )

        overview_payload = {
            "dataset": "F1 dataset updated (1950-2026) + TracingInsights/2026",
            "pitDataset": "F1 Pit Stop Efficiency (1950-2024) + Ergast Pit Stops (1994-2026)",
            "totalSeasons": len(seasons_payload),
            "totalRaces": len(races),
            "completedRaces": sum(completed_races_by_year.values()),
            "totalDrivers": len(drivers),
            "totalConstructors": len(constructors),
            "totalPitStops": len(ps_joined),
            "firstSeason": min(races_by_year),
            "latestSeason": max(races_by_year),
            "latestCompletedRound": latest_completed_round_2026,
            "eras": era_summaries,
            "fastestPitStop": fastest_stops[0] if fastest_stops else None,
            "topChampions": driver_career_payload[:10],
            "topConstructors": constructor_career_payload[:10],
        }

        # Enrich 2026 summary & progression with full 22-round TracingInsights/2026 data if available
        s26_path = out_dir / "season2026Real.json"
        if s26_path.exists():
            s26 = json.loads(s26_path.read_text(encoding="utf-8"))
            s26_rounds = s26.get("rounds", [])
            if s26_rounds:
                d_info_by_code = {
                    (d.get("code") or "").upper(): d
                    for d in drivers.values()
                    if d.get("driver_ref")
                }
                # Pin known 2026 driver refs for code collisions (VER, ALB)
                for d in drivers.values():
                    if d.get("driver_ref") in ("max_verstappen", "albon"):
                        d_info_by_code[(d.get("code") or "").upper()] = d

                c_by_team: dict[str, dict[str, Any]] = {}
                for c in constructors.values():
                    tid = resolve_team_id(c["constructor_ref"], 2026)
                    if tid and (
                        c["constructor_ref"] in ("mclaren", "ferrari", "mercedes", "red_bull", "aston_martin", "alpine", "williams", "rb", "haas", "audi", "cadillac")
                    ):
                        c_by_team[tid] = c

                top_drv = s26["driverStandings"][0] if s26.get("driverStandings") else None
                top_con = s26["constructorStandings"][0] if s26.get("constructorStandings") else None

                drv_champ_obj = None
                if top_drv:
                    di = d_info_by_code.get(top_drv["code"], {})
                    did_num = di.get("driver_id", 0)
                    cid_num = driver_season_constructor.get((did_num, 2026))
                    ci = constructors.get(cid_num, {}) if cid_num else {}
                    drv_team_id = resolve_team_id(ci.get("constructor_ref", ""), 2026)
                    drv_champ_obj = {
                        "driverId": did_num,
                        "code": top_drv["code"],
                        "name": f"{di.get('forename', '')} {di.get('surname', top_drv['code'])}".strip(),
                        "points": top_drv["points"],
                        "wins": top_drv["wins"],
                        "constructorName": ci.get("name", ""),
                        "teamId": drv_team_id,
                        "color": TEAM_COLORS.get(drv_team_id or "", "#00d7b6"),
                    }

                con_champ_obj = None
                if top_con:
                    tid = top_con["teamId"]
                    ci = c_by_team.get(tid, {})
                    con_champ_obj = {
                        "constructorId": ci.get("constructor_id", 0),
                        "constructorRef": ci.get("constructor_ref", tid),
                        "name": ci.get("name", tid.upper()),
                        "points": top_con["points"],
                        "wins": top_con["wins"],
                        "teamId": tid,
                        "color": TEAM_COLORS.get(tid, "#00d7b6"),
                    }

                for s_entry in seasons_payload:
                    if s_entry["year"] == 2026:
                        s_entry["scheduledRaces"] = len(s26_rounds)
                        s_entry["completedRaces"] = len(s26_rounds)
                        s_entry["isComplete"] = True
                        s_entry["driverChampion"] = drv_champ_obj
                        s_entry["constructorChampion"] = con_champ_obj
                        s_entry["leaderDriver"] = drv_champ_obj
                        s_entry["leaderConstructor"] = con_champ_obj
                        s_entry["totalWins"] = len(s26_rounds)
                        s_entry["totalPodiums"] = len(s26_rounds) * 3

                # Full 22-round 2026 points progression
                top10_codes = [d["code"] for d in s26.get("driverStandings", [])[:10]]
                prog_drivers = []
                for pos_idx, code in enumerate(top10_codes, start=1):
                    di = d_info_by_code.get(code, {})
                    pts_series = []
                    for r_entry in s26_rounds:
                        found = next(
                            (x for x in r_entry.get("driverStandingsAfterRound", []) if x["code"] == code),
                            None,
                        )
                        pts_series.append(found["points"] if found else (pts_series[-1] if pts_series else 0.0))
                    did_num = di.get("driver_id", 0)
                    cid_num = driver_season_constructor.get((did_num, 2026))
                    c_info = constructors.get(cid_num, {}) if cid_num else {}
                    c_ref = c_info.get("constructor_ref", "")
                    resolved_tid = resolve_team_id(c_ref, 2026)
                    prog_drivers.append(
                        {
                            "driverId": did_num,
                            "code": code,
                            "fullName": f"{di.get('forename', '')} {di.get('surname', code)}".strip(),
                            "constructorName": c_info.get("name", ""),
                            "teamId": resolved_tid,
                            "color": TEAM_COLORS.get(resolved_tid or "", "#00d7b6"),
                            "finalPoints": pts_series[-1] if pts_series else 0.0,
                            "finalPosition": pos_idx,
                            "pointsByRound": pts_series,
                        }
                    )

                top10_teams = [c["teamId"] for c in s26.get("constructorStandings", [])[:10]]
                prog_constructors = []
                for pos_idx, tid in enumerate(top10_teams, start=1):
                    ci = c_by_team.get(tid, {})
                    pts_series = []
                    for r_entry in s26_rounds:
                        found = next(
                            (x for x in r_entry.get("constructorStandingsAfterRound", []) if x["teamId"] == tid),
                            None,
                        )
                        pts_series.append(found["points"] if found else (pts_series[-1] if pts_series else 0.0))
                    prog_constructors.append(
                        {
                            "constructorId": ci.get("constructor_id", 0),
                            "name": ci.get("name", tid.upper()),
                            "teamId": tid,
                            "color": TEAM_COLORS.get(tid, "#00d7b6"),
                            "finalPoints": pts_series[-1] if pts_series else 0.0,
                            "finalPosition": pos_idx,
                            "pointsByRound": pts_series,
                        }
                    )

                season_points_payload["2026"] = {
                    "year": 2026,
                    "rounds": [
                        {
                            "round": r["round"],
                            "raceId": 1168 + r["round"],
                            "raceName": r["name"],
                            "shortName": r["name"].replace(" Grand Prix", " GP"),
                            "date": r["date"],
                        }
                        for r in s26_rounds
                    ],
                    "drivers": prog_drivers,
                    "constructors": prog_constructors,
                }
                overview_payload["latestCompletedRound"] = len(s26_rounds)
                overview_payload["completedRaces"] = sum(s["completedRaces"] for s in seasons_payload)
                for era_sum in overview_payload["eras"]:
                    if era_sum["id"] == "2026-regs":
                        era_sum["completedRaces"] = len(s26_rounds)

        _write_json(out_dir / "overview.json", overview_payload)
        _write_json(out_dir / "seasons.json", seasons_payload)
        _write_json(out_dir / "driverCareer.json", driver_career_payload)
        _write_json(out_dir / "constructorCareer.json", constructor_career_payload)
        _write_json(out_dir / "pitEfficiency.json", pit_efficiency_payload)
        _write_json(out_dir / "seasonPoints.json", season_points_payload)
    finally:
        conn.close()


def run_etl(
    dataset_dir: Path = DEFAULT_DATASET_DIR,
    pit_eff_csv: Path = DEFAULT_PIT_EFF_CSV,
    schema_path: Path = DEFAULT_SCHEMA_PATH,
    db_path: Path = DEFAULT_DB_PATH,
    generated_dir: Path = DEFAULT_GENERATED_DIR,
) -> EtlSummary:
    """Execute the full idempotent ETL and return row counts."""
    counts = _ingest_sqlite(
        db_path=db_path,
        schema_path=schema_path,
        dataset_dir=dataset_dir,
        pit_eff_csv=pit_eff_csv,
    )
    _generate_frontend_artifacts(db_path=db_path, out_dir=generated_dir)
    return EtlSummary(
        db_path=str(db_path),
        generated_dir=str(generated_dir),
        seasons_count=counts["seasons"],
        races_count=counts["races"],
        drivers_count=counts["drivers"],
        constructors_count=counts["constructors"],
        results_count=counts["results"],
        pit_stops_count=counts["pit_stops"],
        pit_efficiency_count=counts["pit_stop_efficiency"],
        lap_times_count=counts["lap_times"],
    )


def main() -> None:
    parser = argparse.ArgumentParser(description="Ingest F1 1950-2026 datasets into SQLite and SSR JSONs.")
    parser.add_argument("--dataset-dir", type=Path, default=DEFAULT_DATASET_DIR)
    parser.add_argument("--pit-csv", type=Path, default=DEFAULT_PIT_EFF_CSV)
    parser.add_argument("--schema", type=Path, default=DEFAULT_SCHEMA_PATH)
    parser.add_argument("--db", type=Path, default=DEFAULT_DB_PATH)
    parser.add_argument("--out-dir", type=Path, default=DEFAULT_GENERATED_DIR)
    args = parser.parse_args()

    summary = run_etl(
        dataset_dir=args.dataset_dir,
        pit_eff_csv=args.pit_csv,
        schema_path=args.schema,
        db_path=args.db,
        generated_dir=args.out_dir,
    )
    print(json.dumps(summary.to_dict(), indent=2))


if __name__ == "__main__":
    main()
