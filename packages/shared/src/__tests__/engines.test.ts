import { describe, expect, it } from "vitest";
import {
  applyBar,
  can,
  canAssignRole,
  computePerformance,
  convertTime,
  drawdown,
  evaluateExpression,
  exitOrder,
  findInstrument,
  fxOpen,
  gradePlacement,
  modifyOrder,
  nextOccurrence,
  occursOn,
  orderResult,
  PLACEMENT,
  placeOrder,
  publishProblems,
  contentSchema,
  recordSchemas,
  recoveryPercent,
  sessionSpans,
  sessionState,
  sizePosition,
  summarize,
  tradingSpec,
  usMarketHolidays,
  usernameSchema,
  zonedTime,
  type DemoAccount,
  type DemoOrder,
} from "../index.js";

const gold = tradingSpec(findInstrument("XAUUSD")!);
const eur = tradingSpec(findInstrument("EURUSD")!);
const jpy = tradingSpec(findInstrument("USDJPY")!);
const utc = (s: string) => Date.parse(s + "Z");

describe("risk engine (16, 17)", () => {
  const base = {
    spec: gold,
    accountCurrency: "USD",
    balance: 10_000,
    risk: { percent: 1 },
    side: "long" as const,
    entry: 2000,
    stop: 1990,
  };
  it("10,000 at 1% is 100, and 300 at the target is 3R", () => {
    const r = sizePosition({ ...base, targets: [{ price: 2030, share: 1 }] });
    expect(r).toMatchObject({ ok: true, riskAmount: 100, lots: 0.1, lossAtStop: 100, profitAtTargets: 300, rr: 3 });
  });
  it("refuses a stop at the entry, a stop or target on the wrong side, and unusable numbers", () => {
    expect(sizePosition({ ...base, stop: 2000 }).issues).toContain("STOP_EQUALS_ENTRY");
    expect(sizePosition({ ...base, stop: 2010 }).issues).toContain("STOP_WRONG_SIDE");
    expect(sizePosition({ ...base, targets: [{ price: 1995, share: 1 }] }).issues).toContain("TARGET_WRONG_SIDE");
    expect(sizePosition({ ...base, balance: NaN }).issues).toContain("INVALID_NUMBER");
    expect(sizePosition({ ...base, risk: { amount: 1 } }).issues).toContain("BELOW_MIN_LOT");
  });
  it("rounds the size down, never up, and counts the costs in the loss", () => {
    const r = sizePosition({ ...base, stop: 1993, costs: { spread: 0.3, slippage: 0.2, commissionPerLot: 7 } });
    expect(r.exactLots).toBeGreaterThan(r.lots);
    expect(r.lots).toBe(0.13);
    expect(r.lossAtStop).toBeLessThanOrEqual(100);
    expect(r.costs).toBeCloseTo(0.13 * (0.5 * 100 + 7), 2);
  });
  it("does not assume a pip value: yen pairs convert by price, an unknown cross asks for the rate", () => {
    expect(sizePosition({ ...base, spec: jpy, entry: 150, stop: 149 }).lots).toBeCloseTo(0.15, 2);
    expect(sizePosition({ ...base, spec: eur, accountCurrency: "GBP", entry: 1.1, stop: 1.095 }).issues).toEqual(["RATE_NEEDED"]);
    expect(sizePosition({ ...base, spec: eur, accountCurrency: "GBP", entry: 1.1, stop: 1.095, rate: 0.8 }).lots).toBe(0.25);
  });
  it("splits targets, averages the exit and keeps margin apart from the loss", () => {
    const r = sizePosition({
      ...base,
      leverage: 20,
      targets: [
        { price: 2010, share: 0.5 },
        { price: 2030, share: 0.5 },
      ],
    });
    expect(r.averageExit).toBe(2020);
    expect(r.rr).toBe(2);
    expect(r.margin).toBe(1000);
    expect(r.lossAtStop).toBe(100);
    expect(
      sizePosition({
        ...base,
        targets: [
          { price: 2010, share: 0.7 },
          { price: 2030, share: 0.7 },
        ],
      }).issues,
    ).toContain("TARGET_SHARES");
  });
  it("warns above the user's own limits", () => {
    const r = sizePosition({ ...base, limits: { maxPercent: 0.5, maxDailyAmount: 150, usedToday: 80 } });
    expect(r.warnings).toEqual(expect.arrayContaining(["ABOVE_MAX_PERCENT", "ABOVE_DAILY_LIMIT"]));
  });
});

describe("general calculator (54)", () => {
  it("losing 20% needs 25% back", () => {
    expect(recoveryPercent(20)?.value).toBe(25);
    expect(recoveryPercent(100)).toBeUndefined();
  });
  it("evaluates with precedence and brackets, and names its errors", () => {
    expect(evaluateExpression("2+3×4")).toEqual({ ok: true, value: 14 });
    expect(evaluateExpression("(100−20)*25%")).toEqual({ ok: true, value: 20 });
    expect(evaluateExpression("√(9)+2^3")).toEqual({ ok: true, value: 11 });
    expect(evaluateExpression("0.1+0.2")).toEqual({ ok: true, value: 0.3 });
    expect(evaluateExpression("5/0")).toEqual({ ok: false, error: "DIVIDE_BY_ZERO" });
    expect(evaluateExpression("√(0-1)")).toEqual({ ok: false, error: "DOMAIN" });
    expect(evaluateExpression("alert(1)")).toEqual({ ok: false, error: "SYNTAX" });
  });
});

describe("performance (29)", () => {
  const t = (id: string, net: number, r: number, extra = {}) => ({
    id,
    symbol: "XAUUSD",
    openedAt: 0,
    closedAt: Number(id) * 100,
    net,
    gross: net + 2,
    fees: 2,
    r,
    ...extra,
  });
  it("five known trades give the numbers worked out by hand", () => {
    const p = computePerformance(
      [
        t("1", 100, 1, { followedPlan: true }),
        t("2", -50, -0.5, { followedPlan: false }),
        t("3", 200, 2),
        t("4", -100, -1),
        t("5", 50, 0.5),
      ],
      { startBalance: 1000 },
    );
    expect(p).toMatchObject({
      n: 5,
      wins: 3,
      losses: 2,
      winRate: 0.6,
      net: 200,
      fees: 10,
      gross: 210,
      avgWin: 116.67,
      avgLoss: -75,
      avgR: 0.4,
      totalR: 2,
      profitFactor: 2.33,
      planRate: 0.5,
      planSample: 2,
      smallSample: true,
    });
    expect(p.maxDrawdown).toEqual({ amount: 100, percent: 0.08 });
    expect(p.curve.map((c) => c.value)).toEqual([1100, 1050, 1250, 1150, 1200]);
  });
  it("an empty account has no statistics, not zeros", () => {
    const p = computePerformance([]);
    expect([p.winRate, p.net, p.avgR, p.profitFactor, p.maxDrawdown, p.planRate]).toEqual([null, null, null, null, null, null]);
  });
  it("never divides by zero without a loss", () => {
    expect(computePerformance([t("1", 10, 1)]).profitFactor).toBeNull();
    expect(drawdown([]).amount).toBe(0);
  });
});

describe("demo accounts (28.1)", () => {
  const acc: DemoAccount = {
    name: "A",
    currency: "USD",
    startBalance: 10_000,
    balance: 10_000,
    leverage: 100,
    costs: { spreadPips: 0, slippagePips: 0, commissionPerLot: 0 },
    resets: 0,
  };
  const bar = (time: number, open: number, high: number, low: number, close: number) => ({ time, open, high, low, close });
  const buy = (over = {}, a = acc) =>
    placeOrder(
      a,
      "a",
      {
        symbol: "XAUUSD",
        side: "long",
        type: "market",
        lots: 1,
        stop: 1990,
        targets: [
          { price: 2010, share: 0.5 },
          { price: 2020, share: 0.5 },
        ],
        ...over,
      },
      gold,
      { price: 2000, at: 100, open: true },
    );
  it("fills, takes a partial at the first target and the rest at the second, moving the balance once each", () => {
    const { order, account } = buy();
    expect(order).toMatchObject({ status: "open", entry: 2000, riskAmount: 1000 });
    const a = applyBar(order, account, gold, bar(200, 2000, 2012, 1999, 2011));
    expect(a.order).toMatchObject({ status: "partial", remaining: 0.5 });
    expect(a.account.balance).toBe(10_500);
    expect(applyBar(a.order, a.account, gold, bar(300, 2011, 2013, 2009, 2010)).changed).toBe(false);
    const b = applyBar(a.order, a.account, gold, bar(400, 2010, 2025, 2009, 2024));
    expect(b.order).toMatchObject({ status: "closed", remaining: 0 });
    expect(b.account.balance).toBe(11_500);
    expect(orderResult(b.order)).toMatchObject({ net: 1500, r: 1.5, averageExit: 2015 });
  });
  it("assumes the stop first inside one bar, and fills a gap at the open", () => {
    const { order, account } = buy();
    expect(applyBar(order, account, gold, bar(200, 2000, 2030, 1985, 2000)).order.exits[0]).toMatchObject({
      reason: "stop",
      price: 1990,
      net: -1000,
    });
    expect(applyBar(order, account, gold, bar(200, 1980, 1985, 1975, 1980)).order.exits[0]).toMatchObject({ price: 1980, net: -2000 });
  });
  it("a move from before the order existed cannot fill it", () => {
    const { order, account } = buy();
    expect(applyBar(order, account, gold, bar(50, 2000, 2050, 1950, 2001)).changed).toBe(false);
  });
  it("charges spread, slippage and commission", () => {
    const a = { ...acc, costs: { spreadPips: 2, slippagePips: 1, commissionPerLot: 5 } };
    const { order, account } = buy({ targets: [] }, a);
    expect(order.entry).toBeCloseTo(2000.2, 5);
    expect(account.balance).toBe(9995);
    const x = exitOrder(order, account, gold, 2000.2, 1, "manual", 300);
    expect(x.order.exits[0]).toMatchObject({ price: 2000, gross: -20, fee: 5, net: -25 });
    expect(x.account.balance).toBe(9970);
  });
  it("pending orders wait, fill, expire and cancel", () => {
    const { order, account } = buy({ type: "limit", price: 1995, targets: [] });
    expect(order.status).toBe("pending");
    expect(applyBar(order, account, gold, bar(200, 2000, 2001, 1996, 1999)).changed).toBe(false);
    expect(applyBar(order, account, gold, bar(200, 2000, 2001, 1994, 1999)).order).toMatchObject({ status: "open", entry: 1995 });
    const exp = buy({ type: "limit", price: 1995, targets: [], expiresAt: 150 });
    expect(applyBar(exp.order, exp.account, gold, bar(200, 2000, 2001, 1990, 1999)).order.status).toBe("cancelled");
  });
  it("rejects what a real ticket would", () => {
    expect(buy({ lots: 0.015 }).rejected).toBe("SIZE");
    expect(buy({ stop: 2001 }).rejected).toBe("STOP_SIDE");
    expect(buy({ type: "limit", price: 2005 }).rejected).toBe("PRICE_SIDE");
    expect(buy({ lots: 10 }).rejected).toBe("MARGIN");
    expect(
      placeOrder(acc, "a", { symbol: "XAUUSD", side: "long", type: "market", lots: 1 }, gold, { price: 2000, at: 1, open: false }).rejected,
    ).toBe("MARKET_CLOSED");
  });
  it("moving the stop keeps R measured from the first one", () => {
    const { order, account } = buy({ targets: [] });
    const m = modifyOrder(order, { stop: 2005 }, 2010, 200, "lock");
    expect(m.order).toMatchObject({ stop: 2005, initialStop: 1990 });
    expect(orderResult(applyBar(m.order, account, gold, bar(300, 2010, 2010, 2004, 2004)).order).r).toBe(0.5);
    expect(modifyOrder(order, { stop: 2020 }, 2010, 200).rejected).toBe("STOP_SIDE");
  });
  it("summarises equity, margin and open risk", () => {
    const { order, account } = buy();
    const s = summarize(account, [order as DemoOrder], () => ({ price: 2005, spec: gold }));
    expect(s).toMatchObject({
      balance: 10_000,
      unrealized: 500,
      equity: 10_500,
      usedMargin: 2000,
      freeMargin: 8500,
      openRisk: 1000,
      open: 1,
    });
  });
});

describe("time service (12, 13, 51, 55)", () => {
  it("London opens at 08:00 UTC in winter and 07:00 in summer", () => {
    const at = (d: string) =>
      new Date(sessionSpans(utc(d + "T00:00:00"), utc(d + "T23:59:00")).find((s) => s.id === "london")!.start).toISOString().slice(11, 16);
    expect(at("2026-01-15")).toBe("08:00");
    expect(at("2026-07-15")).toBe("07:00");
  });
  it("knows the overlap, the New York period, weekends and holidays", () => {
    const s = sessionState(utc("2026-01-15T14:00:00"));
    expect(s.open.map((x) => x.id)).toEqual(["london", "newyork"]);
    expect(s).toMatchObject({ overlap: true, nyPeriod: "ny_am" });
    expect(fxOpen(utc("2026-01-17T12:00:00"))).toEqual({ open: false, reason: "weekend" });
    expect(fxOpen(utc("2026-12-25T12:00:00"))).toEqual({ open: false, reason: "holiday" });
    expect(sessionState(utc("2026-01-17T12:00:00")).open).toEqual([]);
  });
  it("computes the US holidays", () => {
    const d = usMarketHolidays(2026).map((h) => h.date);
    expect(d).toEqual([
      "2026-01-01",
      "2026-01-19",
      "2026-02-16",
      "2026-04-03",
      "2026-05-25",
      "2026-06-19",
      "2026-07-03",
      "2026-09-07",
      "2026-11-26",
      "2026-12-25",
    ]);
  });
  it("converts across midnight and summer time", () => {
    const c = convertTime({ year: 2026, month: 1, day: 15, hour: 22, minute: 0 }, "Europe/London", [
      "Asia/Tokyo",
      "America/New_York",
      "Asia/Hebron",
    ]);
    expect(c.rows[0]).toMatchObject({ dayShift: 1, wall: { day: 16, hour: 7 } });
    expect(c.rows[1]).toMatchObject({ dayShift: 0, wall: { hour: 17 }, difference: -300 });
    const july = convertTime({ year: 2026, month: 7, day: 15, hour: 12, minute: 0 }, "Asia/Hebron", ["UTC"]);
    expect(july.rows[0]!.wall.hour).toBe(9);
  });
  it("a daily 08:00 stays 08:00 through summer time", () => {
    const r = { date: "2026-03-27", time: "08:00", tz: "Europe/London", repeat: "daily" as const };
    expect(new Date(nextOccurrence(r, utc("2026-03-28T09:00:00"))!).toISOString()).toBe("2026-03-29T07:00:00.000Z");
    expect(zonedTime({ year: 2026, month: 3, day: 28, hour: 8 }, "Europe/London")).toBe(utc("2026-03-28T08:00:00"));
  });
  it("weekly and month-end repeats fall on the right days", () => {
    const w = { date: "2026-01-05", time: "09:00", tz: "UTC", repeat: "weekly" as const, days: [1, 3] };
    expect(["2026-01-05", "2026-01-06", "2026-01-07"].map((d) => occursOn(w, d))).toEqual([true, false, true]);
    expect(occursOn({ date: "2026-01-31", time: "09:00", tz: "UTC", repeat: "monthly" }, "2026-02-28")).toBe(true);
    expect(nextOccurrence({ date: "2026-01-05", time: "09:00", tz: "UTC", repeat: "none" }, utc("2026-01-06T00:00:00"))).toBeUndefined();
  });
});

describe("roles, names, content", () => {
  it("roles are separate rights, not a ladder", () => {
    expect(can("coach", "plans.manage")).toBe(false);
    expect(can("developer", "vault.manage")).toBe(false);
    expect(can("developer", "users.read")).toBe(false);
    expect(can("admin", "vault.manage")).toBe(false);
    expect(can("owner", "vault.manage")).toBe(true);
    expect(canAssignRole("admin", "user", "admin")).toBe(false);
    expect(canAssignRole("admin", "owner", "user")).toBe(false);
    expect(canAssignRole("owner", "user", "admin")).toBe(true);
  });
  it("user names are plain and not reserved", () => {
    expect(usernameSchema.safeParse("Ahmad.Trader").data).toBe("ahmad.trader");
    for (const bad of ["ab", ".abc", "a..bc", "admin", "عربي", "a b c"]) expect(usernameSchema.safeParse(bad).success).toBe(false);
  });
  it("sharia content cannot be published without source, reviewer and scope", () => {
    const c = contentSchema.parse({ kind: "sharia", title: { ar: "الربا" }, body: { ar: "نص" } });
    expect(publishProblems(c)).toEqual(["SOURCE", "REVIEWER", "SCOPE"]);
    expect(publishProblems(contentSchema.parse({ kind: "lesson", title: { ar: "درس" }, body: { ar: "نص" } }))).toEqual([]);
  });
  it("the placement test suggests a level", () => {
    expect(gradePlacement({}).suggested).toBe("beginner");
    expect(gradePlacement(Object.fromEntries(PLACEMENT.map((q) => [q.id, q.answer]))).suggested).toBe("professional");
  });
  it("record schemas fill their defaults", () => {
    expect(recordSchemas.scenario.parse({ title: "س", symbol: "XAUUSD", timeframe: "1h", primary: {} }).alternative.targets).toEqual([]);
    expect(recordSchemas.task.safeParse({ title: "x", date: "2026-01-01", time: "25:00", tz: "UTC" }).success).toBe(false);
  });
});
