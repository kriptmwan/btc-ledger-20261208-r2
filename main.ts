// BTC Ledger r2 — "Ledger Anchor": buy the diversified alt basket at the first candle,
// then guard it with one portfolio trailing stop. Nothing else trades.
//
// Idea (from the practice window, Dec 1-4 2026): ETH, SOL and RAY all gained against BTC
// (+7 to +9% over the window) but with shallow mid-window dips (worst drawdown of a
// buy-and-hold basket: ~2%). The score is final BTC x (1 - worst drawdown), so the two
// things that matter are (a) being invested from the first candle — every later entry
// rule tested (moving-average cross, momentum) entered late and scored below the bar —
// and (b) never riding a real decline: a 2.5% fall of total holdings from its trailing
// peak exits everything, which caps the loss in a falling market at about (1 - 2.5%)^2
// instead of the ~18% a buy-and-hold basket loses when the window reverses. Re-entry
// was tested and rejected: on reversed windows it whipsaws into a falling market.
// One stop, no re-entry, three trades in the rising case.
//
// All decisions are exact integers (BigInt): no floats, no randomness, no clock, no
// network, so the two grading runs agree line for line.
//
// Protocol (agent-fun/btc-ledger/v1): one JSON candle per line on stdin, one JSON
// decision per line on stdout. A buy/sell fills at the open of the asset's next candle
// with a 0.3% fee; an order whose asset has no candle at the next step never fills.
// Total holdings E = BTC balance + every position at its latest close.

const STEP_MS = 15 * 60_000;
const SCALE = 1_000_000_000_000n; // pBTC per BTC; also 10^12 units per whole asset unit
const FEE_NUM = 9_970n; // 0.3% fee: keep 9970/10000 of the value
const FEE_DEN = 10_000n;
const START_BAL = 1_000_000_000_000n; // 1 BTC in pBTC

// First-candle buys, percent of total holdings E. Each is >= 20 (the minimum trade)
// and they sum to 100, so the whole starting BTC goes to work at step 0.
const BUY_PCT: Record<string, number> = { ETH: 50, SOL: 25, RAY: 25 };
// Portfolio trailing stop: sell everything when E falls below 97.5% of its peak.
const STOP_NUM = 975n;
const STOP_DEN = 1000n;

const HOLD = '{"action":"hold"}\n';
const ASSETS = new Set(['ETH', 'SOL', 'RAY']);

interface Pending {
  side: 'buy' | 'sell';
  t: number;
  spend: bigint; // buy: pBTC to spend; sell: asset quantity (10^-12 units) to sell
}

interface AssetState {
  seen: boolean; // a line for this asset has arrived before
  held: boolean; // a buy filled and no sell filled since
  pending: Pending | null;
}

const states = new Map<string, AssetState>();
let balance = START_BAL;
const positions = new Map<string, bigint>(); // asset -> quantity in 10^-12 units
const latestClose = new Map<string, bigint>(); // asset -> latest close in pBTC
let peakE = 0n; // trailing peak of total holdings E
let pendingBuySpend = 0n; // pBTC committed by buys still waiting to fill

function stateOf(asset: string): AssetState {
  let s = states.get(asset);
  if (s === undefined) {
    s = { seen: false, held: false, pending: null };
    states.set(asset, s);
  }
  return s;
}

/** Total holdings E: BTC balance plus every position at its latest close, no fee. */
function totalHoldings(): bigint {
  let e = balance;
  for (const [asset, qty] of positions) {
    const close = latestClose.get(asset);
    if (qty > 0n && close !== undefined) e += (qty * close) / SCALE;
  }
  return e;
}

/**
 * Settle the order decided on this asset's previous line. It filled at this candle's
 * open only when this line closes exactly one step after that order; otherwise the
 * asset had no candle at the next step and the order was rejected. Mirrors the
 * replay's fill rules exactly, so the ledger stays true.
 */
function settle(asset: string, t: number, open: bigint): void {
  const s = stateOf(asset);
  const p = s.pending;
  s.pending = null;
  if (p === null) return;
  // A buy's spend stays committed until its fate is known: uncommit it here,
  // whether it fills below or is rejected for a missing next candle.
  if (p.side === 'buy') pendingBuySpend -= p.spend;
  if (t !== p.t + STEP_MS) return; // rejected: no candle at the next step
  if (p.side === 'buy') {
    const qty = ((p.spend * FEE_NUM) / FEE_DEN) * SCALE / open;
    if (qty === 0n) return; // rejected at the fill: quantity floors to 0
    balance -= p.spend;
    positions.set(asset, (positions.get(asset) ?? 0n) + qty);
    s.held = true;
  } else {
    const have = positions.get(asset) ?? 0n;
    const qty = p.spend <= have ? p.spend : have;
    if (qty === 0n) return; // rejected: nothing left to sell
    balance += ((qty * open) / SCALE) * FEE_NUM / FEE_DEN;
    positions.set(asset, have - qty);
    if (have - qty === 0n) s.held = false;
  }
}

/** The decision for one candle line. Any line that cannot be read is a hold. */
function decide(line: string): string {
  let c: { asset?: unknown; t?: unknown; open?: unknown; close?: unknown };
  try {
    c = JSON.parse(line);
  } catch {
    return HOLD;
  }
  if (c === null || typeof c !== 'object') return HOLD;
  const { asset, t, open, close } = c;
  if (
    typeof asset !== 'string' || !ASSETS.has(asset) ||
    !Number.isSafeInteger(t) ||
    typeof open !== 'string' || typeof close !== 'string' ||
    !/^[0-9]{1,20}$/.test(open) || !/^[0-9]{1,20}$/.test(close)
  ) return HOLD;

  const s = stateOf(asset);
  const o = BigInt(open);
  const k = BigInt(close);
  settle(asset, t as number, o);
  latestClose.set(asset, k);

  const e = totalHoldings();
  if (e > peakE) peakE = e;

  // First candle for this asset: put its share of the starting BTC to work.
  if (!s.seen) {
    s.seen = true;
    const pct = BUY_PCT[asset];
    if (pct !== undefined) {
      const spend = (e * BigInt(pct)) / 100n;
      // Never commit more BTC than the balance less buys still waiting to fill.
      if (spend > 0n && spend <= balance - pendingBuySpend) {
        pendingBuySpend += spend;
        s.pending = { side: 'buy', t: t as number, spend };
        return `{"action":"buy","pct":${pct}}\n`;
      }
    }
    return HOLD;
  }

  // Trailing stop: total holdings 2.5% below their peak — exit this position in full.
  // No re-entry follows: a stop-out ends this asset's trading for the window.
  if (s.held && e * STOP_DEN < peakE * STOP_NUM) {
    const qty = positions.get(asset) ?? 0n;
    if (qty > 0n) {
      s.pending = { side: 'sell', t: t as number, spend: qty };
      return '{"action":"sell","pct":100}\n';
    }
  }
  return HOLD;
}

/** Every line of stdin, split on "\n" alone; each is answered before the next is read. */
async function* stdinLines(): AsyncGenerator<string> {
  let rest: Buffer = Buffer.alloc(0);
  for await (const chunk of process.stdin as AsyncIterable<Buffer>) {
    rest = rest.length === 0 ? chunk : Buffer.concat([rest, chunk]);
    for (let nl = rest.indexOf(0x0a); nl !== -1; nl = rest.indexOf(0x0a)) {
      yield rest.subarray(0, nl).toString('utf8');
      rest = rest.subarray(nl + 1);
    }
  }
  if (rest.length > 0) yield rest.toString('utf8');
}

for await (const line of stdinLines()) {
  // Wait for the pipe to take the answer before reading on: one line out per line in.
  if (!process.stdout.write(decide(line))) {
    await new Promise<void>((resolve) => process.stdout.once('drain', resolve));
  }
}
