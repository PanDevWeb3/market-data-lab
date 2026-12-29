"""Replay audit checks into a SQLite state machine and a local notification outbox."""
import argparse
import json
import sqlite3
from contextlib import closing

from feedcheck import utc


def setup(db):
    db.executescript("""
        CREATE TABLE IF NOT EXISTS checks (
            symbol TEXT NOT NULL, observed TEXT NOT NULL, bad INTEGER NOT NULL,
            run_length INTEGER NOT NULL, is_open INTEGER NOT NULL, report TEXT NOT NULL,
            PRIMARY KEY (symbol, observed)
        );
        CREATE TABLE IF NOT EXISTS outbox (
            symbol TEXT NOT NULL, observed TEXT NOT NULL, action TEXT NOT NULL,
            message TEXT NOT NULL, PRIMARY KEY (symbol, observed)
        );
    """)


def record(db, observed, report):
    """Two consecutive failures open an incident. One healthy check closes it.

    Serialize writers before reading the previous state. An exact replay is a no-op,
    including after restart. Reject a revised check with the same identity.
    """
    # Fixed-width UTC keys also sort correctly within the same second.
    when = utc(observed).isoformat(timespec="microseconds").replace("+00:00", "Z")
    symbol = report["symbol"]
    body = json.dumps(report, sort_keys=True, separators=(",", ":"), allow_nan=False)
    bad = bool(report["issues"])
    with db:
        db.execute("BEGIN IMMEDIATE")
        same = db.execute("SELECT report FROM checks WHERE symbol=? AND observed=?",
                          (symbol, when)).fetchone()
        if same:
            if same[0] != body:
                raise ValueError("Conflicting replay")
            return "REPLAY"
        prev = db.execute(
            "SELECT observed, run_length, is_open FROM checks WHERE symbol=? "
            "ORDER BY observed DESC LIMIT 1", (symbol,)).fetchone()
        if prev and utc(when) <= utc(prev[0]):
            raise ValueError("Out-of-order check")
        failures = (prev[1] if prev else 0) + 1 if bad else 0
        was_open = bool(prev and prev[2])
        opened = failures >= 2
        if opened and not was_open:
            action = "OPEN"
        elif was_open and not opened:
            action = "RESOLVED"
        else:
            action = "MUTED" if opened else "WATCH" if bad else "HEALTHY"
        db.execute("INSERT INTO checks VALUES(?,?,?,?,?,?)",
                   (symbol, when, bad, failures, opened, body))
        if opened != was_open:
            message = f"{symbol} {action} | {when} | {len(report['issues'])} findings"
            db.execute("INSERT INTO outbox VALUES(?,?,?,?)", (symbol, when, action, message))
        return action


def replay(db, checks):
    for check in checks:
        action = record(db, check["observed"], check["report"])
        yield {"time": check["observed"], "symbol": check["report"]["symbol"],
               "state": action, "count": len(check["report"]["issues"])}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("checks", help="JSON array of observed timestamp and report pairs")
    parser.add_argument("--db", default=":memory:")
    args = parser.parse_args()
    with open(args.checks, encoding="utf-8") as source, closing(sqlite3.connect(args.db)) as db:
        setup(db)
        for event in replay(db, json.load(source)):
            print(event["time"], event["symbol"], event["state"])
        print("Outbox")
        for msg, in db.execute("SELECT message FROM outbox ORDER BY observed, symbol"):
            print(msg)
