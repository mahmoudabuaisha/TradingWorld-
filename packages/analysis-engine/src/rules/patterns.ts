import { round, type StrategyRules, type Timeframe } from "@tradingworld/shared";
import type { Candle } from "../types.js";
import { computeFeatures, WARMUP } from "./features.js";
import { directionsOf, passes } from "./evaluate.js";

/**
 * Two honest ways to ask "where did this happen before": the same measurable conditions, or the same shape. A shape is
 * compared by the correlation of its closes after removing level and size, so 0.95 means the lines rise and fall
 * together, not that the outcome will be the same.
 */
export interface PatternMatch {
  start: number;
  end: number;
  /** 0..1 for a shape; 1 for rules (the definition holds or it does not) */
  similarity: number;
  dir?: 1 | -1;
  /** what followed over `ahead` bars, in ATR of that moment; undefined when history ends first */
  after?: { move: number; up: number; down: number };
}
const pearson = (a: number[], b: number[]): number => {
  const n = a.length;
  const ma = a.reduce((s, x) => s + x, 0) / n;
  const mb = b.reduce((s, x) => s + x, 0) / n;
  let ab = 0;
  let aa = 0;
  let bb = 0;
  for (let i = 0; i < n; i++) {
    const x = a[i]! - ma;
    const y = b[i]! - mb;
    ab += x * y;
    aa += x * x;
    bb += y * y;
  }
  return aa > 0 && bb > 0 ? ab / Math.sqrt(aa * bb) : 0;
};
function after(candles: Candle[], atr: number[], i: number, ahead: number): PatternMatch["after"] {
  if (i + ahead >= candles.length) return undefined;
  const c = candles[i]!.close;
  const a = atr[i] || 1;
  let hi = -Infinity;
  let lo = Infinity;
  for (let k = i + 1; k <= i + ahead; k++) {
    hi = Math.max(hi, candles[k]!.high);
    lo = Math.min(lo, candles[k]!.low);
  }
  return { move: round((candles[i + ahead]!.close - c) / a, 2), up: round((hi - c) / a, 2), down: round((c - lo) / a, 2) };
}

export function searchShape(
  candles: Candle[],
  timeframe: Timeframe,
  shape: number[],
  opts: { min?: number; limit?: number; ahead?: number; exclude?: { from: number; to: number } } = {},
): PatternMatch[] {
  const m = shape.length;
  if (m < 8 || candles.length < m + WARMUP) return [];
  const f = computeFeatures(candles, timeframe);
  const closes = candles.map((c) => c.close);
  const found: { i: number; s: number }[] = [];
  for (let i = m - 1; i < closes.length; i++) {
    const from = candles[i - m + 1]!.time;
    const to = candles[i]!.time;
    if (opts.exclude && from <= opts.exclude.to && to >= opts.exclude.from) continue;
    const s = pearson(shape, closes.slice(i - m + 1, i + 1));
    if (s >= (opts.min ?? 0.85)) found.push({ i, s });
  }
  found.sort((a, b) => b.s - a.s);
  const out: PatternMatch[] = [];
  const taken: number[] = [];
  for (const { i, s } of found) {
    if (taken.some((t) => Math.abs(t - i) < m)) continue;
    taken.push(i);
    out.push({
      start: candles[i - m + 1]!.time,
      end: candles[i]!.time,
      similarity: round(s, 4),
      after: after(candles, f.atr, i, opts.ahead ?? 20),
    });
    if (out.length >= (opts.limit ?? 30)) break;
  }
  return out;
}

export function searchRules(
  candles: Candle[],
  timeframe: Timeframe,
  rules: StrategyRules,
  opts: { limit?: number; ahead?: number; contextCandles?: Candle[] } = {},
): PatternMatch[] {
  const f = computeFeatures(candles, timeframe, rules.contextTimeframe, opts.contextCandles);
  const out: PatternMatch[] = [];
  for (const dir of directionsOf(rules)) {
    let was = false;
    for (let i = WARMUP; i < candles.length; i++) {
      const now = passes(f, i, rules, dir);
      // one case per stretch, at the bar it began
      if (now && !was)
        out.push({
          start: candles[Math.max(0, i - 30)]!.time,
          end: candles[i]!.time,
          similarity: 1,
          dir,
          after: after(candles, f.atr, i, opts.ahead ?? 20),
        });
      was = now;
    }
  }
  return out.sort((a, b) => b.end - a.end).slice(0, opts.limit ?? 100);
}

/** Correlation of returns over the bars both series have. Undefined under 30 shared bars. */
export function correlation(a: Candle[], b: Candle[]): { value: number; n: number } | undefined {
  const bt = new Map(b.map((c) => [c.time, c.close]));
  const shared = a.filter((c) => bt.has(c.time));
  const x: number[] = [];
  const y: number[] = [];
  for (let i = 1; i < shared.length; i++) {
    const p = shared[i - 1]!;
    const q = shared[i]!;
    x.push(Math.log(q.close / p.close));
    y.push(Math.log(bt.get(q.time)! / bt.get(p.time)!));
  }
  if (x.length < 30) return undefined;
  return { value: round(pearson(x, y), 3), n: x.length };
}
