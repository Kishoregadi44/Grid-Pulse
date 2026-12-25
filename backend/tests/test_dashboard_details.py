import json
import unittest
from datetime import datetime

from backend.etl.export_dashboard_details import category
from backend.etl.ingest_tracinginsights_2026 import (
    DEFAULT_GENERATED_DIR, _parse_rcm, _parse_qualifying_order,
    _parse_race_classification, build_round_timeline,
)


class DashboardDetailsTests(unittest.TestCase):
    @staticmethod
    def deleted_race_lap_fixture():
        return {
            'drv': ['AAA', 'AAA', 'BBB', 'BBB'],
            'lap': [1, 2, 1, 2],
            'time': [80.0, 70.0, 81.0, 79.0],
            'del': [False, True, False, False],
            'pos': [1, 1, 2, 2],
            'sesT': [80.0, 150.0, 81.0, 160.0],
            's1': [20.0] * 4, 's2': [30.0] * 4, 's3': [30.0] * 4,
            'compound': ['MEDIUM'] * 4, 'life': [1, 2, 1, 2],
            'pin': [None] * 4, 'pout': [None] * 4,
            'team': ['Mercedes'] * 4,
        }

    def test_deleted_race_lap_cannot_be_fastest(self):
        rows, fastest, _ = _parse_race_classification(
            None, self.deleted_race_lap_fixture(), {'total_laps': 2},
        )
        self.assertEqual(fastest['code'], 'BBB')
        self.assertEqual(fastest['seconds'], 79.0)
        self.assertEqual(rows[0]['bestLap'], '1:20.000')

    def test_replay_running_best_ignores_deleted_lap(self):
        timeline = build_round_timeline(
            {'round': 1, 'name': 'Test race', 'circuitId': 'test'},
            None, self.deleted_race_lap_fixture(), {'total_laps': 2}, None,
        )
        self.assertEqual(timeline['laps']['2'][0]['bestLap'], '1:20.000')

    def test_qualifying_phase_takes_priority_over_faster_earlier_phase(self):
        rows = _parse_qualifying_order({
            'drv': ['AAA', 'BBB', 'CCC', 'AAA'],
            'time': [80.0, 79.0, 78.0, 81.0],
            'qs': ['Q1', 'Q2', 'Q1', 'Q3'],
        })
        self.assertEqual([row['code'] for row in rows], ['AAA', 'BBB', 'CCC'])
        self.assertEqual([row['qSegment'] for row in rows], [3, 2, 1])

    def test_deleted_qualifying_lap_cannot_take_pole(self):
        rows = _parse_qualifying_order({
            'drv': ['AAA', 'AAA', 'BBB'],
            'time': [70.0, 82.0, 81.0],
            'qs': ['Q3', 'Q3', 'Q3'],
            'del': [True, False, False],
        })
        self.assertEqual(rows[0]['code'], 'BBB')
        self.assertEqual(rows[1]['bestSec'], 82.0)

    def test_qualifying_pit_laps_do_not_create_a_timed_result(self):
        rows = _parse_qualifying_order({
            'drv': ['AAA', 'AAA', 'BBB', 'BBB'],
            'time': [102.025, None, 78.0, 81.0],
            'qs': ['Q1'] * 4,
            'pin': [None, 1677.674, 200.0, None],
            'pout': [1273.117, None, None, None],
        })
        by_code = {row['code']: row for row in rows}
        self.assertIsNone(by_code['AAA']['bestSec'])
        self.assertEqual(by_code['BBB']['bestSec'], 81.0)
        self.assertEqual(rows[0]['code'], 'BBB')

    def test_message_categories(self):
        cases = [
            ('FIA STEWARDS: 5 SECOND TIME PENALTY - TRACK LIMITS', 'NONE', 'Stewards'),
            ('CAR 1 LAP DELETED - TRACK LIMITS', 'NONE', 'Track Limits'),
            ('DOUBLE YELLOW IN TRACK SECTOR 3', 'DOUBLE YELLOW', 'Flags'),
            ('TRACK CLEAR', 'CLEAR', 'Track Status'),
            ('VSC DEPLOYED', 'NONE', 'Track Status'),
            ('PIT EXIT CLOSED', 'NONE', 'Pit Lane'),
            ('FIA STEWARDS: INCIDENT UNDER INVESTIGATION - SAFETY CAR LINE', 'NONE', 'Stewards'),
        ]
        for message, flag, expected in cases:
            with self.subTest(message=message):
                self.assertEqual(category(message, flag, ''), expected)

    def test_race_control_is_not_truncated(self):
        self.assertEqual(len(_parse_rcm({'msg': ['message'] * 40})), 40)

    def test_every_round_has_ordered_sessions_and_replay(self):
        details_path = DEFAULT_GENERATED_DIR / 'dashboardDetails2026.json'
        if not details_path.exists():
            self.skipTest(f'Optional generated dataset absent: {details_path}')
        data = json.loads(details_path.read_text(encoding='utf-8'))
        self.assertEqual(len(data['rounds']), 23)
        for key, details in data['rounds'].items():
            with self.subTest(round=key):
                starts = [datetime.fromisoformat(s['startUtc']) for s in details['sessions']]
                self.assertEqual(starts, sorted(starts))
                self.assertTrue(all(d.tzinfo for d in starts))
                self.assertGreater(len(details['raceControl']), 15)
                timeline_path = DEFAULT_GENERATED_DIR.parents[3] / f'public/data/timelines-2026/{key}.json'
                if not timeline_path.exists():
                    self.skipTest(f'Optional timeline dataset absent: {timeline_path}')
                timeline = json.loads(timeline_path.read_text(encoding='utf-8'))
                self.assertEqual(timeline['round'], int(key))
                self.assertGreater(len(timeline['laps']), 1)
                self.assertIn('1', timeline['laps'])
                for lap, rows in timeline['laps'].items():
                    self.assertTrue(all(row['lapsCompleted'] <= int(lap) for row in rows))

    def test_lapped_finishers_are_not_retirements(self):
        timeline_path = DEFAULT_GENERATED_DIR.parents[3] / 'public/data/timelines-2026/1.json'
        if not timeline_path.exists():
            self.skipTest(f'Optional timeline dataset absent: {timeline_path}')
        timeline = json.loads(timeline_path.read_text(encoding='utf-8'))
        finish = {row['code']: row for row in timeline['laps']['58']}
        self.assertEqual(finish['BEA']['gap'], '+1 LAP')
        self.assertEqual(finish['BEA']['state'], 'running')
        self.assertEqual(finish['COL']['gap'], '+2 LAPS')
        self.assertEqual(finish['HAD']['state'], 'out')


if __name__ == '__main__':
    unittest.main()
