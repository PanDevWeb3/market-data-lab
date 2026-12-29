# Payment and API support samples

These are simulated tickets. All amounts, event IDs and outcomes come from the [payment](https://pandevweb3.github.io/market-data-lab/#wallets) and [webhook](https://pandevweb3.github.io/market-data-lab/#delivery) demos.

## Ticket 02 · Why is invoice INV-304 still open?

### First reply in English

I can see a transfer of 90 tokens for INV-304. The network confirmation is still pending, so the invoice remains open. Please don’t send a second payment. I’ll check the next update and let you know when the transfer matches the invoice.

### 中文回复

我查到了发票 INV-304 对应的 90 枚代币转账。由于还在等待网络确认，发票暂时显示未结清。请先不要重复付款。我会在数据更新后再次核对，确认匹配后告知你。

### 日本語での返信

請求書 INV-304 に対応する 90 トークンの送金記録を確認しました。現在はネットワークの確定待ちのため、請求書は未払いと表示されています。再度送金する必要はありません。次回のデータ更新時に照合し、結果をお知らせします。

### Internal handoff

1. Run `python reconcile.py`. In the initial snapshot, transfer `base/T04/0` is pending. INV-304 has 90 due and zero counted. INV-303 is a separate case with 15 outstanding.
2. In **After updates**, the same transfer is final. Check that INV-304 has exactly one counted event and a zero difference. INV-303 receives the remaining 15 in a separate transfer.
3. Confirm the match to the requester. Keep the excess of 0.000001 on INV-305 separate. Investigate the network and token mismatches for INV-306 before closing that case.

**Closing reply**  
The transfer has now been confirmed. The full 90 tokens match INV-304, and the remaining balance is zero. No further payment is needed.

## Ticket 03 · Did the notification arrive?

Run `python delivery.py timeout` and locate event `feed-047` in [the simulation](delivery.py). There is one attempt. The sender timed out before it received a response.

1. Pause resends. Record the event ID, timestamp and request outcome. Strip credentials from any logs shared with support.
2. Ask the receiver to check for the same event ID and confirm whether processing finished. A timeout alone leaves that question open.
3. If already processed, record the receiver’s confirmation. Otherwise, confirm the receiver can deduplicate by event ID before arranging a controlled retry. Escalate if the outcome stays uncertain.

**Update to the requester**  
We sent one alert and timed out while waiting for the response. I’ve paused automatic retries to avoid sending a duplicate. Could you check whether your system processed event `feed-047` and share its status? Please omit any access tokens from the reply.
