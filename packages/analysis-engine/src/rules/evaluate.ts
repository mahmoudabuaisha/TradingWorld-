import { describeCondition, type Condition, type StrategyRules } from "@tradingworld/shared";
import { WARMUP, type Features } from "./features.js";

/**
 * A condition is met, unmet, in conflict (the opposite holds) or unknown (the data to judge it is missing). Missing data
 * is never counted as a pass or a fail.
 */
export type CheckState = "met" | "unmet" | "conflict" | "nodata";
export interface Check {
  condition: Condition;
  label: { ar: string; en: string };
  state: CheckState;
  /** what was seen */
  value: string;
  /** s: when */
  time?: number;
  timeframe: string;
}

const lastWhere = <T extends { index: number }>(list: T[], i: number, from: number, ok: (x: T) => boolean): T | undefined => {
  for (let k = list.length - 1; k >= 0; k--) {
    const x = list[k]!;
    if (x.index > i) continue;
    if (x.index < from) return undefined;
    if (ok(x)) return x;
  }
  return undefined;
};

export function evaluateCondition(f: Features, i: number, c: Condition, dir: 1 | -1): Check {
  const label = describeCondition(c);
  const out = (state: CheckState, value: string, index?: number, timeframe: string = f.timeframe): Check => ({
    condition: c,
    label,
    state,
    value,
    time: index === undefined ? undefined : f.candles[index]?.time,
    timeframe,
  });
  if (i < WARMUP || i >= f.candles.length) return out("nodata", `${Math.min(i + 1, f.candles.length)} bars`);
  const want = ("side" in c && c.side === "against" ? -dir : dir) as 1 | -1;
  const signed = (v: number, value: string, index = i, tf?: string) =>
    v === 0 || Number.isNaN(v) ? out("nodata", value, index, tf) : out(Math.sign(v) === want ? "met" : "conflict", value, index, tf);
  const candle = f.candles[i]!;
  switch (c.kind) {
    case "trend": {
      if (c.frame === "base") return signed(f.trend[i]!, f.trend[i] === 1 ? "bullish" : f.trend[i] === -1 ? "bearish" : "neutral");
      if (!f.context || !f.context.known[i]) return out("nodata", "no context timeframe");
      const v = f.context.trend[i]!;
      return signed(v, v === 1 ? "bullish" : v === -1 ? "bearish" : "neutral", i, f.context.timeframe);
    }
    case "structure":
    case "sweep": {
      const list = c.kind === "structure" ? f.events.filter((e) => c.event === "any" || e.kind === c.event) : f.sweeps;
      const from = i - c.within + 1;
      const yes = lastWhere<{ index: number; dir: 1 | -1; level: number }>(list, i, from, (e) => e.dir === want);
      const no = lastWhere<{ index: number; dir: 1 | -1; level: number }>(list, i, from, (e) => e.dir === -want);
      if (yes && (!no || yes.index >= no.index)) return out("met", `${yes.level}`, yes.index);
      if (no) return out("conflict", `${no.level}`, no.index);
      return out("unmet", "—");
    }
    case "fvg":
    case "orderblock": {
      const items =
        c.kind === "fvg"
          ? f.fvgs.map((g) => ({
              known: g.index + 1,
              dir: g.direction === "bullish" ? 1 : -1,
              end: g.mitigatedIndex,
              top: g.top,
              bottom: g.bottom,
            }))
          : f.orderBlocks.map((g) => ({
              known: g.displacementIndex,
              dir: g.direction === "bullish" ? 1 : -1,
              end: g.mitigatedIndex,
              top: g.top,
              bottom: g.bottom,
            }));
      const alive = items.filter((g) => g.known <= i && g.known > i - c.within && (g.end === undefined || g.end > i));
      const yes = alive.filter((g) => g.dir === want).at(-1);
      if (yes) return out("met", `${yes.bottom} – ${yes.top}`, yes.known);
      const no = alive.filter((g) => g.dir === -want).at(-1);
      return no ? out("conflict", `${no.bottom} – ${no.top}`, no.known) : out("unmet", "—");
    }
    case "displacement": {
      const d = lastWhere(f.displacements, i, i - c.within + 1, () => true);
      if (!d) return out("unmet", "—");
      return signed(d.direction === "bullish" ? 1 : -1, `${d.bodyAtr.toFixed(1)}× ATR`, d.index);
    }
    case "breakout": {
      if (i < c.lookback) return out("nodata", `${i} bars`);
      let hi = -Infinity;
      let lo = Infinity;
      for (let k = i - c.lookback; k < i; k++) {
        hi = Math.max(hi, f.candles[k]!.high);
        lo = Math.min(lo, f.candles[k]!.low);
      }
      const v = candle.close > hi ? 1 : candle.close < lo ? -1 : 0;
      return v === 0 ? out("unmet", `${lo} – ${hi}`) : signed(v, `${v === 1 ? hi : lo}`);
    }
    case "ema": {
      if (i < c.period) return out("nodata", `${i + 1}/${c.period} bars`);
      const e = f.ema(c.period)[i]!;
      return signed(candle.close - e || 0, e.toPrecision(7));
    }
    case "cross": {
      if (i < c.slow + c.within) return out("nodata", `${i + 1}/${c.slow} bars`);
      const fast = f.ema(c.fast);
      const slow = f.ema(c.slow);
      for (let k = i; k > i - c.within; k--) {
        const now = Math.sign(fast[k]! - slow[k]!);
        const was = Math.sign(fast[k - 1]! - slow[k - 1]!);
        if (now !== 0 && now !== was) return signed(now, `EMA ${c.fast}/${c.slow}`, k);
      }
      return out("unmet", "—");
    }
    case "rsi": {
      const v = f.rsi(c.period)[i]!;
      if (Number.isNaN(v)) return out("nodata", "—");
      return out((c.op === "above" ? v > c.value : v < c.value) ? "met" : "unmet", v.toFixed(1), i);
    }
    case "volatility": {
      const v = f.atrRatio[i]!;
      if (Number.isNaN(v)) return out("nodata", "—");
      const state = v >= 1.3 ? "HIGH" : v <= 0.75 ? "LOW" : "NORMAL";
      return out(state === c.state ? "met" : "unmet", `${state} · ${v.toFixed(2)}×`, i);
    }
    case "session": {
      const s = f.session(i);
      return out((c.ids as string[]).includes(s) ? "met" : "unmet", s, i);
    }
  }
}

export interface RuleResult {
  dir: 1 | -1;
  checks: Check[];
  /** conditions that must be absent */
  blockers: Check[];
  met: number;
  total: number;
  /** every condition met, nothing forbidden present, nothing unknown */
  pass: boolean;
}
export function evaluateRules(f: Features, i: number, rules: StrategyRules, dir: 1 | -1): RuleResult {
  const checks = rules.all.map((c) => evaluateCondition(f, i, c, dir));
  const blockers = rules.none.map((c) => evaluateCondition(f, i, c, dir));
  const met = checks.filter((c) => c.state === "met").length;
  return {
    dir,
    checks,
    blockers,
    met,
    total: checks.length,
    pass: met === checks.length && blockers.every((b) => b.state !== "met" && b.state !== "nodata"),
  };
}
export const directionsOf = (r: StrategyRules): (1 | -1)[] => (r.direction === "both" ? [1, -1] : r.direction === "long" ? [1] : [-1]);

/** Backtests ask bar by bar: stop at the first failing condition. */
export function passes(f: Features, i: number, rules: StrategyRules, dir: 1 | -1): boolean {
  for (const c of rules.all) if (evaluateCondition(f, i, c, dir).state !== "met") return false;
  for (const c of rules.none) {
    const s = evaluateCondition(f, i, c, dir).state;
    if (s === "met" || s === "nodata") return false;
  }
  return true;
}
