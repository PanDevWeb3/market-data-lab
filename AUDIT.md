# Bitcoin block export · Incident report

[Interactive audit](https://pandevweb3.github.io/market-data-lab/bitcoin.html) · [Snapshot](blocks.csv) · [Python](block_audit.py) · [Tests](test_blocks.py)

**Exercise.** The underlying Bitcoin data is public. I introduced the ingestion fault in a local copy to test a release check. The exercise describes no actual outage at either data provider.

## Update for the dashboard owner

The test export has the expected 60 rows, but it skips block 840,000. The adjacent block appears twice. This understates the raw total by 722 transactions. I would hold publication until the missing record is restored and each height has one unambiguous entry. The unusually small block at 839,972 is consistent across both sources and should stay in the data.

## Evidence and decision

| Observation | Source | Fault replay | Action |
| --- | ---: | ---: | --- |
| Rows | 60 | 60 | Check keys as well as counts |
| Distinct heights | 60 | 59 | Identify the duplicate and missing keys |
| Count at 839,972 | 1 | 1 | Keep after comparison with second source |
| Count at 839,999 | 2,328 | 2,328 twice | Retain one matching copy |
| Count at 840,000 | 3,050 | Missing | Retrieve the missing height |
| Raw transaction total | 226,616 | 225,894 | Difference of 722 |
| Total after deduplication | 226,616 | 223,566 | Restore 3,050 before publishing |

The raw discrepancy is 3,050 minus 2,328. Once the repeat is removed, the remaining gap grows to 3,050. Adding 722 to a counter would leave the underlying height missing.

## Reproduction

```sh
python block_audit.py
python block_audit.py --csv blocks.csv
python -m unittest -v test_blocks
python block_audit.py --verify
```

Only the last command uses the network. The CSV check requires the columns `height,timestamp,tx_count,weight` for the fixed window. An incomplete or conflicting set returns status 1. Identical repeated observations are reported and collapsed.

## Provenance and limits

I retained four integer fields from six ten-block [Esplora API](https://github.com/Blockstream/esplora/blob/master/API.md) pages in height order.

[839979](https://blockstream.info/api/blocks/839979) · [839989](https://blockstream.info/api/blocks/839989) · [839999](https://blockstream.info/api/blocks/839999) · [840009](https://blockstream.info/api/blocks/840009) · [840019](https://blockstream.info/api/blocks/840019) · [840029](https://blockstream.info/api/blocks/840029)

[mempool.space](https://mempool.space/api/blocks/839972) also reported height 839972, Unix time 1713558054, one transaction and weight 1028. The second comparison covers only this one record. This audit tests consistency of a historical export. It does not validate the chain, identify transaction owners or estimate live throughput.
