import json
import tempfile
import unittest
from datetime import datetime, timezone
from pathlib import Path
from unittest.mock import patch
from urllib.parse import parse_qs, urlsplit

from pipeline.bird_observations import (
    PLACE_IDS, collect_bird_observations, count_observations, main, observation_window,
)
from pipeline.coverage import STATE_CODES
from pipeline.sources import SourceError

NOW = datetime(2026, 12, 22, 12, tzinfo=timezone.utc)


class BirdObservationTests(unittest.TestCase):
    def test_map_includes_50_states_and_dc_and_verified_place_ids(self):
        self.assertEqual(PLACE_IDS.keys(), STATE_CODES)
        self.assertEqual(len(set(PLACE_IDS.values())), 51)
        self.assertEqual(PLACE_IDS["NY"], 48)
        self.assertEqual(PLACE_IDS["AK"], 6)
        self.assertEqual(PLACE_IDS["HI"], 11)
        self.assertEqual(PLACE_IDS["DC"], 5)

    def test_complete_dates_observation_local_window(self):
        self.assertEqual(observation_window(NOW), ("2026-12-15", "2026-12-21"))
        self.assertEqual(observation_window(NOW.replace(hour=0)), ("2026-12-14", "2026-12-20"))
        with self.assertRaises(ValueError):
            observation_window(NOW.replace(tzinfo=None))

    def test_request_only_research_grade_cc0_aves_count_no_records(self):
        queries = []
        def requester(url):
            self.assertEqual(urlsplit(url).netloc, "api.inaturalist.org")
            query = parse_qs(urlsplit(url).query)
            queries.append(query)
            return {"total_results": 0, "results": []}
        delays = []
        result = collect_bird_observations(NOW, requester=requester, sleep=delays.append, monotonic=lambda: 0)
        self.assertEqual(len(queries), 51)
        self.assertEqual(len(delays), 50)
        self.assertTrue(all(delay >= 1 for delay in delays))
        for query in queries:
            self.assertEqual({k: v for k, v in query.items() if k != "place_id"}, {
                "taxon_id": ["3"], "quality_grade": ["research"], "license": ["cc0"],
                "d1": ["2026-12-15"], "d2": ["2026-12-21"], "per_page": ["0"],
            })
        self.assertEqual(set(result["states"]), {f"US-{code}" for code in STATE_CODES})
        self.assertEqual(result["states"]["US-NY"], {"count": 0, "status": "available"})
        self.assertEqual(result["source"]["status"], "available")
        self.assertEqual(result["generated_at"], "2026-12-22T12:00:00Z")
        self.assertEqual(result["stale_after"], "2026-12-23T12:00:00Z")

    def test_malformed_counts_and_individual_results_are_unavailable(self):
        for invalid in (None, False, -1, 1.5, "5"):
            with self.assertRaises(SourceError):
                count_observations(48, "2026-12-15", "2026-12-21", lambda url: {"total_results": invalid, "results": []})
        for invalid in ({}, [], {"total_results": 2}, {"total_results": 2, "results": [{"user": "private"}]}):
            with self.assertRaises(SourceError):
                count_observations(48, "2026-12-15", "2026-12-21", lambda url: invalid)

    def test_missing_is_not_zero_and_rate_limit_stops_further_requests(self):
        calls = 0
        def requester(url):
            nonlocal calls
            calls += 1
            if calls == 1:
                return {"total_results": 0, "results": []}
            raise SourceError("rate limit", 429)
        result = collect_bird_observations(NOW, requester=requester, sleep=lambda seconds: None)
        self.assertEqual(calls, 2)
        self.assertEqual(result["states"]["US-AK"], {"count": 0, "status": "available"})
        self.assertEqual(result["states"]["US-AL"], {"count": None, "status": "unavailable"})
        self.assertEqual(result["states"]["US-NY"], {"count": None, "status": "unavailable"})
        self.assertEqual(result["source"]["status"], "partial")

    def test_failed_refresh_retains_previous_snapshot_and_timestamp(self):
        def requester(url):
            raise SourceError("unavailable")
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "birds.json"
            path.write_text('{"generated_at":"old","states":{}}')
            previous = path.read_bytes()
            self.assertEqual(main(["--output", str(path)], now=NOW, requester=requester, sleep=lambda seconds: None), 1)
            self.assertEqual(path.read_bytes(), previous)
            with patch("pipeline.snapshot.os.replace", side_effect=OSError("disk write failed")):
                self.assertEqual(main(["--output", str(path)], now=NOW, requester=lambda url: {"total_results": 0, "results": []}, sleep=lambda seconds: None), 1)
            self.assertEqual(path.read_bytes(), previous)
            self.assertEqual([p.name for p in path.parent.iterdir()], ["birds.json"])

    def test_partial_refresh_publishes_new_counts_with_nulls_not_stale_mixed_records(self):
        def requester(url):
            place_id = int(parse_qs(urlsplit(url).query)["place_id"][0])
            if place_id == 48:
                raise SourceError("temporarily unavailable")
            return {"total_results": 7, "results": []}
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "birds.json"
            path.write_text('{"generated_at":"old","states":{"US-NY":{"count":99,"status":"available"}}}')
            self.assertEqual(main(["--output", str(path)], now=NOW, requester=requester, sleep=lambda seconds: None), 2)
            result = json.loads(path.read_text())
            self.assertEqual(result["states"]["US-NY"], {"count": None, "status": "unavailable"})
            self.assertEqual(result["states"]["US-CA"], {"count": 7, "status": "available"})
            self.assertEqual(result["generated_at"], "2026-12-22T12:00:00Z")
