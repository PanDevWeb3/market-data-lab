"""Offline cases for the two-provider monitor."""
from io import BytesIO
import json
import unittest
from urllib.error import HTTPError
from unittest.mock import Mock
from watch import compare, normalize, read_source, summary, MAX_BYTES

NOW = 1800000000


def sample(height=100, age=60):
    return [dict(height=h, id=f"{h:064x}", tx_count=h+1,
                 timestamp=NOW-age-600*(height-h)) for h in range(height, height-10, -1)]


def response(rows):
    return read_source("https://example.org/", Mock(return_value=BytesIO(json.dumps(rows).encode())))


def check(a, b):
    return compare({"Blockstream": response(a), "mempool.space": response(b)}, NOW)


class MonitorTests(unittest.TestCase):
    def test_aligned(self):
        result = check(sample(), sample())
        self.assertEqual(result["status"], "aligned")
        self.assertEqual(len(result["common_heights"]), 10)
        self.assertIn("Shared heights checked: 10", summary(result))

    def test_source_lag(self):
        result = check(sample(), sample(99, 660))
        self.assertEqual(result["flags"], ["different tips"])
        self.assertEqual(len(result["common_heights"]), 9)

    def test_no_overlap(self):
        self.assertIn("no overlap", check(sample(), sample(88))["flags"])

    def test_conflict(self):
        for key, value in (("tx_count", 1234), ("id", "a"*64), ("timestamp", NOW)):
            changed = sample()
            changed[1][key] = value
            self.assertEqual(check(sample(), changed)["differences"], [99])

    def test_one_provider(self):
        self.assertEqual(check([], sample())["flags"], ["single source"])

    def test_no_provider(self):
        result = check(None, [])
        self.assertEqual(result["status"], "unavailable")
        self.assertIn("no data", summary(result))

    def test_old_tip(self):
        rows = sample(age=3601)
        self.assertEqual(check(rows, rows)["flags"], ["old block timestamp"])

    def test_future_tip(self):
        rows = sample(age=-601)
        self.assertIn("future block timestamp", check(rows, rows)["flags"])

    def test_invalid_record(self):
        for field, value in [("id", "bad"), ("tx_count", True), ("height", 0), ("timestamp", "0")]:
            rows = sample()
            rows[0][field] = value
            with self.assertRaises(ValueError):
                normalize(rows)

    def test_duplicate_id(self):
        rows = sample()
        rows[3]["id"] = rows[2]["id"]
        self.assertIn("error", response(rows))

    def test_gap(self):
        self.assertIn("error", response(sample()[:4] + sample(95)))

    def test_short(self):
        self.assertIn("error", response(sample()[:9]))

    def test_oversize(self):
        self.assertIn("error", response("a"*MAX_BYTES))

    def test_timeout_and_rate_limit(self):
        for error in [TimeoutError(), HTTPError("x", 429, "Slow down", {}, None)]:
            result = read_source("https://example.org/", Mock(side_effect=error))
            self.assertIn("error", result)

    def test_bad_json(self):
        result = read_source("https://example.org/", Mock(return_value=BytesIO(b"<html>")))
        self.assertEqual(result["error"], "invalid response")


if __name__ == "__main__":
    unittest.main()
