# PyFeed Lab · Independent Python backend developer

I fix broken imports, connect APIs and investigate payment mismatches. I deliver a reproducible example, a tested change and a short recovery guide. Remote, part-time from Japan at **USD 30/hour**. Written Chinese, English and Japanese. Calls in Chinese only.

[Services and estimates](https://pandevweb3.github.io/market-data-lab/#services) · [One-page CV](PyFeed-Lab-Resume.pdf) · [Backend casebook](https://github.com/PanDevWeb3/python-backend-casebook) · [Contact](https://cryptojobslist.com/@pyfeedlab)

[![Python tests](https://github.com/PanDevWeb3/market-data-lab/actions/workflows/ci.yml/badge.svg)](https://github.com/PanDevWeb3/market-data-lab/actions/workflows/ci.yml) · [Run the companion API in Docker](https://github.com/PanDevWeb3/python-backend-casebook/blob/main/HANDOFF.md)

On a push or pull request to main, the test workflow runs the 60 offline checks on Python 3.10, 3.12 and 3.13, checks JavaScript syntax and replays the block audit. The hourly job below checks current provider data separately.

## Business automation

[Replay three independent examples](https://pandevweb3.github.io/market-data-lab/automation.html) · [Python source and PostgreSQL checks](https://github.com/PanDevWeb3/business-automation-lab)

See what happens when a CSV arrives twice, a vendor API returns HTTP 429 during recovery or a stock notification times out. The page replays saved results with synthetic business data. The separate business repository has 20 offline tests and a PostgreSQL integration check.

## Can I trust the latest data?

[![Compare ten recent Bitcoin heights across two public APIs](watch.png)](https://pandevweb3.github.io/market-data-lab/watch.html)

[Live dashboard](https://pandevweb3.github.io/market-data-lab/watch.html) · [Hourly Python runs](https://github.com/PanDevWeb3/market-data-lab/actions/workflows/bitcoin.yml) · [Python](watch.py) · [15 offline tests](test_watch.py)

A dashboard owner needs to know whether a count is safe to display. I compare the ten most recent block summaries from [Blockstream](https://blockstream.info/api/blocks) and [mempool.space](https://mempool.space/api/blocks). The monitor checks the height, block ID, timestamp and transaction count. It does not inspect individual transactions or verify consensus.

| Result | Next action |
| --- | --- |
| Aligned | All ten heights agree on the four fields with no time warning. Use the latest snapshot for display. |
| Review | Wait for a second source or a lagging tip. Inspect the JSON before accepting a conflicting row. A block timestamp over an hour old or over ten minutes ahead prompts review. A long interval alone does not prove an outage. |
| Unavailable | Neither source produced a valid window. Hold the update and investigate provider access. |

Run from a checkout with Python 3.10+ and the standard library.

```sh
python -m unittest -v test_watch
python watch.py --summary check.md
python watch.py --strict
```

Each invocation makes two concurrent read-only HTTPS requests with ten-second socket timeouts. The CLI writes JSON to standard output and can append a Markdown summary. Exit 2 means no data. Review flags exit 1 with `--strict` and 0 otherwise.

The [workflow](.github/workflows/bitcoin.yml) runs the offline checks before requesting data on an hourly schedule. Open a run summary to see the actual status. A successful run may still report a review flag. The browser independently requests both APIs once per minute while visible. After failures, it waits two, four, then eight minutes. Pause or export a report for investigation. Neither component requires a wallet or a private key.

## How can a complete export have the wrong total?

[![An audit of 60 Bitcoin blocks. A simulated duplicate masks a missing height.](bitcoin.png)](https://pandevweb3.github.io/market-data-lab/bitcoin.html)

I summed the transaction counts in **60 public block summaries** to get 226,616. A replayed page boundary replaces one height with a duplicate and hides a **722-transaction shortfall**. A separate block with just one transaction looks suspicious but agrees across two public sources.

[Switch between the exports](https://pandevweb3.github.io/market-data-lab/bitcoin.html) · [Incident report](AUDIT.md) · [Public source snapshot](blocks.csv) · [10 tests](test_blocks.py)

The historical snapshot covers heights 839,970 to 840,029. The ingestion error is injected in a local copy. Run `python block_audit.py` offline, or `python block_audit.py --verify` to compare it with the [Blockstream Esplora API](https://github.com/Blockstream/esplora/blob/master/API.md) and check the low point against [mempool.space](https://mempool.space/api/blocks/839972).

## Simulated engineering cases

| Interactive case | What to try | What the sample shows |
| --- | --- | --- |
| [Token payment matching](https://pandevweb3.github.io/market-data-lab/payments.html) | Switch to **After updates** | Two more invoices match. An overpayment of 0.000001 stays visible. |
| [Webhook delivery](https://pandevweb3.github.io/market-data-lab/webhooks.html) | Step through recovery, then select **Timeout after sending** | A rate limit triggers a wait. An ambiguous send goes to review. |
| [Market data audit](https://pandevweb3.github.io/market-data-lab/market.html) | Compare **Incoming** with **Reference** and press **Replay** | All 48 BTC rows arrive, yet only 43 slots have usable prices. |

These three demos use synthetic records and simulated HTTP responses. The browser displays precomputed Python results and exports JSON. You can also open [index.html](index.html) from a local checkout. No wallet, API key, live funds or network access is required.

## Reproduce the results

From the repository directory, use Python 3.10+ with the standard library.

```sh
python -m unittest -v
python demo.py
```

The 60 tests include [15 live-feed monitor tests](test_watch.py), [10 block checks](test_blocks.py), [18 feed and incident tests](test_lab.py) and [17 payment and webhook tests](test_workflows.py). The generator rebuilds the CSV fixtures, [checks.json](checks.json) and [reports.js](reports.js), which supplies the browser demos.

### 1. Match token transfers to invoices

```sh
python reconcile.py wallets.json
```

[reconcile.py](reconcile.py) compares invoices with a normalized transfer snapshot. An event is identified by chain, transaction ID and log index. Equal copies count once. Conflicting copies are held. Only finalized transfers with the expected network, token and recipient contribute to the sum. Amounts use integer units with six decimal places.

The [first snapshot](wallets.json) has 12 rows, one duplicate, five held events and two exact invoice matches out of six. In the second snapshot, a final installment of 15 and confirmation of 90 bring that count to four. See the [support handoff](SUPPORT.md) for the outstanding cases.

The upstream system supplies normalized IDs, invoice references and finality. This read-only sample performs no on-chain verification or ledger updates.

### 2. Decide whether to retry a webhook

```sh
python delivery.py throttle
python delivery.py timeout
python delivery.py invalid
python delivery.py outage
```

[delivery.py](delivery.py) queues three identical event submissions as one SQLite job. A simulated sender returns 429, 503 and 200 at seconds 0, 3 and 5. The worker respects the supplied delay, applies exponential backoff and stops after four attempts. A 400 stops immediately. A timeout requires review.

This example models one worker with a virtual clock. The receiver would need its own duplicate protection in a live integration. It runs independently of the market monitor.

### 3. Validate a market feed

[feedcheck.py](feedcheck.py) reads CSV records by symbol and normalizes timestamps to UTC. It keeps one value from identical retransmissions, quarantines conflicting values and leaves missing slots empty. Prices use decimal arithmetic. A finding is counted independently of slot coverage.

```sh
python feedcheck.py incoming.csv
python feedcheck.py incoming.csv --symbol ETH-USD
python feedcheck.py reference.csv
```

The first two commands intentionally exit with 1. A clean audit exits with 0. Invalid arguments and malformed CSV headers return 2. For a different feed, supply columns named `symbol,time,price` and set `--symbol`, `--start` (ISO 8601 with offset), `--minutes` and `--slots`. The window includes its start and excludes its end.

#### Replay a support incident

[incidents.py](incidents.py) stores observations and outbox entries in one SQLite transaction. A first failure starts a watch. The next opens an incident. Repeated failures stay quiet until a healthy check closes it. Each market has independent state.

```sh
python incidents.py checks.json --db replay.db
python incidents.py checks.json --db replay.db
```

The first pass records 12 checks and queues four messages. The second leaves the queue unchanged. Reusing the same observation time with different data raises an error. The outbox is local and has no delivery worker.

Read the [incident report](CASE.md) to see how the missing BTC prices were diagnosed. The market fixtures contain 12 issues across 96 rows. The reference feed was generated before introducing faults.

[PyFeed Lab on GitHub](https://github.com/PanDevWeb3) · [Interactive portfolio](https://pandevweb3.github.io/market-data-lab/)
