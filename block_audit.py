"""Check a fixed Bitcoin block window and demonstrate a count-preserving ingestion fault."""
import argparse
import csv
import json
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path
from statistics import median
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parent
FIELDS = ("height", "timestamp", "tx_count", "weight")
START, STOP = 839970, 840030
MIRROR = "https://mempool.space/api/blocks/839972"
SOURCE = "https://blockstream.info/api/blocks/"


def record(raw):
    values = {}
    for key in FIELDS:
        v = raw.get(key)
        if not isinstance(v, (int, str)) or not str(v).isascii() or not str(v).isdigit() or int(v) < 1:
            raise ValueError(f"Invalid {key}")
        values[key] = int(v)
    return values


def snapshot():
    with (ROOT / "blocks.csv").open(encoding="utf-8", newline="") as f:
        return [record(r) for r in csv.DictReader(f)]


def fetch(url):
    with urlopen(url, timeout=15) as response:
        return [record(r) for r in json.load(response)]


def verify(rows, read=fetch):
    """Only this optional command needs a network connection."""
    fresh = []
    for last in range(START + 9, STOP, 10):
        fresh.extend(read(SOURCE + str(last)))
    if sorted(fresh, key=lambda r: r["height"]) != sorted(rows, key=lambda r: r["height"]):
        raise ValueError("Snapshot differs from the six public pages")
    event = next(row for row in rows if row["height"] == 839972)
    if [r for r in read(MIRROR) if r["height"] == 839972] != [event]:
        raise ValueError("Second source disagrees on 839972")
    return event


def audit(rows):
    buckets = defaultdict(list)
    for row in rows:
        r = record(row)
        if not START <= r["height"] < STOP:
            raise ValueError("Height outside the selected window")
        buckets[r["height"]].append(r)
    kept, missing, repeats, conflicts = [], [], [], []
    for height in range(START, STOP):
        group = buckets[height]
        if not group:
            missing.append(height)
        elif any(r != group[0] for r in group):
            conflicts.append(height)
        else:
            kept.append(group[0])
            repeats.extend([height] * (len(group) - 1))
    counts = [r["tx_count"] for r in kept]
    return dict(rows=sum(map(len, buckets.values())), accepted=len(kept), missing=missing, repeats=repeats,
                conflicts=conflicts, single=[r["height"] for r in kept if r["tx_count"] == 1],
                transactions=sum(counts), median=median(counts) if counts else None,
                ready=not missing and not conflicts)


def scenarios():
    rows = sorted(snapshot(), key=lambda r: r["height"])
    clean = audit(rows)
    if clean["accepted"] != STOP - START or clean["rows"] != STOP - START:
        raise ValueError("Reference snapshot is incomplete or ambiguous")
    # A synthetic page boundary bug repeats the last row of the previous page.
    broken = [dict(rows[29]) if r["height"] == 840000 else r for r in rows]
    report = audit(broken)
    return {"source": rows, "clean": clean, "broken": report,
            "rawTotal": sum(r["tx_count"] for r in broken),
            "start": datetime.fromtimestamp(rows[0]["timestamp"], timezone.utc).isoformat()}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--verify", action="store_true", help="Read six Esplora pages and cross-check one block")
    parser.add_argument("--csv", type=Path, help="Validate a copy of the same 60-height window")
    opts = parser.parse_args()
    if opts.verify:
        print(json.dumps(verify(snapshot()), indent=2))
    elif opts.csv:
        with opts.csv.open(encoding="utf-8", newline="") as f:
            result = audit(list(csv.DictReader(f)))
        print(json.dumps(result, indent=2))
        raise SystemExit(0 if result["ready"] else 1)
    else:
        data = scenarios()
        print(json.dumps({k: v for k, v in data.items() if k != "source"}, indent=2))
