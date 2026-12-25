"""Automated tests for 2026 TracingInsights ETL, 1950-2025 ML Predictor, and REST API."""

from __future__ import annotations

import json
import sqlite3
import threading
import unittest
from contextlib import closing
from pathlib import Path
from typing import Any
from urllib.error import HTTPError
from urllib.request import urlopen

from backend.api.server import AnalyticsService, create_stdlib_server
from backend.etl.ingest import DEFAULT_DB_PATH, DEFAULT_GENERATED_DIR, run_etl
from backend.etl.ingest_tracinginsights_2026 import run_2026_ingest

try:
    from backend.ml.predictor import generate_2026_predictions
except ModuleNotFoundError:
    generate_2026_predictions = None  # type: ignore[assignment]


class AnalyticsBackendTestCase(unittest.TestCase):
    """End-to-end verification of ETL, 1950-2025 prediction engine, and 2026 API."""

    @classmethod
    def setUpClass(cls) -> None:
        if generate_2026_predictions is None:
            raise unittest.SkipTest("Optional backend.ml predictor module not included in open-source distribution")
        if not DEFAULT_DB_PATH.exists():
            raise unittest.SkipTest(f"Optional historical SQLite dataset absent: {DEFAULT_DB_PATH}")
        if not (DEFAULT_GENERATED_DIR / "season2026.json").exists():
            raise unittest.SkipTest(f"Optional generated dataset absent: {DEFAULT_GENERATED_DIR / 'season2026.json'}")
        if not (DEFAULT_GENERATED_DIR / "predictions2026.json").exists():
            raise unittest.SkipTest(f"Optional predictions dataset absent: {DEFAULT_GENERATED_DIR / 'predictions2026.json'}")

        cls.service = AnalyticsService(
            db_path=DEFAULT_DB_PATH,
            generated_dir=DEFAULT_GENERATED_DIR,
        )
        cls.server = create_stdlib_server(host="127.0.0.1", port=0, service=cls.service)
        cls.port = cls.server.server_address[1]
        cls.base_url = f"http://127.0.0.1:{cls.port}"
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls) -> None:
        cls.server.shutdown()
        cls.server.server_close()
        cls.thread.join(timeout=2)

    def _get_json(self, path: str) -> tuple[int, dict[str, Any]]:
        try:
            with urlopen(f"{self.base_url}{path}", timeout=5) as resp:
                return resp.status, json.loads(resp.read().decode("utf-8"))
        except HTTPError as err:
            return err.code, json.loads(err.read().decode("utf-8"))

    def test_sqlite_schema_and_training_corpus(self) -> None:
        with closing(sqlite3.connect(str(DEFAULT_DB_PATH))) as conn:
            expected_counts = {
                "seasons": 77,
                "races": 1171,
                "circuits": 78,
                "drivers": 865,
                "constructors": 214,
                "results": 27414,
                "pit_stops": 22424,
                "pit_stop_efficiency": 26759,
                "lap_times": 875093,
            }
            for table, expected in expected_counts.items():
                actual = conn.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0]
                self.assertEqual(actual, expected, f"Row count mismatch for '{table}'")

            # Ensure 1950-2025 training window is intact
            train_races = conn.execute(
                "SELECT COUNT(DISTINCT ra.race_id) FROM races ra JOIN results res ON res.race_id = ra.race_id WHERE ra.year BETWEEN 1950 AND 2025"
            ).fetchone()[0]
            self.assertEqual(train_races, 1149)

    def test_generated_json_artifacts_exist(self) -> None:
        for fname in [
            "season2026.json",
            "predictions2026.json",
            "sampleTelemetry2026.json",
            "sampleTimeline2026.json",
            "overview.json",
            "pitEfficiency.json",
        ]:
            fpath = Path(DEFAULT_GENERATED_DIR) / fname
            self.assertTrue(fpath.exists(), f"Missing generated artifact: {fname}")
            self.assertGreater(fpath.stat().st_size, 100)

    def test_health_endpoint(self) -> None:
        status, body = self._get_json("/api/v1/health")
        self.assertEqual(status, 200)
        self.assertEqual(body["status"], "ok")
        self.assertEqual(body["activeSeason"], 2026)
        self.assertEqual(body["rounds2026"], 23)
        self.assertEqual(body["historicalTrainingYears"], "1950-2025")
        self.assertEqual(body["historicalTrainingRaces"], 1149)

    def test_2026_overview_endpoint(self) -> None:
        status, body = self._get_json("/api/v1/2026/overview")
        self.assertEqual(status, 200)
        self.assertEqual(body["year"], 2026)
        self.assertEqual(body["roundsCount"], 23)
        self.assertIsNotNone(body["nextRaceTarget"])
        self.assertEqual(body["nextRaceTarget"]["circuitId"], "bahrain")
        self.assertEqual(len(body["bentoHighlights"]), 9)
        self.assertEqual(body["driverStandings"][0]["code"], "ANT")
        self.assertEqual(body["constructorStandings"][0]["teamId"], "mer")
        self.assertEqual(body["predictionModel"]["trainingYears"], "1950–2025")

    def test_2026_round_and_session_endpoints(self) -> None:
        st16, b16 = self._get_json("/api/v1/2026/rounds/16?session=race")
        self.assertEqual(st16, 200)
        self.assertEqual(b16["name"], "Bahrain Grand Prix")
        self.assertGreaterEqual(len(b16["classification"]), 20)

        st23, b23 = self._get_json("/api/v1/2026/rounds/23?session=race")
        self.assertEqual(st23, 200)
        self.assertEqual(b23["name"], "Abu Dhabi Grand Prix")
        self.assertGreaterEqual(len(b23["classification"]), 20)
        self.assertIsNotNone(b23["weather"])
        self.assertIsNotNone(b23["trackOutline"])

        st2, b2 = self._get_json("/api/v1/2026/rounds/2?session=sprint")
        self.assertEqual(st2, 200)
        self.assertTrue(b2["hasSprint"])
        self.assertGreaterEqual(len(b2["classification"]), 18)

    def test_2026_round_timeline_pitstops_and_radio(self) -> None:
        status, body = self._get_json("/api/v1/2026/rounds/23/timeline")
        self.assertEqual(status, 200)
        self.assertEqual(body["round"], 23)
        self.assertEqual(body["totalLaps"], 58)
        self.assertIn("15", body["laps"])
        self.assertGreaterEqual(len(body["laps"]["15"]), 20)
        self.assertIn("positionsGained", body["laps"]["15"][0])
        self.assertGreater(len(body["pitStops"]), 20)
        self.assertIn("durationSec", body["pitStops"][0])
        self.assertGreater(len(body["teamRadio"]), 10)
        self.assertIn("audioUrl", body["teamRadio"][0])

    def test_2026_standings_driver_and_teams_endpoints(self) -> None:
        st_s, b_s = self._get_json("/api/v1/2026/standings?round=8")
        self.assertEqual(st_s, 200)
        self.assertEqual(b_s["driverStandings"][0]["code"], "ANT")

        st_d, b_d = self._get_json("/api/v1/2026/drivers/ANT")
        self.assertEqual(st_d, 200)
        self.assertEqual(b_d["driver"]["code"], "ANT")
        self.assertEqual(b_d["driver"]["wins"], 10)
        self.assertGreater(b_d["driver"]["sps"], 85.0)
        self.assertEqual(len(b_d["driver"]["gridToFinish"]), 23)
        self.assertIsNotNone(b_d["prediction"])

        st_t, b_t = self._get_json("/api/v1/2026/teams")
        self.assertEqual(st_t, 200)
        self.assertEqual(len(b_t["teams"]), 11)

    def test_2026_telemetry_and_compare_endpoints(self) -> None:
        status, body = self._get_json("/api/v1/2026/telemetry/23/race/ANT")
        self.assertEqual(status, 200)
        self.assertTrue(body["available"])
        self.assertGreater(len(body["laps"]), 30)
        self.assertGreater(len(body["samples"]), 50)
        self.assertIn("speed", body["samples"][0])
        self.assertIn("throttle", body["samples"][0])
        self.assertIn("brake", body["samples"][0])

        st_cmp, b_cmp = self._get_json("/api/v1/2026/telemetry/23/compare?driverA=ANT&driverB=VER&lap=30")
        self.assertEqual(st_cmp, 200)
        self.assertTrue(b_cmp["available"])
        self.assertEqual(b_cmp["lapA"], 30)
        self.assertEqual(b_cmp["lapB"], 30)
        self.assertIsNotNone(b_cmp["summary"]["estimatedDistanceGapM"])
        self.assertIsNotNone(b_cmp["summary"]["raceGapSec"])
        self.assertEqual(len(b_cmp["points"]), 100)
        self.assertIn("distanceGapM", b_cmp["points"][0])

    def test_predictions_1950_2025_model_endpoint(self) -> None:
        st_all, b_all = self._get_json("/api/v1/predictions")
        self.assertEqual(st_all, 200)
        self.assertEqual(b_all["trainingYears"], "1950–2025")
        self.assertEqual(b_all["trainingRacesCount"], 1149)
        self.assertEqual(len(b_all["rounds"]), 23)
        self.assertGreaterEqual(len(b_all["driverSeasonPredictions"]), 22)

        st_monaco, b_monaco = self._get_json("/api/v1/predictions/6")
        st_monza, b_monza = self._get_json("/api/v1/predictions/13")
        self.assertEqual(st_monaco, 200)
        self.assertEqual(st_monza, 200)
        self.assertGreater(
            b_monaco["roundPrediction"]["safetyCarProbability"],
            b_monza["roundPrediction"]["safetyCarProbability"],
        )
        self.assertGreater(len(b_monaco["roundPrediction"]["winPredictions"]), 0)
        self.assertIn("optimalWindowStartLap", b_monaco["roundPrediction"]["pitWindow"])

    def test_2026_replay_endpoints(self) -> None:
        st_rp, b_rp = self._get_json("/api/v1/2026/rounds/23/replay")
        self.assertEqual(st_rp, 200)
        self.assertEqual(b_rp["round"], 23)
        self.assertGreater(b_rp["raceDurationMs"], 1_000_000)
        self.assertGreaterEqual(len(b_rp["drivers"]), 20)
        self.assertGreaterEqual(len(b_rp["raceControl"]), 100)
        self.assertGreater(len(b_rp["weather"]), 10)
        self.assertGreater(len(b_rp["pitStops"]), 0)
        self.assertGreater(len(b_rp["teamRadio"]), 0)
        # Never leak raw MP3 file path key in teamRadio payload
        self.assertNotIn("file", b_rp["teamRadio"][0])

        st_tel, b_tel = self._get_json("/api/v1/2026/rounds/23/replay-telemetry?drivers=ANT,VER")
        self.assertEqual(st_tel, 200)
        self.assertIn("ANT", b_tel["drivers"])
        self.assertIn("VER", b_tel["drivers"])
        self.assertTrue(b_tel["drivers"]["ANT"]["available"])
        self.assertGreater(b_tel["drivers"]["ANT"]["sampleRateHz"], 5.0)
        self.assertGreater(b_tel["drivers"]["ANT"]["sampleCount"], 10_000)

    def test_error_responses(self) -> None:
        st_rnd, b_rnd = self._get_json("/api/v1/2026/rounds/99")
        self.assertEqual(st_rnd, 404)
        self.assertEqual(b_rnd["error"]["code"], "round_not_found")

        st_drv, b_drv = self._get_json("/api/v1/2026/drivers/UNKNOWN")
        self.assertEqual(st_drv, 404)
        self.assertEqual(b_drv["error"]["code"], "driver_not_found")

        st_404, _ = self._get_json("/api/v1/nonexistent")
        self.assertEqual(st_404, 404)


if __name__ == "__main__":
    unittest.main()
