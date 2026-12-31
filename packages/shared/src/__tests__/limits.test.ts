import { describe, expect, it } from "vitest";
import { riskBreaches } from "../limits.js";

const day = (s: number) => new Date(s * 1000).toISOString().slice(0, 10);
const D = 1_700_000_000 - (1_700_000_000 % 86400);
const t = (id: string, h: number, net?: number, riskAmount?: number) => ({
  id,
  openedAt: D + h * 3600,
  closedAt: net === undefined ? undefined : D + h * 3600 + 600,
  net,
  riskAmount,
  status: net === undefined ? "open" : "closed",
});

describe("riskBreaches", () => {
  it("names each crossed limit once a day and leaves a clean day alone", () => {
    const trades = [t("a", 1, -60, 100), t("b", 2, -60, 250), t("c", 3, 10, 100), t("d", 30, 10, 100)];
    const b = riskBreaches(
      trades,
      { maxTrades: 2, maxDailyLoss: 100, perTradePercent: 2, perDayPercent: 3, maxConsecutiveLosses: 2 },
      day,
      10_000,
    );
    expect(b.map((x) => [x.kind, x.tradeId]).sort()).toEqual(
      [
        ["perTrade", "b"],
        ["perDay", "b"],
        ["trades", "c"],
        ["dailyLoss", "b"],
        ["streak", "c"],
      ].sort(),
    );
  });
  it("judges percent limits only when the balance is known, and ignores plans", () => {
    expect(riskBreaches([t("a", 1, -5, 5000)], { perTradePercent: 1 }, day)).toEqual([]);
    expect(riskBreaches([{ ...t("a", 1), status: "planned" }, t("b", 2)], { maxTrades: 1 }, day)).toEqual([]);
  });
});
