"""Generate local fixtures, replay checks, and refresh the embedded dashboard data."""
import csv
import json
import random
import sqlite3
from contextlib import closing
from datetime import timedelta
from pathlib import Path

from feedcheck import audit, stamp, utc
from incidents import replay, setup
from reconcile import scenarios
from delivery import SCENARIOS, simulate

ROOT = Path(__file__).resolve().parent
START = utc("2026-12-01T00:00:00Z")
SYMBOLS = ("BTC-USD", "ETH-USD")


def fixtures():
    clean, raw = [], []
    for seed, symbol in enumerate(SYMBOLS, 41):
        rng = random.Random(seed)
        price = 9631200 if symbol == "BTC-USD" else 328500
        gaps = {9, 10, 32} if seed == 41 else {7, 25}
        for i in range(48):
            price += rng.randint(-95, 115) * (100 if seed == 41 else 6)
            row = dict(symbol=symbol, time=stamp(START + timedelta(minutes=5*i)),
                       price=f"{price/100:.2f}")
            clean.append(row)
            if i in gaps:
                continue
            if i == (22 if seed == 41 else 18):
                raw.append(dict(row, price="NaN"))
                continue
            raw.append(row)
            if i in ({14, 38} if seed == 41 else {12}):
                raw.append(row.copy())
            if i == (27 if seed == 41 else 39):
                raw.append(dict(row, price=f"{(price+7100)/100:.2f}"))
    return clean, raw


def build():
    clean, raw = fixtures()
    for name, rows in [("reference.csv", clean), ("incoming.csv", raw)]:
        with (ROOT / name).open("w", encoding="utf-8", newline="") as f:
            out = csv.DictWriter(f, fieldnames=["symbol", "time", "price"], lineterminator="\n")
            out.writeheader()
            out.writerows(rows)

    data, checks = {}, []
    for symbol in SYMBOLS:
        broken = audit(raw, symbol, START)
        good = audit(clean, symbol, START)
        data[symbol] = {"incoming": broken, "reference": good}
        for minute, item in enumerate([good, broken, broken, broken, good, good]):
            checks.append({"observed": stamp(START + timedelta(hours=4, minutes=minute)),
                           "report": item})
    checks.sort(key=lambda x: x["observed"])
    (ROOT / "checks.json").write_text(json.dumps(checks, indent=2) + "\n", encoding="utf-8")
    with closing(sqlite3.connect(":memory:")) as db:
        setup(db)
        events = list(replay(db, checks))
        for symbol, bundle in data.items():
            bundle["events"] = [e for e in events if e["symbol"] == symbol]
    data["wallets"] = scenarios()
    data["delivery"] = {kind: simulate(kind) for kind in SCENARIOS}
    target = ROOT / "index.html"
    before, rest = target.read_text(encoding="utf-8").split("/* BEGIN DATA */", 1)
    after = rest.split("/* END DATA */", 1)[1]
    payload = json.dumps(data, separators=(",", ":")).replace("<", r"\u003c")
    target.write_text(before + "/* BEGIN DATA */" + payload + "/* END DATA */" + after,
                      encoding="utf-8", newline="\n")


if __name__ == "__main__":
    build()
