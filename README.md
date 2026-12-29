# Market Data Lab

**How can a feed contain all 48 rows and still lose five prices?** This small Python project reproduces the failure, explains it at the timestamp level and replays the incident through recovery.

[Interactive dashboard](https://pandevweb3.github.io/market-data-lab/) · [Support case](CASE.md) · [Test suite](test_lab.py) · [One-page CV](PyFeed-Lab-Resume.pdf)

All prices and events are synthetic. Run the examples offline with Python 3.10+ and the standard library. No account, API key or installation of third-party packages is needed.

## Try it in a minute

Open the dashboard or download [index.html](https://github.com/PanDevWeb3/market-data-lab/raw/refs/heads/main/index.html) and open it locally. Switch markets, compare **Incoming** with **Reference**, then use **Replay** to see how repeated failures turn into one incident. **Export JSON** downloads the selected audit result.

| Fixture | Rows | Valid five-minute slots | Findings | Coverage |
| --- | ---: | ---: | ---: | ---: |
| BTC incoming | 48 | 43 | 7 | 89.6% |
| ETH incoming | 48 | 44 | 5 | 91.7% |
| Either reference feed | 48 | 48 | 0 | 100% |

## 1. Validate a market feed

[feedcheck.py](feedcheck.py) reads CSV records by symbol and normalizes timestamps to UTC. It keeps one value from identical retransmissions, quarantines conflicting values and leaves missing slots empty. Prices use decimal arithmetic. A finding is counted independently of slot coverage.

```sh
python feedcheck.py incoming.csv
python feedcheck.py incoming.csv --symbol ETH-USD
python feedcheck.py reference.csv
```

The first two commands intentionally exit with 1. A clean audit exits with 0. Invalid arguments and malformed CSV headers return 2. For a different feed, supply columns named `symbol,time,price` and set `--symbol`, `--start` (ISO 8601 with offset), `--minutes` and `--slots`. The window includes its start and excludes its end.

## 2. Replay a support incident

[incidents.py](incidents.py) stores observations and outbox entries in one SQLite transaction. A first failure starts a watch. The next opens an incident. Repeated failures stay quiet until a healthy check closes it. Each market has independent state.

```sh
python incidents.py checks.json --db replay.db
python incidents.py checks.json --db replay.db
```

The first pass records 12 checks and queues four messages. The second leaves the queue unchanged. Reusing the same observation time with different data raises an error. The outbox is local and has no delivery worker.

## 3. Check the implementation

```sh
python -m unittest -v
python demo.py
```

The 18 tests include UTC offsets, duplicate and conflicting records, stale observations, restart safety and transaction rollback. The generator rebuilds the two CSV files, [checks.json](checks.json) and the embedded data in the standalone dashboard. The clean reference is generated before corrupting the input. It is a test oracle, not an estimate of missing prices.

**Scope.** This is a portfolio demonstration with fixed five-minute windows. Before using a real feed, add an authenticated source adapter if required, schema monitoring, revision handling, retention limits and a delivery worker with its own retry policy.

[PyFeed Lab on GitHub](https://github.com/PanDevWeb3) · [Contact for part-time projects](https://cryptojobslist.com/@pyfeedlab)
