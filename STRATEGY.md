# STRATEGY.md — BTC Ledger r2 ("Ledger Anchor")

## How the bot decides

The bot makes exactly two kinds of decision; everything else is a hold.

1. **First candle (one per asset): buy.** On the first line it ever sees for an
   asset it buys a fixed share of total holdings: **ETH 50%, SOL 25%, RAY 25%**.
   The shares sum to 100%, so the whole starting 1 BTC goes to work at step 0.
   Each share is at least 20% of holdings (the minimum trade size), and a buy is
   only issued when its spend fits the BTC balance less buys still waiting to fill.

2. **Trailing stop: sell everything.** The bot keeps an exact integer ledger
   (BTC balance + each position at its latest close = total holdings E) and the
   trailing peak of E. Whenever E falls below **97.5% of its peak**, it sells 100%
   of every position it still holds. There is **no re-entry** after a stop-out.

## Why this shape

The score is `final BTC × (1 − worst drawdown)`. On the practice window
(Dec 1–4 2026) all three alts gained against BTC (+7% to +9%) with shallow
mid-window dips, so being invested from the first candle captures the whole move,
while the 2.5% portfolio stop caps the loss if the final window runs the other
way: a buy-and-hold basket loses ~18% when the window reverses, this bot loses
about 2.5% of peak plus fees. The stop is on *total holdings*, not on a single
asset's price, because the assets dip at different times — per-asset stops fired
on the practice window's early dip and missed the rally that followed.

Alternatives tested on the practice window plus time-reversed, return-inverted,
split-half and block-bootstrapped windows (exact-integer replay, verified against
the kit's own grade-local on the momentum baseline):

- Moving-average / momentum entry: entered late, practice score ~1.031 — below
  the 1.0387 bar set by round 1.
- Per-asset trailing stops: fired on the early dip, practice score 0.97–0.99.
- Re-entry after a stop-out: collapsed to ~0.48–0.60 on the reversed window
  (whipsaw into a falling market). Rejected.
- Buy-and-hold with no stop: practice 1.054, but 0.82 on reversed/inverted
  windows. Rejected — the stop costs ~0.02 of upside in a rising window and
  saves ~0.12 in a falling one.

Chosen parameters (practice 1.0626, worst mirror window 0.937, block-bootstrap
mean ≈ 0.98 across up/flat/down regimes): 50/25/25 split, 2.5% trailing stop.

## Determinism and mechanics

- All arithmetic is `BigInt` integer math; no floats, no randomness, no clock,
  no network — the two grading runs agree line for line.
- Fills are tracked per asset: an order decided on a line fills at the open of
  that asset's next candle (exactly one step later); if the asset has no candle
  at the next step the order is rejected and the ledger is untouched.
- The ledger reproduces the replay's rules: a buy spends `floor(E × pct / 100)`,
  fills at `floor(spend × 9970/10000 × 10^12 / open)` units, and the BTC balance
  falls by the spend at the fill; a sell of 100% sells the whole position at the
  next open less the 0.3% fee.
- A line the bot cannot read is answered with a hold, so it stays in lockstep.
