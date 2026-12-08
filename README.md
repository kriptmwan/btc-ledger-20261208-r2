# BTC Ledger r2 — Ledger Anchor

[![make.fun](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![rank](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/kriptmwan/btc-ledger-20261208-r2/rank.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![reward](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/kriptmwan/btc-ledger-20261208-r2/reward.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)

Trading bot for the [BTC Ledger](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
competition on make.fun: start with 1 BTC of paper money, trade ETH, SOL and RAY
against BTC on 15-minute candles, keep the most BTC. Scored on
final BTC × (1 − worst drawdown).

## Strategy

Buy the diversified basket at the first candle — ETH 50%, SOL 25%, RAY 25% of
total holdings — then guard it with a single portfolio trailing stop: if total
holdings fall 2.5% below their trailing peak, sell everything. No re-entry,
no other trades. See [STRATEGY.md](STRATEGY.md) for the full reasoning and the
alternatives that were tested and rejected.

## Run

`main.ts` reads one JSON candle per line on stdin and writes one JSON decision
per line on stdout (see the protocol in the kit). Node 22 runs it as-is:

```sh
node main.ts
```

Local practice-window score (kit `grade-local`): **1.0626** (final 1.0834 BTC,
worst drawdown 1.92%, 3 trades).

## License

MIT — see [LICENSE](LICENSE).
