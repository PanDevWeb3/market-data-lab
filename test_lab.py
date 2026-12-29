"""Run from the repository root with python -m unittest -v."""
import json
import sqlite3
import tempfile
import unittest
from contextlib import closing
from pathlib import Path

from demo import START, ROOT, fixtures
from feedcheck import audit, read_feed, utc
from incidents import record, replay, setup


def sample(value="123.45", time="2026-12-01T00:00:00Z", symbol="BTC-USD"):
    return dict(symbol=symbol, price=value, time=time)


def check(*rows):
    return audit(rows, "BTC-USD", START, slots=1)


class QualityTests(unittest.TestCase):
    def test_offset(self):
        self.assertEqual(check(sample(time="2026-12-01T09:00:00+09:00"))["issues"], [])

    def test_naive_time_rejected(self):
        with self.assertRaises(ValueError):
            utc("2026-12-01T00:00:00")

    def test_bad_timestamp(self):
        self.assertEqual(check(sample(time="oops"))["issues"][0]["kind"], "bad_time")

    def test_empty_window(self):
        self.assertEqual(check()["issues"], [{"kind": "missing", "slot": 0}])

    def test_other_market_ignored(self):
        self.assertEqual(check(sample(symbol="ETH-USD"))["rows"], 0)

    def test_duplicates_by_value(self):
        item = check(sample(), sample("123.450"))
        self.assertEqual(item["accepted"], 1)
        self.assertEqual(item["issues"][0]["kind"], "duplicate")

    def test_conflicting_prices_quarantined(self):
        rows = [sample(), sample("123.46")]
        for pair in (rows, rows[::-1]):
            self.assertEqual(check(*pair)["values"], [None])
            self.assertEqual(check(*pair)["issues"][0]["kind"], "conflict")

    def test_invalid_values(self):
        for value in ["NaN", "-1", "0", "Infinity", "", "missing"]:
            with self.subTest(value=value):
                self.assertEqual(check(sample(value))["issues"][0]["kind"], "invalid")

    def test_half_open_interval(self):
        item = check(sample(time="2026-12-01T00:05:00Z"))
        self.assertEqual(item["issues"][0]["kind"], "outside")

    def test_off_grid(self):
        self.assertEqual(check(sample(time="2026-12-01T00:00:01Z"))["issues"][0]["kind"], "off_grid")

    def test_bad_schedule(self):
        with self.assertRaises(ValueError):
            audit([], "BTC-USD", START, minutes=0)

    def test_fixture_parity(self):
        clean, raw = fixtures()
        self.assertEqual(raw, list(read_feed(ROOT / "incoming.csv")))
        for symbol, n, valid in [("BTC-USD", 7, 43), ("ETH-USD", 5, 44)]:
            result = audit(raw, symbol, START)
            self.assertEqual(len(result["issues"]), n)
            self.assertEqual(result["accepted"], valid)
            self.assertEqual(audit(clean, symbol, START)["accepted"], 48)


class IncidentTests(unittest.TestCase):
    def setUp(self):
        d = tempfile.TemporaryDirectory()
        self.addCleanup(d.cleanup)
        self.path = Path(d.name) / "state.db"
        self.db = sqlite3.connect(self.path)
        self.addCleanup(self.db.close)
        setup(self.db)
        self.checks = json.loads((ROOT / "checks.json").read_text(encoding="utf-8"))

    def test_isolated_state(self):
        results = list(replay(self.db, self.checks))
        for symbol in ["BTC-USD", "ETH-USD"]:
            self.assertEqual([e["state"] for e in results if e["symbol"] == symbol],
                             ["HEALTHY", "WATCH", "OPEN", "MUTED", "RESOLVED", "HEALTHY"])

    def test_transient_failure(self):
        list(replay(self.db, self.checks[2:4] + self.checks[8:10]))
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM outbox").fetchone()[0], 0)

    def test_restart_and_redelivery(self):
        list(replay(self.db, self.checks))
        with closing(sqlite3.connect(self.path)) as db:
            self.assertTrue(all(e["state"] == "REPLAY" for e in replay(db, self.checks)))
            self.assertEqual(db.execute("SELECT COUNT(*) FROM outbox").fetchone()[0], 4)

    def test_stale_input(self):
        record(self.db, "2026-12-01T05:01:00Z", check())
        record(self.db, "2026-12-01T05:01:00.123Z", check())
        with self.assertRaises(ValueError):
            record(self.db, "2026-12-01T05:01:00.001Z", check())

    def test_conflicting_replay(self):
        record(self.db, "2026-12-01T05:00:00Z", check())
        with self.assertRaises(ValueError):
            record(self.db, "2026-12-01T05:00:00Z", check(sample()))

    def test_atomic_rollback(self):
        list(replay(self.db, self.checks[:4]))
        self.db.execute("CREATE TRIGGER fail BEFORE INSERT ON outbox "
                        "BEGIN SELECT RAISE(ABORT, 'outbox unavailable'); END")
        with self.assertRaises(sqlite3.IntegrityError):
            list(replay(self.db, self.checks[4:5]))
        self.db.execute("DROP TRIGGER fail")
        self.assertEqual(next(replay(self.db, self.checks[4:5]))["state"], "OPEN")


if __name__ == "__main__":
    unittest.main()
