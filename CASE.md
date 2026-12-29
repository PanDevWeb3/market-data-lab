# Support case 01 — A full row count masks missing prices

**Simulation.** All dates, prices and checks are from the synthetic fixture. No exchange or customer systems are involved.

## Update for the dashboard owner

Five BTC prices are unavailable in the four-hour window starting at 00:00 UTC. The chart leaves those positions blank so it does not imply prices that the source did not confirm. Please hold exports for this window. I can release the batch once a backfill passes the same checks for both markets.

## Reproduce the issue

Run `python feedcheck.py incoming.csv` with Python 3.10 or newer. Exit code 1 means the audit succeeded and found issues. Inspect `values` for null slots and `issues` for the cause. The slot number starts at zero. The dashboard displays UTC times.

| BTC time (UTC) | Observation | Handling |
| --- | --- | --- |
| 00:45, 00:50, 02:40 | Missing records | Request those three observations again |
| 01:10, 03:10 | Repeated observations with equal prices | Retain one value at each timestamp |
| 01:50 | Non-finite price | Reject the value and request a replacement |
| 02:15 | Two different prices for the same timestamp | Quarantine both until the source resolves the conflict |

Two identical repeats and one extra conflicting record mask three absent timestamps. That explains why the file still has 48 BTC rows. The missing slots, invalid price and conflict leave 43 usable positions. This evidence does not identify why the upstream feed failed.

## Recover and verify

1. Preserve the incoming file for comparison. In a real incident, request a fresh snapshot for the affected interval and confirm the source clock. Do not average the conflicting prices.
2. For this exercise, use the independently generated clean fixture as the replacement. Run `python feedcheck.py reference.csv` and `python feedcheck.py reference.csv --symbol ETH-USD`. Both must return zero, with 48 valid slots and no findings.
3. Run `python incidents.py checks.json --db case.db`. The first failure puts each market on watch. The second opens an incident. The third adds no message. At 04:04 UTC the healthy checks resolve both incidents.
4. Repeat the same command. All 12 observations should return `REPLAY`. The outbox should still contain exactly four messages. If it grows, stop downstream delivery and check the stored observation times before retrying.

## Closeout

Both replacement feeds passed the fixture checks. The dashboard owner can use the reference view to confirm continuity. In production I would confirm source revisions and successfully publish the replacement before lifting the export hold.
