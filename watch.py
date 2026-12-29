"""Compare recent Bitcoin block summaries. Read-only, Python 3.10+, no keys."""
import argparse
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from http.client import HTTPException
import json
import re
import time
from urllib.error import HTTPError
from urllib.request import Request, urlopen

SOURCES = {
    "Blockstream": "https://blockstream.info/api/blocks",
    "mempool.space": "https://mempool.space/api/blocks",
}
MAX_BYTES = 256 * 1024
WINDOW = 10
MAX_AGE = 3600


def normalize(rows):
    """Read up to ten newest consecutive records in provider order."""
    if not isinstance(rows, list) or len(rows) < WINDOW:
        raise ValueError("short window")
    blocks = []
    for row in rows[:WINDOW]:
        if (not isinstance(row, dict) or not isinstance(row.get("id"), str)
                or not re.fullmatch("[a-f0-9]{64}", row["id"])):
            raise ValueError("invalid block ID")
        if any(type(row.get(k)) is not int or not 0 < row[k] <= 2**53 - 1
               for k in ("height", "timestamp", "tx_count")):
            raise ValueError("invalid numeric field")
        if blocks and row["height"] != blocks[-1]["height"] - 1:
            raise ValueError("gap or duplicate height")
        blocks.append({k: row[k] for k in ("height", "id", "timestamp", "tx_count")})
    if len({r["id"] for r in blocks}) != WINDOW:
        raise ValueError("repeated block ID")
    return blocks


def read_source(url, opener=urlopen):
    started = time.monotonic()
    try:
        req = Request(url, headers={"Accept": "application/json", "User-Agent": "PyFeedLab/1.0"})
        with opener(req, timeout=10) as response:
            raw = response.read(MAX_BYTES + 1)
        if len(raw) > MAX_BYTES:
            raise ValueError("response too large")
        rows = normalize(json.loads(raw))
        result = {"blocks": rows}
    except HTTPError as exc:
        result = {"error": f"HTTP {exc.code}"}
    except (OSError, HTTPException) as exc:
        result = {"error": type(exc).__name__}
    except (ValueError, RecursionError) as exc:
        result = {"error": str(exc) if type(exc) is ValueError and len(str(exc)) < 40 else "invalid response"}
    result["elapsed_ms"] = round((time.monotonic() - started) * 1000)
    return result


def compare(sources, now):
    windows = [s["blocks"] for s in sources.values() if "blocks" in s]
    tips = [rows[0]["height"] for rows in windows]
    flags = []
    common, differences = [], []
    if len(windows) < 2:
        flags.append("single source" if windows else "no data")
    else:
        a, b = ({r["height"]: r for r in rows} for rows in windows)
        common = sorted(a.keys() & b.keys(), reverse=True)
        differences = [h for h in common if a[h] != b[h]]
        if differences:
            flags.append("conflicting summaries")
        if not common:
            flags.append("no overlap")
        if tips[0] != tips[1]:
            flags.append("different tips")
    ages = [now - rows[0]["timestamp"] for rows in windows]
    if any(age > MAX_AGE for age in ages):
        flags.append("old block timestamp")
    if any(age < -600 for age in ages):
        flags.append("future block timestamp")
    return {
        "checked_utc": datetime.fromtimestamp(now, timezone.utc).isoformat(),
        "status": "unavailable" if not windows else "review" if flags else "aligned",
        "flags": flags, "common_heights": common, "differences": differences, "sources": sources,
    }


def poll():
    with ThreadPoolExecutor(max_workers=2) as pool:
        results = dict(zip(SOURCES, pool.map(read_source, SOURCES.values())))
    return compare(results, int(time.time()))


def summary(report):
    lines = ["## Bitcoin feed check · " + report["status"], "", report["checked_utc"], "",
             "| Provider | Height | Transactions in tip | Request |",
             "| --- | ---: | ---: | ---: |"]
    for name, item in report["sources"].items():
        tip = item.get("blocks", [{}])[0]
        lines.append(f"| {name} | {tip.get('height', 'unavailable')} | "
                     f"{tip.get('tx_count', '—')} | {item['elapsed_ms']} ms |")
    lines.extend(["", f"Shared heights checked: {len(report['common_heights'])}.",
                  "Disagreements: " + (", ".join(map(str, report["differences"])) or "none observed"),
                  "Review flags: " + (", ".join(report["flags"]) or "none"),
                  "", "The check compares summary fields. A long block interval alone cannot prove a feed outage."])
    return "\n".join(lines) + "\n"


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--summary", help="append human-readable Markdown to this path")
    parser.add_argument("--strict", action="store_true", help="also exit 1 on review flags")
    args = parser.parse_args()
    report = poll()
    print(json.dumps(report, indent=2))
    if args.summary:
        with open(args.summary, "a", encoding="utf-8") as out:
            out.write(summary(report))
    if report["status"] == "unavailable":
        raise SystemExit(2)
    if args.strict and report["flags"]:
        raise SystemExit(1)
