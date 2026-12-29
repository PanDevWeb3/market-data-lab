"""Audit closed price observations against a fixed UTC schedule. Python 3.10+."""
from __future__ import annotations

import argparse
import csv
import json
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from decimal import Decimal, InvalidOperation
from pathlib import Path


def utc(text: str) -> datetime:
    dt = datetime.fromisoformat(text.removesuffix("Z") + ("+00:00" if text.endswith("Z") else ""))
    if dt.tzinfo is None:
        raise ValueError("Timestamp must include UTC offset")
    return dt.astimezone(timezone.utc)


def stamp(dt: datetime) -> str:
    return dt.isoformat().replace("+00:00", "Z")


def audit(rows, symbol: str, start: datetime, slots: int = 48, minutes: int = 5) -> dict:
    """Accept only positive finite prices. Conflicts quarantine the entire slot.

    Only the selected market is inspected. The window is [start, start + slots * step).
    Identical retransmissions count as duplicates but keep one agreed value.
    """
    if start.tzinfo is None or not symbol or not 1 <= slots <= 100_000 or minutes < 1:
        raise ValueError("Expected symbol, timezone-aware start, 1..100000 slots and positive interval")
    start = start.astimezone(timezone.utc)
    step = timedelta(minutes=minutes)
    buckets = defaultdict(list)
    issues = []
    selected = 0
    for line, row in enumerate(rows, 2):
        if row.get("symbol") != symbol:
            continue
        selected += 1
        try:
            offset = utc(row.get("time") or "") - start
        except (ValueError, OverflowError, TypeError):
            issues.append({"kind": "bad_time", "line": line})
            continue
        index, remainder = divmod(offset, step)
        if not 0 <= index < slots:
            issues.append({"kind": "outside", "line": line})
        elif remainder:
            issues.append({"kind": "off_grid", "line": line})
        else:
            try:
                value = Decimal(row.get("price") or "")
                if not value.is_finite() or value <= 0:
                    raise ValueError
            except (ValueError, InvalidOperation, TypeError):
                value = None
            buckets[index].append((line, value))

    values = []
    for index in range(slots):
        entries = buckets[index]
        unique = set()
        for line, value in entries:
            if value is None:
                issues.append({"kind": "invalid", "slot": index, "line": line})
            elif value in unique:
                issues.append({"kind": "duplicate", "slot": index, "line": line})
            else:
                unique.add(value)
        if not entries:
            issues.append({"kind": "missing", "slot": index})
        if len(unique) > 1:
            issues.append({"kind": "conflict", "slot": index})
        values.append(str(next(iter(unique))) if len(unique) == 1 else None)

    return {"symbol": symbol, "start": stamp(start), "minutes": minutes,
            "rows": selected, "accepted": slots - values.count(None),
            "values": values, "issues": issues}


def read_feed(path: Path):
    with path.open(newline="", encoding="utf-8-sig") as source:
        reader = csv.DictReader(source)
        if not {"time", "symbol", "price"}.issubset(reader.fieldnames or ()):
            raise ValueError("CSV needs time, symbol and price columns")
        for row in reader:
            if not row.get("symbol"):
                raise ValueError(f"Missing symbol on CSV record {reader.line_num}")
            yield row


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("csv", type=Path)
    parser.add_argument("--symbol", default="BTC-USD")
    parser.add_argument("--start", type=utc, default="2026-12-01T00:00:00Z")
    parser.add_argument("--slots", type=int, default=48)
    parser.add_argument("--minutes", type=int, default=5)
    options = parser.parse_args()
    try:
        result = audit(read_feed(options.csv), options.symbol, options.start,
                       options.slots, options.minutes)
    except (ValueError, OSError, csv.Error, OverflowError) as exc:
        parser.error(str(exc))
    print(json.dumps(result, indent=2))
    return int(bool(result["issues"]))


if __name__ == "__main__":
    raise SystemExit(main())
