# PyFeed Lab · Python for Web3 data and APIs

I investigate missing records, reconcile transfers and test API failure modes. Available for remote, part-time work from Japan. Written support in Chinese, English and Japanese. Calls in Chinese only.

[Interactive portfolio](https://pandevweb3.github.io/market-data-lab/) · [One-page CV](PyFeed-Lab-Resume.pdf) · [Trilingual support sample](SUPPORT.md) · [Contact](https://cryptojobslist.com/@pyfeedlab)

## Featured investigation

[![An audit of 60 Bitcoin blocks. A simulated duplicate masks a missing height.](bitcoin.png)](https://pandevweb3.github.io/market-data-lab/bitcoin.html)

A Bitcoin export contains **60 rows**. A replayed page boundary replaces one height with a duplicate and hides a **722-transaction shortfall**. A separate block with just one transaction looks suspicious but agrees across two public sources.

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

The 45 tests include [10 block checks](test_blocks.py), [18 feed and incident tests](test_lab.py) and [17 payment and webhook tests](test_workflows.py). The generator rebuilds the CSV fixtures, [checks.json](checks.json) and [reports.js](reports.js), which supplies the browser demos.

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
