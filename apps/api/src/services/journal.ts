import {
  computePerformance,
  findInstrument,
  quoteToAccount,
  realizedR,
  round,
  sessionOf,
  tradingSpec,
  type ClosedTrade,
  type Performance,
} from "@tradingworld/shared";
import type { JournalTrade } from "../repositories/memory.js";

/** One record of trades, one set of sums. `computeTrade` is the only place a trade's money and R are worked out. */
export function computeTrade(
  t: Omit<JournalTrade, "id" | "createdAt" | "rMultiple" | "status"> & { status?: JournalTrade["status"] },
): Pick<JournalTrade, "rMultiple" | "gross" | "fees" | "net" | "status" | "exitPrice" | "closedAt"> {
  const exits = t.meta.exits ?? [];
  const exited = exits.reduce((s, e) => s + e.size, 0);
  const full = t.exitPrice !== undefined || (exited > 0 && exited >= t.size - 1e-9);
  const average = exited ? exits.reduce((s, e) => s + e.price * e.size, 0) / exited : undefined;
  const exitPrice = t.exitPrice ?? (full ? round(average!, 6) : undefined);
  const status = t.status === "cancelled" || (t.status === "planned" && !full) ? t.status : full ? "closed" : "open";
  if (status !== "closed" || exitPrice === undefined)
    return { status, exitPrice: undefined, closedAt: undefined, rMultiple: undefined, gross: t.gross, fees: t.fees, net: undefined };
  const i = findInstrument(t.symbol);
  let gross = t.gross;
  if (gross === undefined && i && t.currency) {
    const spec = tradingSpec(i);
    const conv = quoteToAccount(spec, t.currency, exitPrice);
    // no rate, no money: R still says how it went
    if (conv !== undefined) gross = round((exitPrice - t.entry) * (t.direction === "long" ? 1 : -1) * t.size * spec.contractSize * conv, 2);
  }
  const net = gross === undefined ? undefined : round(gross - (t.fees ?? 0), 2);
  const r = net !== undefined && t.riskAmount ? round(net / t.riskAmount, 2) : realizedR(t.entry, t.stopLoss, exitPrice, t.direction);
  return {
    status,
    exitPrice,
    closedAt: t.closedAt ?? exits.at(-1)?.at ?? Math.floor(Date.now() / 1000),
    rMultiple: r,
    gross,
    fees: t.fees,
    net,
  };
}

export interface TradeFilter {
  mode: JournalTrade["mode"];
  accountId?: string;
  from?: number;
  to?: number;
  symbol?: string;
  strategy?: string;
  session?: string;
  timeframe?: string;
}
export function filterTrades(trades: JournalTrade[], f: TradeFilter): JournalTrade[] {
  return trades.filter(
    (t) =>
      t.mode === f.mode &&
      (!f.accountId || t.accountId === f.accountId) &&
      (f.from === undefined || (t.closedAt ?? t.openedAt) >= f.from) &&
      (f.to === undefined || (t.closedAt ?? t.openedAt) < f.to) &&
      (!f.symbol || t.symbol === f.symbol) &&
      (!f.strategy || t.strategy === f.strategy) &&
      (!f.session || sessionOfTrade(t) === f.session) &&
      (!f.timeframe || t.timeframe === f.timeframe),
  );
}
const sessionOfTrade = (t: JournalTrade) => t.meta.session ?? sessionOf(t.openedAt * 1000);

export function toClosed(t: JournalTrade): ClosedTrade {
  const spec = findInstrument(t.symbol);
  const actual = t.riskAmount;
  return {
    id: t.id,
    symbol: t.symbol,
    openedAt: t.openedAt,
    closedAt: t.closedAt ?? t.openedAt,
    net: t.net,
    gross: t.gross,
    fees: t.fees,
    r: t.rMultiple,
    strategy: t.strategy,
    setup: t.setup,
    session: spec ? sessionOfTrade(t) : undefined,
    timeframe: t.timeframe,
    followedPlan: t.meta.followedPlan,
    actualRisk: actual,
    mistakes: t.meta.mistakes,
  };
}
export const performanceOf = (trades: JournalTrade[], startBalance?: number): Performance =>
  computePerformance(trades.filter((t) => t.status === "closed").map(toClosed), { startBalance });

const cell = (v: unknown): string => {
  const s = v === undefined || v === null ? "" : String(v);
  // a leading = + - @ would run as a formula in a spreadsheet
  const safe = /^[=+@\t\r]/.test(s) || (s.startsWith("-") && Number.isNaN(Number(s))) ? `'${s}` : s;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};
const CSV: [string, (t: JournalTrade) => unknown][] = [
  ["id", (t) => t.id],
  ["mode", (t) => t.mode],
  ["status", (t) => t.status],
  ["symbol", (t) => t.symbol],
  ["direction", (t) => t.direction],
  ["timeframe", (t) => t.timeframe],
  ["opened_utc", (t) => new Date(t.openedAt * 1000).toISOString()],
  ["closed_utc", (t) => (t.closedAt ? new Date(t.closedAt * 1000).toISOString() : "")],
  ["entry", (t) => t.entry],
  ["stop", (t) => t.stopLoss],
  ["target", (t) => t.takeProfit],
  ["exit", (t) => t.exitPrice],
  ["size", (t) => t.size],
  ["currency", (t) => t.currency],
  ["risk", (t) => t.riskAmount],
  ["gross", (t) => t.gross],
  ["fees", (t) => t.fees],
  ["net", (t) => t.net],
  ["r", (t) => t.rMultiple],
  ["strategy", (t) => t.strategy],
  ["setup", (t) => t.setup],
  ["followed_plan", (t) => t.meta.followedPlan],
  ["mistakes", (t) => t.meta.mistakes?.join("; ")],
  ["reason", (t) => t.reason],
  ["emotion", (t) => t.emotion],
  ["notes", (t) => t.notes],
];
export const toCsv = (trades: JournalTrade[]): string =>
  "\uFEFF" + [CSV.map(([h]) => h).join(","), ...trades.map((t) => CSV.map(([, f]) => cell(f(t))).join(","))].join("\r\n");
