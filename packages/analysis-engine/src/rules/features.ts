import { TIMEFRAME_SECONDS, sessionOf, type Timeframe } from "@tradingworld/shared";
import type { Candle, Displacement, FairValueGap, OrderBlock } from "../types.js";
import { atr as atrSeries, ema, sma } from "../indicators.js";
import { detectSwings } from "../detectors/swings.js";
import { detectDisplacements } from "../detectors/displacement.js";
import { detectFVGs } from "../detectors/fvg.js";
import { detectOrderBlocks } from "../detectors/orderBlocks.js";
import { bucketStart } from "../mtf/aggregate.js";

/**
 * What was knowable at each bar's close, for the whole series in one pass. Every value at index i depends on
 * candles[0..i] only: a swing counts from the bar that confirms it, not from its own bar; a higher-timeframe bar counts
 * once it has closed. `__tests__/rules.test.ts` proves it by comparing against series cut short.
 */
export interface EventRef {
  index: number;
  kind: "BOS" | "CHoCH";
  dir: 1 | -1;
  level: number;
}
export interface SweepRef {
  /** bar that closed back */
  index: number;
  /** 1 = lows were swept (supports a long) */
  dir: 1 | -1;
  level: number;
}
export interface Features {
  candles: Candle[];
  timeframe: Timeframe;
  atr: number[];
  /** ATR / its 100-bar mean */
  atrRatio: number[];
  /** 1 up, −1 down, 0 not established */
  trend: Int8Array;
  events: EventRef[];
  sweeps: SweepRef[];
  /** last confirmed swing low / high price at each bar */
  swingLow: Float64Array;
  swingHigh: Float64Array;
  fvgs: FairValueGap[];
  orderBlocks: OrderBlock[];
  displacements: Displacement[];
  /** trend of the context timeframe's last closed bar; undefined without a context */
  context?: { timeframe: Timeframe; trend: Int8Array; known: Uint8Array };
  ema(period: number): number[];
  rsi(period: number): number[];
  session(i: number): string;
}
export const SWING_LOOKBACK = 3;
/** bars before anything is judged */
export const WARMUP = 50;

function structure(candles: Candle[]) {
  const n = candles.length;
  const swings = detectSwings(candles, SWING_LOOKBACK);
  const trend = new Int8Array(n);
  const swingLow = new Float64Array(n).fill(NaN);
  const swingHigh = new Float64Array(n).fill(NaN);
  const events: EventRef[] = [];
  const sweeps: SweepRef[] = [];
  let t: 1 | -1 | 0 = 0;
  let high: number | undefined;
  let low: number | undefined;
  let lastHigh = NaN;
  let lastLow = NaN;
  // swing points not yet traded through: resting liquidity
  let highs: number[] = [];
  let lows: number[] = [];
  let ptr = 0;
  for (let i = 0; i < n; i++) {
    while (ptr < swings.length && swings[ptr]!.index + SWING_LOOKBACK <= i) {
      const s = swings[ptr++]!;
      if (s.kind === "high") {
        high = lastHigh = s.price;
        highs = [...highs, s.price].slice(-6);
      } else {
        low = lastLow = s.price;
        lows = [...lows, s.price].slice(-6);
      }
    }
    const c = candles[i]!;
    const under = lows.filter((p) => c.low < p);
    if (under.length && under.some((p) => c.close > p))
      sweeps.push({ index: i, dir: 1, level: Math.min(...under.filter((p) => c.close > p)) });
    lows = lows.filter((p) => c.low >= p);
    const over = highs.filter((p) => c.high > p);
    if (over.length && over.some((p) => c.close < p))
      sweeps.push({ index: i, dir: -1, level: Math.max(...over.filter((p) => c.close < p)) });
    highs = highs.filter((p) => c.high <= p);
    if (high !== undefined && c.close > high) {
      events.push({ index: i, kind: t === -1 ? "CHoCH" : "BOS", dir: 1, level: high });
      t = 1;
      high = undefined;
    }
    if (low !== undefined && c.close < low) {
      events.push({ index: i, kind: t === 1 ? "CHoCH" : "BOS", dir: -1, level: low });
      t = -1;
      low = undefined;
    }
    trend[i] = t;
    swingHigh[i] = lastHigh;
    swingLow[i] = lastLow;
  }
  return { trend, swingLow, swingHigh, events, sweeps };
}

/** Wilder RSI, aligned with the closes. */
export function rsi(values: number[], period: number): number[] {
  const out = new Array<number>(values.length).fill(NaN);
  let up = 0;
  let down = 0;
  for (let i = 1; i < values.length; i++) {
    const d = values[i]! - values[i - 1]!;
    if (i <= period) {
      up += Math.max(d, 0) / period;
      down += Math.max(-d, 0) / period;
    } else {
      up = (up * (period - 1) + Math.max(d, 0)) / period;
      down = (down * (period - 1) + Math.max(-d, 0)) / period;
    }
    if (i >= period) out[i] = down === 0 ? (up === 0 ? 50 : 100) : 100 - 100 / (1 + up / down);
  }
  return out;
}

/** ATR without the warm-up back-fill, which would show a bar the average of later ones. */
function causalAtr(candles: Candle[], period = 14): number[] {
  const a = atrSeries(candles, period);
  let sum = 0;
  for (let i = 0; i < Math.min(period - 1, candles.length); i++) {
    const c = candles[i]!;
    sum += c.high - c.low;
    a[i] = sum / (i + 1) || 1e-9;
  }
  return a;
}

export function computeFeatures(
  candles: Candle[],
  timeframe: Timeframe,
  contextTimeframe?: Timeframe,
  contextCandles?: Candle[],
): Features {
  const n = candles.length;
  const atr = causalAtr(candles);
  const mean = sma(atr, 100);
  const s = structure(candles);
  const displacements = detectDisplacements(candles, atr, 1.5);
  const step = TIMEFRAME_SECONDS[timeframe];
  let context: Features["context"];
  if (contextTimeframe && TIMEFRAME_SECONDS[contextTimeframe] > step) {
    const trend = new Int8Array(n);
    const known = new Uint8Array(n);
    // the context's own bars when given, else built from this series
    const bars: Candle[] = [];
    const ends: number[] = [];
    if (contextCandles?.length) {
      contextCandles.forEach((c, i) => {
        bars.push(c);
        ends.push(contextCandles[i + 1]?.time ?? c.time + TIMEFRAME_SECONDS[contextTimeframe]);
      });
    } else {
      let cur: Candle | undefined;
      for (const c of candles) {
        const key = bucketStart(c.time, contextTimeframe);
        if (!cur || cur.time !== key) {
          if (cur) ends.push(key);
          cur = { time: key, open: c.open, high: c.high, low: c.low, close: c.close };
          bars.push(cur);
        } else {
          cur.high = Math.max(cur.high, c.high);
          cur.low = Math.min(cur.low, c.low);
          cur.close = c.close;
        }
      }
      if (cur) ends.push(cur.time + TIMEFRAME_SECONDS[contextTimeframe]);
    }
    const cs = structure(bars).trend;
    let k = -1;
    for (let i = 0; i < n; i++) {
      const closeTime = candles[i]!.time + step;
      while (k + 1 < bars.length && ends[k + 1]! <= closeTime) k++;
      if (k >= 10) {
        known[i] = 1;
        trend[i] = cs[k]!;
      }
    }
    context = { timeframe: contextTimeframe, trend, known };
  }
  const closes = candles.map((c) => c.close);
  const emas = new Map<number, number[]>();
  const rsis = new Map<number, number[]>();
  const sessions = new Map<number, string>();
  return {
    candles,
    timeframe,
    atr,
    atrRatio: atr.map((a, i) => (Number.isFinite(mean[i]) && mean[i]! > 0 ? a / mean[i]! : NaN)),
    ...s,
    fvgs: detectFVGs(candles, atr, 0.3),
    orderBlocks: detectOrderBlocks(candles, displacements),
    displacements,
    context,
    ema(p) {
      let v = emas.get(p);
      if (!v) emas.set(p, (v = ema(closes, p)));
      return v;
    },
    rsi(p) {
      let v = rsis.get(p);
      if (!v) rsis.set(p, (v = rsi(closes, p)));
      return v;
    },
    session(i) {
      const t = candles[i]!.time;
      let v = sessions.get(t);
      if (!v) sessions.set(t, (v = sessionOf(t * 1000)));
      return v;
    },
  };
}
