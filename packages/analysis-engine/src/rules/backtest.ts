import { computePerformance, round, type Performance, type StrategyRules, type TestCosts, type Timeframe } from "@tradingworld/shared";
import type { Candle } from "../types.js";
import { ENGINE_VERSION } from "../version.js";
import { computeFeatures, WARMUP, type Features } from "./features.js";
import { directionsOf, passes } from "./evaluate.js";

/**
 * Trades of a rule set over history. The decision is taken at a bar's close and filled at the next bar's open; one
 * position at a time; the stop is assumed before the target inside one bar; a gap past the stop fills at the open.
 * The same candles, rules and costs always give the same result: `dataHash` says whether the candles are the same.
 */
export interface TestTrade {
  /** s: the bar whose close decided */
  signalAt: number;
  openedAt: number;
  closedAt: number;
  dir: 1 | -1;
  entry: number;
  stop: number;
  target: number;
  exit: number;
  reason: "stop" | "target" | "time" | "end";
  /** after costs */
  r: number;
  mfeR: number;
  maeR: number;
  bars: number;
  session: string;
  sample: "in" | "out";
}
export interface BacktestResult {
  engineVersion: string;
  dataHash: string;
  bars: number;
  from: number;
  to: number;
  /** bars where the rules held, taken or not */
  signals: number;
  trades: TestTrade[];
  all: Performance;
  inSample?: Performance;
  outOfSample?: Performance;
  splitAt?: number;
  costR: number;
  warnings: ("SMALL_SAMPLE" | "NO_COSTS" | "NO_TRADES" | "OUT_OF_SAMPLE_WORSE" | "SHORT_HISTORY")[];
}

export function hashCandles(candles: Candle[]): string {
  let a = 0x811c9dc5;
  let b = 0x1000193;
  for (const c of candles)
    for (const v of [c.time, c.open, c.high, c.low, c.close]) {
      const n = Math.round(v * 1e5) % 4294967291;
      a = Math.imul(a ^ n, 16777619) >>> 0;
      b = Math.imul(b + n, 2246822519) >>> 0;
    }
  return a.toString(16).padStart(8, "0") + b.toString(16).padStart(8, "0");
}

export function backtestRules(
  candles: Candle[],
  timeframe: Timeframe,
  rules: StrategyRules,
  costs: TestCosts,
  opts: { split?: number; features?: Features; contextCandles?: Candle[]; onProgress?: (done: number) => boolean | void } = {},
): BacktestResult {
  const f = opts.features ?? computeFeatures(candles, timeframe, rules.contextTimeframe, opts.contextCandles);
  const n = candles.length;
  const splitIndex = opts.split ? Math.floor(n * (1 - opts.split)) : n;
  const trades: TestTrade[] = [];
  let signals = 0;
  let costSum = 0;
  let busyUntil = -1;
  const dirs = directionsOf(rules);
  for (let i = WARMUP; i < n - 1; i++) {
    if (opts.onProgress && i % 500 === 0 && opts.onProgress(i / n) === false) break;
    const dir = dirs.find((d) => passes(f, i, rules, d));
    if (dir === undefined) continue;
    signals++;
    if (i < busyUntil) continue;
    const half = costs.spread / 2 + costs.slippage;
    const open = candles[i + 1]!;
    const entry = open.open + dir * half;
    const atr = f.atr[i]!;
    const swing = dir === 1 ? f.swingLow[i]! : f.swingHigh[i]!;
    const stop =
      rules.exit.stop.type === "atr" ? entry - dir * atr * rules.exit.stop.value : swing - dir * atr * rules.exit.stop.value * 0.1;
    const risk = (entry - stop) * dir;
    // no swing yet, or the open jumped past it: this is not a trade the rules describe
    if (!(risk > atr * 0.05)) continue;
    const target = entry + dir * risk * rules.exit.targetR;
    let exit = NaN;
    let reason: TestTrade["reason"] = "end";
    let j = i + 1;
    let best = 0;
    let worst = 0;
    for (; j < n; j++) {
      const c = candles[j]!;
      const adverse = dir === 1 ? c.low : c.high;
      const good = dir === 1 ? c.high : c.low;
      if ((adverse - stop) * dir <= 0) {
        const gapped = j > i + 1 && (stop - c.open) * dir > 0;
        exit = (gapped ? c.open : stop) - dir * costs.slippage;
        worst = Math.max(worst, ((entry - (gapped ? c.open : stop)) * dir) / risk);
        reason = "stop";
        break;
      }
      worst = Math.max(worst, ((entry - adverse) * dir) / risk);
      best = Math.max(best, ((good - entry) * dir) / risk);
      if ((good - target) * dir >= 0) {
        exit = target;
        best = Math.max(best, rules.exit.targetR);
        reason = "target";
        break;
      }
      if (j - i >= rules.exit.maxBars) {
        exit = c.close - dir * half;
        reason = "time";
        break;
      }
    }
    if (j >= n) {
      j = n - 1;
      exit = candles[j]!.close - dir * half;
    }
    const cost = (costs.commission + (reason === "target" ? 0 : costs.slippage)) / risk + half / risk;
    costSum += cost;
    trades.push({
      signalAt: candles[i]!.time,
      openedAt: open.time,
      closedAt: candles[j]!.time,
      dir,
      entry: round(entry, 6),
      stop: round(stop, 6),
      target: round(target, 6),
      exit: round(exit, 6),
      reason,
      r: round(((exit - entry) * dir - costs.commission) / risk, 3),
      mfeR: round(best, 2),
      maeR: round(worst, 2),
      bars: j - i,
      session: f.session(i),
      sample: i < splitIndex ? "in" : "out",
    });
    busyUntil = j;
  }
  const stat = (ts: TestTrade[]) =>
    computePerformance(
      ts.map((t, k) => ({
        id: String(k),
        symbol: t.dir === 1 ? "long" : "short",
        openedAt: t.openedAt,
        closedAt: t.closedAt,
        r: t.r,
        session: t.session,
      })),
    );
  const all = stat(trades);
  const split = opts.split
    ? { inSample: stat(trades.filter((t) => t.sample === "in")), outOfSample: stat(trades.filter((t) => t.sample === "out")) }
    : {};
  const warnings: BacktestResult["warnings"] = [];
  if (!trades.length) warnings.push("NO_TRADES");
  else if (all.smallSample) warnings.push("SMALL_SAMPLE");
  if (!costs.spread && !costs.commission && !costs.slippage) warnings.push("NO_COSTS");
  if (n < 500) warnings.push("SHORT_HISTORY");
  if (
    split.inSample?.expectancyR &&
    (split.outOfSample?.expectancyR ?? 0) < split.inSample.expectancyR * 0.5 &&
    split.inSample.expectancyR > 0
  )
    warnings.push("OUT_OF_SAMPLE_WORSE");
  return {
    engineVersion: ENGINE_VERSION,
    dataHash: hashCandles(candles),
    bars: n,
    from: candles[0]?.time ?? 0,
    to: candles[n - 1]?.time ?? 0,
    signals,
    trades,
    all,
    ...split,
    splitAt: opts.split ? candles[splitIndex]?.time : undefined,
    costR: trades.length ? round(costSum / trades.length, 3) : 0,
    warnings,
  };
}

export const TEST_WARNINGS: Record<BacktestResult["warnings"][number], { ar: string; en: string }> = {
  SMALL_SAMPLE: { ar: "العينة أقل من 20 صفقة: لا تبنِ عليها حكمًا.", en: "Fewer than 20 trades: too few to judge." },
  NO_COSTS: {
    ar: "الاختبار بلا سبريد أو عمولة أو انزلاق: النتيجة أفضل من الواقع.",
    en: "No spread, commission or slippage: the result is better than reality.",
  },
  NO_TRADES: { ar: "لم تتحقق الشروط في هذه الفترة.", en: "The conditions were never met in this period." },
  OUT_OF_SAMPLE_WORSE: {
    ar: "الأداء خارج العينة أضعف بكثير: احتمال تفصيل الشروط على البيانات.",
    en: "Much weaker out of sample: the rules may be fitted to the data.",
  },
  SHORT_HISTORY: { ar: "التاريخ المختبَر قصير.", en: "The history tested is short." },
};
