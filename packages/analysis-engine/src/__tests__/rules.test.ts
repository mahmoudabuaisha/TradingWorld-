import { describe, expect, it } from "vitest";
import { strategyRulesSchema, type Condition, type StrategyRules } from "@tradingworld/shared";
import {
  aggregate,
  analyze,
  backtestRules,
  computeFeatures,
  correlation,
  drawingPlan,
  evaluateCondition,
  evaluateRules,
  reviewDrawings,
  searchRules,
  searchShape,
  type Candle,
} from "../index.js";

const make = (n: number, seed: string): Candle[] => {
  // a deterministic walk with trends and wicks
  let s = [...seed].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
  const rnd = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
  const out: Candle[] = [];
  let p = 2000;
  for (let i = 0; i < n; i++) {
    const o = p;
    p += Math.sin(i / 40) * 0.9 + (rnd() - 0.5) * 6;
    out.push({ time: 1_767_571_200 + i * 900, open: o, close: p, high: Math.max(o, p) + rnd() * 2.5, low: Math.min(o, p) - rnd() * 2.5 });
  }
  return out;
};
const candles = make(1500, "a");
const all: Condition[] = [
  { kind: "trend", frame: "base", side: "with" },
  { kind: "trend", frame: "context", side: "with" },
  { kind: "structure", event: "any", side: "with", within: 10 },
  { kind: "sweep", side: "with", within: 10 },
  { kind: "fvg", side: "with", within: 30 },
  { kind: "orderblock", side: "with", within: 40 },
  { kind: "displacement", side: "with", within: 10 },
  { kind: "breakout", side: "with", lookback: 20 },
  { kind: "ema", period: 50, side: "with" },
  { kind: "cross", fast: 9, slow: 21, side: "with", within: 5 },
  { kind: "rsi", period: 14, op: "above", value: 50 },
  { kind: "volatility", state: "NORMAL" },
  { kind: "session", ids: ["london"] },
];
const rules = (over: Partial<StrategyRules> = {}): StrategyRules =>
  strategyRulesSchema.parse({
    direction: "both",
    contextTimeframe: "4h",
    all: [
      { kind: "ema", period: 50, side: "with" },
      { kind: "structure", event: "any", side: "with", within: 3 },
    ],
    exit: { stop: { type: "atr", value: 1.5 }, targetR: 2, maxBars: 60 },
    ...over,
  });
const free = { spread: 0, slippage: 0, commission: 0 };

describe("no look-ahead", () => {
  it("every condition at bar i is the same whether or not later bars exist", () => {
    const full = computeFeatures(candles, "15m", "4h");
    for (const i of [120, 333, 512, 777, 901, 1203, 1498]) {
      const cut = computeFeatures(candles.slice(0, i + 1), "15m", "4h");
      for (const c of all)
        for (const d of [1, -1] as const)
          expect(evaluateCondition(full, i, c, d), `${c.kind} @${i}`).toEqual(evaluateCondition(cut, i, c, d));
    }
  });
  it("trades closed before a cut are the same when later bars are removed", () => {
    const a = backtestRules(candles, "15m", rules(), free).trades;
    const cut = 1000;
    const b = backtestRules(candles.slice(0, cut), "15m", rules(), free).trades.filter((t) => t.reason !== "end");
    expect(b.length).toBeGreaterThan(5);
    expect(a.slice(0, b.length)).toEqual(b);
  });
});

describe("backtest", () => {
  it("the same data and version give the same result; other data have another fingerprint", () => {
    expect(backtestRules(candles, "15m", rules(), free)).toEqual(backtestRules(candles, "15m", rules(), free));
    expect(backtestRules(make(1500, "b"), "15m", rules(), free).dataHash).not.toBe(backtestRules(candles, "15m", rules(), free).dataHash);
  });
  it("costs only ever make it worse, and are reported", () => {
    const a = backtestRules(candles, "15m", rules(), free);
    const b = backtestRules(candles, "15m", rules(), { spread: 0.6, slippage: 0.2, commission: 0.1 });
    expect(b.all.totalR!).toBeLessThan(a.all.totalR!);
    expect(b.costR).toBeGreaterThan(0);
    expect(a.warnings).toContain("NO_COSTS");
  });
  it("a known series gives a known trade: breakout, next open, target", () => {
    const flat: Candle[] = Array.from({ length: 80 }, (_, i) => ({ time: i * 900, open: 100, high: 101, low: 99, close: 100 }));
    flat.push({ time: 80 * 900, open: 100, high: 103.2, low: 100, close: 103 });
    for (let i = 81; i < 90; i++)
      flat.push({ time: i * 900, open: 103 + (i - 81), high: 104.5 + (i - 81), low: 102.9 + (i - 81), close: 104 + (i - 81) });
    const r = backtestRules(
      flat,
      "15m",
      rules({
        direction: "long",
        all: [{ kind: "breakout", side: "with", lookback: 20 }],
        exit: { stop: { type: "atr", value: 1 }, targetR: 1, maxBars: 50 },
      }),
      free,
    );
    expect(r.trades[0]).toMatchObject({ signalAt: 80 * 900, openedAt: 81 * 900, entry: 103, reason: "target", r: 1 });
  });
  it("splits in and out of sample", () => {
    const r = backtestRules(candles, "15m", rules(), free, { split: 0.3 });
    expect(r.inSample!.n + r.outOfSample!.n).toBe(r.all.n);
    expect(r.trades.filter((t) => t.sample === "out").every((t) => t.signalAt >= r.splitAt!)).toBe(true);
  });
});

describe("conditions and confluence", () => {
  it("a missing source is 'no data', never a pass or a fail", () => {
    const f = computeFeatures(candles, "15m");
    const r = evaluateRules(f, 1400, rules({ all: [{ kind: "trend", frame: "context", side: "with" }] }), 1);
    expect(r.checks[0]!.state).toBe("nodata");
    expect(r.pass).toBe(false);
    expect(evaluateCondition(f, 10, { kind: "ema", period: 50, side: "with" }, 1).state).toBe("nodata");
  });
  it("the opposite evidence is a conflict", () => {
    const f = computeFeatures(candles, "15m");
    const long = evaluateCondition(f, 1400, { kind: "ema", period: 50, side: "with" }, 1).state;
    const short = evaluateCondition(f, 1400, { kind: "ema", period: 50, side: "with" }, -1).state;
    expect([long, short].sort()).toEqual(["conflict", "met"]);
  });
});

describe("pattern search and correlation", () => {
  it("finds a planted copy of a shape at another price and size", () => {
    const shape = candles.slice(200, 240).map((c) => c.close);
    const planted = make(1500, "z").map((c) => ({ ...c }));
    shape.forEach((v, k) => {
      const x = 50 + (v - shape[0]!) * 0.1;
      planted[700 + k] = { ...planted[700 + k]!, open: x, close: x, high: x + 0.1, low: x - 0.1 };
    });
    const m = searchShape(planted, "15m", shape, { min: 0.9 });
    expect(m[0]).toMatchObject({ start: planted[700]!.time, end: planted[739]!.time });
    expect(m[0]!.similarity).toBeGreaterThan(0.999);
  });
  it("rules mode lists each stretch once", () => {
    const m = searchRules(candles, "15m", rules({ direction: "long" }));
    expect(m.length).toBeGreaterThan(3);
    expect(new Set(m.map((x) => x.end)).size).toBe(m.length);
  });
  it("correlation: itself 1, its mirror about −1, too little data undefined", () => {
    expect(correlation(candles, candles)!.value).toBe(1);
    const mirror = candles.map((c) => ({ ...c, close: 4_000_000 / c.close }));
    expect(correlation(candles, mirror)!.value).toBeLessThan(-0.99);
    expect(correlation(candles.slice(0, 20), candles)).toBeUndefined();
  });
});

describe("the assistant's drawing layer", () => {
  const base = candles;
  const r = analyze({ symbol: "XAUUSD", timeframe: "15m", candles: base, htfCandles: { "4h": aggregate(base, "4h") } });
  it("every step has a reason and stays off when candles are missing", () => {
    const steps = drawingPlan(r, 2);
    expect(steps.length).toBeGreaterThan(2);
    for (const s of steps) expect(s.explain.ar.length).toBeGreaterThan(10);
    expect(drawingPlan(analyze({ symbol: "XAUUSD", timeframe: "15m", candles: base.slice(0, 60) }), 2)).toEqual([]);
  });
  it("reviews the user's drawings without touching them", () => {
    const mine = [
      { id: "1", kind: "hline", points: [{ time: r.lastCandleTime, price: r.keyLevels[0]!.price }] },
      { id: "2", kind: "hline", points: [{ time: r.lastCandleTime, price: r.lastPrice * 2 }] },
    ];
    const before = JSON.stringify(mine);
    expect(reviewDrawings(r, mine, 2).map((n) => n.tone)).toEqual(["ok", "check"]);
    expect(JSON.stringify(mine)).toBe(before);
  });
});
