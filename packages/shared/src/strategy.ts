import { z } from "zod";
import { TIMEFRAMES } from "./timeframes.js";

/**
 * The language strategies are written in: a list of measurable conditions. The confluence sheet, the market scanner,
 * the backtest, the strategy tester and the pattern search all read this one definition. `with` / `against` is relative
 * to the trade's direction, so one rule set covers long and short.
 */
const within = z.number().int().min(1).max(200);
const side = z.enum(["with", "against"]);
export const conditionSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("trend"), frame: z.enum(["base", "context"]), side }),
  z.object({ kind: z.literal("structure"), event: z.enum(["BOS", "CHoCH", "any"]), side, within }),
  z.object({ kind: z.literal("sweep"), side, within }),
  z.object({ kind: z.literal("fvg"), side, within }),
  z.object({ kind: z.literal("orderblock"), side, within }),
  z.object({ kind: z.literal("displacement"), side, within }),
  z.object({ kind: z.literal("breakout"), side, lookback: z.number().int().min(5).max(200) }),
  z.object({ kind: z.literal("ema"), period: z.number().int().min(2).max(400), side }),
  z.object({ kind: z.literal("cross"), fast: z.number().int().min(2).max(200), slow: z.number().int().min(3).max(400), side, within }),
  z.object({
    kind: z.literal("rsi"),
    period: z.number().int().min(2).max(100),
    op: z.enum(["above", "below"]),
    value: z.number().min(1).max(99),
  }),
  z.object({ kind: z.literal("volatility"), state: z.enum(["LOW", "NORMAL", "HIGH"]) }),
  z.object({
    kind: z.literal("session"),
    ids: z
      .array(z.enum(["sydney", "tokyo", "london", "newyork"]))
      .min(1)
      .max(4),
  }),
]);
export type Condition = z.infer<typeof conditionSchema>;
export type ConditionKind = Condition["kind"];

export const strategyRulesSchema = z.object({
  direction: z.enum(["long", "short", "both"]),
  contextTimeframe: z.enum(TIMEFRAMES).optional(),
  all: z.array(conditionSchema).min(1).max(12),
  /** any of these present = no trade */
  none: z.array(conditionSchema).max(6).default([]),
  exit: z.object({
    stop: z.object({ type: z.enum(["atr", "swing"]), value: z.number().min(0.1).max(20) }),
    targetR: z.number().min(0.2).max(20),
    maxBars: z.number().int().min(1).max(1000).default(100),
  }),
});
export type StrategyRules = z.infer<typeof strategyRulesSchema>;

export const costsSchema = z.object({
  /** price units */
  spread: z.number().min(0).max(1e6).default(0),
  slippage: z.number().min(0).max(1e6).default(0),
  /** R per trade is not known before the stop is; commission is given in price units too */
  commission: z.number().min(0).max(1e6).default(0),
});
export type TestCosts = z.infer<typeof costsSchema>;

const S = { with: { ar: "مع الاتجاه", en: "with the trade" }, against: { ar: "عكس الاتجاه", en: "against the trade" } };
const SESSION = { sydney: "سيدني", tokyo: "طوكيو", london: "لندن", newyork: "نيويورك" } as const;
export function describeCondition(c: Condition): { ar: string; en: string } {
  const bars = "within" in c ? { ar: `خلال آخر ${c.within} شمعة`, en: `in the last ${c.within} bars` } : undefined;
  switch (c.kind) {
    case "trend":
      return {
        ar: `انحياز ${c.frame === "base" ? "الفريم الحالي" : "فريم السياق"} ${S[c.side].ar}`,
        en: `${c.frame === "base" ? "This timeframe's" : "The context timeframe's"} bias is ${S[c.side].en}`,
      };
    case "structure":
      return {
        ar: `${c.event === "any" ? "كسر هيكل BOS أو CHoCH" : c.event} ${S[c.side].ar} ${bars!.ar}`,
        en: `${c.event === "any" ? "BOS or CHoCH" : c.event} ${S[c.side].en} ${bars!.en}`,
      };
    case "sweep":
      return {
        ar: `سحب سيولة يدعم الصفقة ${c.side === "with" ? "" : "عكسيًا "}${bars!.ar}`,
        en: `Liquidity sweep ${S[c.side].en} ${bars!.en}`,
      };
    case "fvg":
      return { ar: `فجوة FVG مفتوحة ${S[c.side].ar} ${bars!.ar}`, en: `Open FVG ${S[c.side].en} ${bars!.en}` };
    case "orderblock":
      return { ar: `Order Block غير ملموس ${S[c.side].ar} ${bars!.ar}`, en: `Untouched order block ${S[c.side].en} ${bars!.en}` };
    case "displacement":
      return { ar: `شمعة اندفاع ${S[c.side].ar} ${bars!.ar}`, en: `Displacement candle ${S[c.side].en} ${bars!.en}` };
    case "breakout":
      return {
        ar: `إغلاق خارج مدى آخر ${c.lookback} شمعة ${S[c.side].ar}`,
        en: `Close outside the last ${c.lookback} bars' range, ${S[c.side].en}`,
      };
    case "ema":
      return { ar: `السعر في جهة المتوسط EMA ${c.period} ${S[c.side].ar}`, en: `Price on the EMA ${c.period} side ${S[c.side].en}` };
    case "cross":
      return {
        ar: `تقاطع EMA ${c.fast}/${c.slow} ${S[c.side].ar} ${bars!.ar}`,
        en: `EMA ${c.fast}/${c.slow} cross ${S[c.side].en} ${bars!.en}`,
      };
    case "rsi":
      return { ar: `RSI ${c.period} ${c.op === "above" ? "أعلى من" : "أقل من"} ${c.value}`, en: `RSI ${c.period} ${c.op} ${c.value}` };
    case "volatility":
      return {
        ar: `التقلب ${{ LOW: "منخفض", NORMAL: "طبيعي", HIGH: "مرتفع" }[c.state]}`,
        en: `Volatility is ${c.state.toLowerCase()}`,
      };
    case "session":
      return { ar: `جلسة ${c.ids.map((s) => SESSION[s]).join(" أو ")}`, en: `Session: ${c.ids.join(" or ")}` };
  }
}
export const CONDITION_NAMES: Record<ConditionKind, { ar: string; en: string }> = {
  trend: { ar: "الاتجاه (الانحياز)", en: "Trend (bias)" },
  structure: { ar: "كسر الهيكل", en: "Structure break" },
  sweep: { ar: "سحب السيولة", en: "Liquidity sweep" },
  fvg: { ar: "فجوة القيمة العادلة", en: "Fair value gap" },
  orderblock: { ar: "كتلة الأوامر", en: "Order block" },
  displacement: { ar: "الاندفاع", en: "Displacement" },
  breakout: { ar: "اختراق المدى", en: "Range breakout" },
  ema: { ar: "المتوسط المتحرك", en: "Moving average" },
  cross: { ar: "تقاطع المتوسطات", en: "Moving-average cross" },
  rsi: { ar: "مؤشر القوة RSI", en: "RSI" },
  volatility: { ar: "التقلب", en: "Volatility" },
  session: { ar: "الجلسة", en: "Session" },
};
export const DEFAULT_CONDITION: { [K in ConditionKind]: Extract<Condition, { kind: K }> } = {
  trend: { kind: "trend", frame: "context", side: "with" },
  structure: { kind: "structure", event: "any", side: "with", within: 10 },
  sweep: { kind: "sweep", side: "with", within: 10 },
  fvg: { kind: "fvg", side: "with", within: 20 },
  orderblock: { kind: "orderblock", side: "with", within: 30 },
  displacement: { kind: "displacement", side: "with", within: 5 },
  breakout: { kind: "breakout", side: "with", lookback: 20 },
  ema: { kind: "ema", period: 50, side: "with" },
  cross: { kind: "cross", fast: 9, slow: 21, side: "with", within: 3 },
  rsi: { kind: "rsi", period: 14, op: "above", value: 50 },
  volatility: { kind: "volatility", state: "NORMAL" },
  session: { kind: "session", ids: ["london", "newyork"] },
};
