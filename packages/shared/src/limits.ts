/** Where a user's own risk limits were crossed, read back from their trades. One rule set, one place that judges it. */
export interface RiskLimits {
  perTradePercent?: number;
  perDayPercent?: number;
  maxDailyLoss?: number;
  maxTrades?: number;
  maxConsecutiveLosses?: number;
}
export interface LimitTrade {
  id: string;
  /** s */
  openedAt: number;
  closedAt?: number;
  net?: number;
  riskAmount?: number;
  status?: string;
}
export type BreachKind = "perTrade" | "perDay" | "dailyLoss" | "trades" | "streak";
export interface Breach {
  kind: BreachKind;
  /** s */
  at: number;
  day: string;
  value: number;
  limit: number;
  tradeId?: string;
}
export const BREACH_WORDS: Record<BreachKind, { ar: string; en: string }> = {
  perTrade: { ar: "مخاطرة صفقة فوق الحد", en: "Risk on one trade over the limit" },
  perDay: { ar: "مخاطرة اليوم فوق الحد", en: "Risk for the day over the limit" },
  dailyLoss: { ar: "خسارة اليوم فوق الحد", en: "Daily loss over the limit" },
  trades: { ar: "عدد صفقات فوق الحد", en: "Too many trades in a day" },
  streak: { ar: "تداول بعد خسائر متتالية", en: "Trading on after a losing streak" },
};
/** `balance` turns amounts into percent; without it the percent limits are not judged. Each limit counts once a day. */
export function riskBreaches(trades: LimitTrade[], limits: RiskLimits, dayOf: (s: number) => string, balance?: number): Breach[] {
  const out: Breach[] = [];
  const list = trades.filter((t) => t.status !== "planned" && t.status !== "cancelled").sort((a, b) => a.openedAt - b.openedAt);
  const days = new Map<string, { n: number; risk: number; hit: Set<BreachKind> }>();
  const add = (kind: BreachKind, at: number, value: number, limit: number, tradeId: string) => {
    const day = dayOf(at);
    const d = days.get(day) ?? { n: 0, risk: 0, hit: new Set<BreachKind>() };
    days.set(day, d);
    if (kind !== "perTrade" && d.hit.has(kind)) return;
    d.hit.add(kind);
    out.push({ kind, at, day, value, limit, tradeId });
  };
  for (const t of list) {
    const day = dayOf(t.openedAt);
    const d = days.get(day) ?? { n: 0, risk: 0, hit: new Set<BreachKind>() };
    days.set(day, d);
    d.n++;
    if (limits.maxTrades && d.n > limits.maxTrades) add("trades", t.openedAt, d.n, limits.maxTrades, t.id);
    if (balance && t.riskAmount) {
      const pct = (t.riskAmount / balance) * 100;
      d.risk += pct;
      if (limits.perTradePercent && pct > limits.perTradePercent + 0.005) add("perTrade", t.openedAt, pct, limits.perTradePercent, t.id);
      if (limits.perDayPercent && d.risk > limits.perDayPercent + 0.005) add("perDay", t.openedAt, d.risk, limits.perDayPercent, t.id);
    }
  }
  const closed = list.filter((t) => t.closedAt && t.net !== undefined).sort((a, b) => a.closedAt! - b.closedAt!);
  const loss = new Map<string, number>();
  for (const t of closed) {
    const day = dayOf(t.closedAt!);
    const sum = (loss.get(day) ?? 0) + t.net!;
    loss.set(day, sum);
    if (limits.maxDailyLoss && -sum > limits.maxDailyLoss) add("dailyLoss", t.closedAt!, -sum, limits.maxDailyLoss, t.id);
  }
  if (limits.maxConsecutiveLosses)
    for (const t of list) {
      // losses already known when this trade was opened, on the same day
      let run = 0;
      for (const c of closed) {
        if (c.closedAt! > t.openedAt || dayOf(c.closedAt!) !== dayOf(t.openedAt)) continue;
        run = c.net! < 0 ? run + 1 : 0;
      }
      if (run >= limits.maxConsecutiveLosses) add("streak", t.openedAt, run, limits.maxConsecutiveLosses, t.id);
    }
  return out.sort((a, b) => b.at - a.at);
}
