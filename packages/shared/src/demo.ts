import { round } from "./calculators.js";
import { quoteToAccount, type TradeSide, type TradingSpec } from "./risk.js";

/**
 * The demo-account engine: virtual money, no broker, no real order ever. Pure functions over plain objects; the API
 * stores the results. One set of rules for the order ticket, the chart, the trade tracker and the statistics.
 *
 * Fill model, stated to the user:
 * - a market order fills at the last price plus half the spread and the slippage, against the trader;
 * - a pending order fills when a bar trades through it; if the market gapped past it, at the bar's open;
 * - inside one bar that touches both the stop and a target, the stop is assumed first;
 * - a stop fills at its price plus slippage, or at the open when the market gapped past it.
 */
export type DemoOrderType = "market" | "limit" | "stop";
export type DemoStatus = "draft" | "pending" | "open" | "partial" | "closed" | "cancelled" | "rejected";
export type ExitReason = "manual" | "stop" | "target" | "reset";

export interface DemoCosts {
  /** pips */
  spreadPips: number;
  slippagePips: number;
  /** account currency per lot and side */
  commissionPerLot: number;
}
export interface DemoAccount {
  name: string;
  currency: string;
  startBalance: number;
  /** cash after realised results and fees */
  balance: number;
  /** 0 = margin is not simulated */
  leverage: number;
  costs: DemoCosts;
  resets: number;
  archived?: boolean;
}
export interface DemoTarget {
  price: number;
  share: number;
  done?: boolean;
}
export interface DemoExit {
  /** s */
  at: number;
  price: number;
  lots: number;
  gross: number;
  fee: number;
  net: number;
  reason: ExitReason;
}
export interface DemoEvent {
  at: number;
  kind: "created" | "filled" | "modified" | "exit" | "closed" | "cancelled" | "rejected";
  note?: string;
  price?: number;
  lots?: number;
}
export interface DemoOrder {
  accountId: string;
  symbol: string;
  timeframe?: string;
  side: TradeSide;
  type: DemoOrderType;
  lots: number;
  /** lots still open */
  remaining: number;
  /** pending: the trigger price */
  price?: number;
  stop?: number;
  targets: DemoTarget[];
  status: DemoStatus;
  entry?: number;
  /** the stop when the position opened: R is measured from it, wherever the stop is moved later */
  initialStop?: number;
  riskAmount?: number;
  createdAt: number;
  openedAt?: number;
  closedAt?: number;
  expiresAt?: number;
  entryFee: number;
  exits: DemoExit[];
  events: DemoEvent[];
  note?: string;
  links?: {
    strategyId?: string;
    strategyVersion?: number;
    setupId?: string;
    scenarioId?: string;
    snapshotId?: string;
    analysisId?: string;
  };
  journalId?: string;
}
export type RejectReason =
  "SIZE" | "STOP_SIDE" | "TARGET_SIDE" | "TARGET_SHARES" | "PRICE_SIDE" | "MARGIN" | "NO_PRICE" | "RATE" | "MARKET_CLOSED" | "STATE";

export interface OrderInput {
  symbol: string;
  timeframe?: string;
  side: TradeSide;
  type: DemoOrderType;
  lots: number;
  price?: number;
  stop?: number;
  targets?: { price: number; share: number }[];
  expiresAt?: number;
  note?: string;
  links?: DemoOrder["links"];
}
export interface DemoBar {
  /** s, open time */
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
}

const dirOf = (s: TradeSide) => (s === "long" ? 1 : -1);
const isWhole = (v: number, step: number) => Math.abs(v / step - Math.round(v / step)) < 1e-6;

/** Money of a price move on `lots`, in account currency. Undefined when the rate is unknown. */
export function moveValue(
  spec: TradingSpec,
  currency: string,
  lots: number,
  move: number,
  price: number,
  rate?: number,
): number | undefined {
  const conv = quoteToAccount(spec, currency, price, rate);
  return conv === undefined ? undefined : lots * spec.contractSize * conv * move;
}
export function marginOf(spec: TradingSpec, a: DemoAccount, lots: number, price: number, rate?: number): number {
  if (!a.leverage) return 0;
  return (moveValue(spec, a.currency, lots, price, price, rate) ?? 0) / a.leverage;
}

function fillPrice(spec: TradingSpec, costs: DemoCosts, side: TradeSide, price: number, opening: boolean): number {
  const against = dirOf(side) * (opening ? 1 : -1);
  return round(price + against * (costs.spreadPips / 2 + costs.slippagePips) * spec.pipSize, spec.pricePrecision + 1);
}

function open(
  o: DemoOrder,
  a: DemoAccount,
  spec: TradingSpec,
  raw: number,
  at: number,
  rate?: number,
): { order: DemoOrder; account: DemoAccount } {
  const entry = fillPrice(spec, a.costs, o.side, raw, true);
  const fee = round(o.lots * a.costs.commissionPerLot, 2);
  const risk = o.stop !== undefined ? moveValue(spec, a.currency, o.lots, Math.abs(entry - o.stop), entry, rate) : undefined;
  return {
    account: { ...a, balance: round(a.balance - fee, 2) },
    order: {
      ...o,
      status: "open",
      entry,
      openedAt: at,
      initialStop: o.stop,
      riskAmount: risk === undefined ? undefined : round(risk, 2),
      entryFee: fee,
      events: [...o.events, { at, kind: "filled", price: entry, lots: o.lots }],
    },
  };
}

export function placeOrder(
  account: DemoAccount,
  accountId: string,
  input: OrderInput,
  spec: TradingSpec,
  market: { price: number; at: number; usedMargin?: number; equity?: number; rate?: number; open?: boolean },
): { order: DemoOrder; account: DemoAccount; rejected?: RejectReason } {
  const targets = (input.targets ?? []).map((t) => ({ price: t.price, share: t.share }));
  const base: DemoOrder = {
    accountId,
    symbol: input.symbol,
    timeframe: input.timeframe,
    side: input.side,
    type: input.type,
    lots: input.lots,
    remaining: input.lots,
    price: input.type === "market" ? undefined : input.price,
    stop: input.stop,
    targets,
    status: "pending",
    createdAt: market.at,
    expiresAt: input.expiresAt,
    entryFee: 0,
    exits: [],
    events: [{ at: market.at, kind: "created", lots: input.lots, price: input.price }],
    note: input.note,
    links: input.links,
  };
  const reject = (reason: RejectReason) => ({
    account,
    rejected: reason,
    order: {
      ...base,
      status: "rejected" as const,
      remaining: 0,
      events: [...base.events, { at: market.at, kind: "rejected" as const, note: reason }],
    },
  });
  if (!(market.price > 0)) return reject("NO_PRICE");
  if (input.type === "market" && market.open === false) return reject("MARKET_CLOSED");
  if (!(input.lots >= spec.minLot - 1e-9) || input.lots > spec.maxLot || !isWhole(input.lots, spec.lotStep)) return reject("SIZE");
  const ref = input.type === "market" ? market.price : input.price;
  if (!ref || !(ref > 0)) return reject("NO_PRICE");
  const d = dirOf(input.side);
  // limit = better than the market, stop = beyond it
  if (input.type === "limit" && (market.price - ref) * d <= 0) return reject("PRICE_SIDE");
  if (input.type === "stop" && (ref - market.price) * d <= 0) return reject("PRICE_SIDE");
  if (input.stop !== undefined && (ref - input.stop) * d <= 0) return reject("STOP_SIDE");
  if (targets.some((t) => (t.price - ref) * d <= 0)) return reject("TARGET_SIDE");
  if (targets.reduce((s, t) => s + t.share, 0) > 1 + 1e-6 || targets.some((t) => !(t.share > 0))) return reject("TARGET_SHARES");
  if (quoteToAccount(spec, account.currency, ref, market.rate) === undefined) return reject("RATE");
  const needed = marginOf(spec, account, input.lots, ref, market.rate);
  if (needed && (market.usedMargin ?? 0) + needed > (market.equity ?? account.balance)) return reject("MARGIN");
  if (input.type !== "market") return { order: base, account };
  return open(base, account, spec, market.price, market.at, market.rate);
}

/** Close `lots` of an open order at a raw market price. */
export function exitOrder(
  order: DemoOrder,
  account: DemoAccount,
  spec: TradingSpec,
  raw: number,
  lots: number,
  reason: ExitReason,
  at: number,
  opts: { exact?: boolean; rate?: number } = {},
): { order: DemoOrder; account: DemoAccount } {
  const size = round(Math.min(lots, order.remaining), 6);
  if (!(size > 0) || order.entry === undefined || (order.status !== "open" && order.status !== "partial")) return { order, account };
  const price = opts.exact ? raw : fillPrice(spec, account.costs, order.side, raw, false);
  const gross = round(moveValue(spec, account.currency, size, (price - order.entry) * dirOf(order.side), price, opts.rate) ?? 0, 2);
  const fee = round(size * account.costs.commissionPerLot, 2);
  const exit: DemoExit = { at, price, lots: size, gross, fee, net: round(gross - fee, 2), reason };
  const remaining = round(order.remaining - size, 6);
  const closed = remaining <= 1e-9;
  return {
    // the balance moves once per exit, by exactly what the exit records
    account: { ...account, balance: round(account.balance + exit.net, 2) },
    order: {
      ...order,
      remaining: closed ? 0 : remaining,
      status: closed ? "closed" : "partial",
      closedAt: closed ? at : undefined,
      exits: [...order.exits, exit],
      events: [
        ...order.events,
        { at, kind: "exit", price, lots: size, note: reason },
        ...(closed ? [{ at, kind: "closed" as const, note: reason }] : []),
      ],
    },
  };
}

export function cancelOrder(order: DemoOrder, at: number, note?: string): DemoOrder {
  if (order.status !== "pending" && order.status !== "draft") return order;
  return { ...order, status: "cancelled", remaining: 0, closedAt: at, events: [...order.events, { at, kind: "cancelled", note }] };
}

export function modifyOrder(
  order: DemoOrder,
  patch: { stop?: number | null; targets?: { price: number; share: number }[]; price?: number },
  price: number,
  at: number,
  note?: string,
): { order: DemoOrder; rejected?: RejectReason } {
  if (!["pending", "open", "partial"].includes(order.status)) return { order, rejected: "STATE" };
  const d = dirOf(order.side);
  const pending = order.status === "pending";
  const ref = pending ? (patch.price ?? order.price ?? price) : price;
  const stop = patch.stop === null ? undefined : (patch.stop ?? order.stop);
  // an open position's stop may sit in profit, but never past the market
  if (stop !== undefined && (ref - stop) * d <= 0) return { order, rejected: "STOP_SIDE" };
  const targets = patch.targets ? [...order.targets.filter((t) => t.done), ...patch.targets] : order.targets;
  if (patch.targets?.some((t) => (t.price - ref) * d <= 0)) return { order, rejected: "TARGET_SIDE" };
  if (targets.reduce((s, t) => s + t.share, 0) > 1 + 1e-6) return { order, rejected: "TARGET_SHARES" };
  return {
    order: {
      ...order,
      stop,
      targets,
      price: pending ? ref : order.price,
      events: [...order.events, { at, kind: "modified", note, price: stop }],
    },
  };
}

/**
 * Advance one order over one bar. `since` (s) = when the order last changed: in the bar it was created in, only the close
 * counts, so a move that happened before the order existed can never fill it.
 */
export function applyBar(
  order: DemoOrder,
  account: DemoAccount,
  spec: TradingSpec,
  bar: DemoBar,
  opts: { rate?: number } = {},
): { order: DemoOrder; account: DemoAccount; changed: boolean } {
  let o = order;
  let a = account;
  const since = o.openedAt ?? o.createdAt;
  const b: DemoBar = bar.time < since ? { ...bar, open: bar.close, high: bar.close, low: bar.close } : bar;
  const at = Math.max(since, bar.time);
  const d = dirOf(o.side);
  if (o.status === "pending" && o.price !== undefined) {
    if (o.expiresAt !== undefined && bar.time >= o.expiresAt)
      return { order: cancelOrder(o, o.expiresAt, "expired"), account, changed: true };
    const through = o.type === "limit" ? (d === 1 ? b.low <= o.price : b.high >= o.price) : d === 1 ? b.high >= o.price : b.low <= o.price;
    if (!through) return { order, account, changed: false };
    const gapped = o.type === "limit" ? (o.price - b.open) * d > 0 : (b.open - o.price) * d > 0;
    const r = open(o, a, spec, gapped ? b.open : o.price, at, opts.rate);
    // the rest of this bar is not replayed: the order of its high and low is unknown
    return { ...r, changed: true };
  }
  if (o.status !== "open" && o.status !== "partial") return { order, account, changed: false };
  let changed = false;
  if (o.stop !== undefined && (d === 1 ? b.low <= o.stop : b.high >= o.stop)) {
    const gapped = (o.stop - b.open) * d > 0;
    const r = exitOrder(o, a, spec, gapped ? b.open : o.stop, o.remaining, "stop", at, opts);
    return { ...r, changed: true };
  }
  const waiting = o.targets.map((t, i) => ({ t, i })).filter((x) => !x.t.done);
  waiting.sort((x, y) => (x.t.price - y.t.price) * d);
  for (const { t, i } of waiting) {
    if (!(d === 1 ? b.high >= t.price : b.low <= t.price)) break;
    const last = waiting.at(-1)!.i === i && o.targets.reduce((s, x) => s + x.share, 0) >= 1 - 1e-6;
    const want = last ? o.remaining : Math.max(spec.lotStep, Math.floor((o.lots * t.share) / spec.lotStep + 1e-9) * spec.lotStep);
    // a target is a resting limit: it fills at its price, without slippage
    const r = exitOrder(o, a, spec, t.price, want, "target", at, { ...opts, exact: true });
    o = { ...r.order, targets: r.order.targets.map((x, k) => (k === i ? { ...x, done: true } : x)) };
    a = r.account;
    changed = true;
    if (o.status === "closed") break;
  }
  return { order: o, account: a, changed };
}

export interface DemoSummary {
  balance: number;
  equity: number;
  unrealized: number;
  realized: number;
  fees: number;
  usedMargin: number;
  freeMargin: number;
  /** loss if every open stop is hit; null when a position has no stop */
  openRisk: number | null;
  open: number;
  pending: number;
}
export function summarize(
  account: DemoAccount,
  orders: DemoOrder[],
  market: (symbol: string) => { price?: number; spec: TradingSpec; rate?: number } | undefined,
): DemoSummary {
  let unrealized = 0;
  let used = 0;
  let risk: number | null = 0;
  const live = orders.filter((o) => o.status === "open" || o.status === "partial");
  for (const o of live) {
    const m = market(o.symbol);
    if (!m || o.entry === undefined) continue;
    const price = m.price ?? o.entry;
    unrealized += moveValue(m.spec, account.currency, o.remaining, (price - o.entry) * dirOf(o.side), price, m.rate) ?? 0;
    used += marginOf(m.spec, account, o.remaining, o.entry, m.rate);
    if (o.stop === undefined) risk = null;
    else if (risk !== null)
      risk += Math.max(0, moveValue(m.spec, account.currency, o.remaining, (o.entry - o.stop) * dirOf(o.side), o.stop, m.rate) ?? 0);
  }
  const equity = account.balance + unrealized;
  const exits = orders.flatMap((o) => o.exits);
  const fees = orders.reduce((s, o) => s + o.entryFee, 0) + exits.reduce((s, e) => s + e.fee, 0);
  return {
    balance: round(account.balance, 2),
    equity: round(equity, 2),
    unrealized: round(unrealized, 2),
    realized: round(exits.reduce((s, e) => s + e.gross, 0) - fees, 2),
    fees: round(fees, 2),
    usedMargin: round(used, 2),
    freeMargin: round(equity - used, 2),
    openRisk: risk === null ? null : round(risk, 2),
    open: live.length,
    pending: orders.filter((o) => o.status === "pending").length,
  };
}

/** What a finished (or running) order came to. */
export function orderResult(o: DemoOrder): { gross: number; fees: number; net: number; r?: number; averageExit?: number } {
  const gross = o.exits.reduce((s, e) => s + e.gross, 0);
  const fees = o.entryFee + o.exits.reduce((s, e) => s + e.fee, 0);
  const lots = o.exits.reduce((s, e) => s + e.lots, 0);
  const net = gross - fees;
  return {
    gross: round(gross, 2),
    fees: round(fees, 2),
    net: round(net, 2),
    r: o.riskAmount ? round(net / o.riskAmount, 2) : undefined,
    averageExit: lots ? round(o.exits.reduce((s, e) => s + e.price * e.lots, 0) / lots, 6) : undefined,
  };
}

export const REJECT_MESSAGES: Record<RejectReason, { ar: string; en: string }> = {
  SIZE: { ar: "الحجم خارج حدود الأداة أو لا يطابق خطوة الحجم.", en: "The size is outside the instrument's limits or off its step." },
  STOP_SIDE: { ar: "وقف الخسارة في الجهة الخاطئة.", en: "The stop is on the wrong side." },
  TARGET_SIDE: { ar: "الهدف في الجهة الخاطئة.", en: "A target is on the wrong side." },
  TARGET_SHARES: { ar: "نسب الأهداف غير صالحة.", en: "The target shares are not valid." },
  PRICE_SIDE: {
    ar: "سعر الأمر المعلق لا يناسب نوعه بالنسبة للسعر الحالي.",
    en: "The pending price does not fit its type at the current market.",
  },
  MARGIN: { ar: "الهامش المتاح لا يكفي.", en: "Not enough free margin." },
  NO_PRICE: { ar: "لا يوجد سعر متاح الآن.", en: "No price is available now." },
  RATE: { ar: "لا يتوفر سعر تحويل لعملة الحساب.", en: "No conversion rate for the account currency." },
  MARKET_CLOSED: { ar: "السوق مغلق: استخدم أمرًا معلقًا.", en: "The market is closed: use a pending order." },
  STATE: { ar: "الأمر لم يعد قابلًا للتعديل.", en: "The order can no longer be changed." },
};
