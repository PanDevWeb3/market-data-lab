import unittest
from block_audit import audit, scenarios, snapshot, verify, MIRROR


class BlockAuditTests(unittest.TestCase):
    def setUp(self):
        self.rows = snapshot()

    def test_published_snapshot(self):
        result = audit(self.rows)
        self.assertEqual((result["accepted"], result["transactions"]), (60, 226616))
        self.assertTrue(result["ready"])

    def test_single_is_retained(self):
        self.assertEqual(audit(self.rows)["single"], [839972])

    def test_order_independent(self):
        self.assertEqual(audit(reversed(self.rows)), audit(self.rows))

    def test_equal_row_counts_can_hide_a_gap(self):
        data = scenarios()
        self.assertEqual(data["broken"]["rows"], data["clean"]["rows"])
        self.assertEqual(data["broken"]["missing"], [840000])
        self.assertEqual(data["broken"]["repeats"], [839999])
        self.assertEqual(data["clean"]["transactions"] - data["rawTotal"], 722)
        self.assertEqual(data["broken"]["transactions"], 223566)
        self.assertFalse(data["broken"]["ready"])

    def test_same_height_different_payload_is_quarantined(self):
        bad = audit(self.rows + [dict(self.rows[0], weight=99)])
        self.assertEqual(bad["conflicts"], [839970])
        self.assertEqual(bad["accepted"], 59)

    def test_invalid_count(self):
        for count in [0, -1, True, None, "4.2", "1e2"]:
            with self.assertRaises(ValueError):
                audit([dict(self.rows[0], tx_count=count)])

    def test_window_bounds(self):
        for height in [839969, 840030]:
            with self.assertRaises(ValueError):
                audit([dict(self.rows[0], height=height)])

    def test_empty_export_blocked(self):
        result = audit([])
        self.assertIsNone(result["median"])
        self.assertFalse(result["ready"])

    def fake(self, url):
        top = int(url.rsplit("/", 1)[-1])
        return [r for r in self.rows if top - 10 < r["height"] <= top][::-1]

    def test_verify_two_sources(self):
        self.assertEqual(verify(self.rows, self.fake), self.rows[2])

    def test_different_mirror_fails(self):
        with self.assertRaises(ValueError):
            verify(self.rows, lambda url: [] if url == MIRROR else self.fake(url))


if __name__ == "__main__":
    unittest.main()
