import { round } from "./calculators.js";

/**
 * Statistics of recorded trades: the journal, the performance page, the profile and the daily sheet all read these.
 * No sample, no number: a statistic that cannot be computed is null, never zero.
 */
export interface ClosedTrade {
  id: string;
  symbol: string;
  /** s */
  openedAt: number;
  closedAt: number;
  /** account currency, after costs; undefined when the user recorded prices only */
  net?: number;
  gross?: number;
  fees?: number;
  r?: number;
  strategy?: string;
  setup?: string;
  session?: string;
  timeframe?: string;
  followedPlan?: boolean;
  plannedRisk?: number;
  actualRisk?: number;
  mistakes?: string[];
}
export interface Bucket {
  key: string;
  n: number;
  net: number | null;
  avgR: number | null;
  winRate: number | null;
}
export interface Performance {
  n: number;
  wins: number;
  losses: number;
  breakeven: number;
  winRate: number | null;
  gross: number | null;
  fees: number;
  net: number | null;
  avgWin: number | null;
  avgLoss: number | null;
  avgR: number | null;
  totalR: number | null;
  /** average R per trade: what one more trade of the same kind brought on average */
  expectancyR: number | null;
  /** gross wins / gross losses; null without a loss */
  profitFactor: number | null;
  maxDrawdown: { amount: number; percent: number | null } | null;
  maxDrawdownR: number | null;
  /** share of trades marked as following the plan, over the trades that say */
  planRate: number | null;
  planSample: number;
  riskDeviation: number | null;
  avgHoldSeconds: number | null;
  streak: { wins: number; losses: number };
  curve: { t: number; value: number }[];
  curveUnit: "money" | "R";
  bySymbol: Bucket[];
  byStrategy: Bucket[];
  bySession: Bucket[];
  byTimeframe: Bucket[];
  mistakes: { key: string; n: number }[];
  /** below this many trades the page says the sample is small */
  smallSample: boolean;
}
export const MIN_SAMPLE = 20;

const outcome = (t: ClosedTrade): number | undefined => t.net ?? t.r;
const avg = (a: number[]) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null);
const r2 = (n: number | null, d = 2) => (n === null ? null : round(n, d));

function buckets(trades: ClosedTrade[], key: (t: ClosedTrade) => string | undefined): Bucket[] {
  const m = new Map<string, ClosedTrade[]>();
  for (const t of trades) {
    const k = key(t);
    if (!k) continue;
    m.set(k, [...(m.get(k) ?? []), t]);
  }
  return [...m]
    .map(([k, ts]) => {
      const nets = ts.flatMap((t) => (t.net === undefined ? [] : [t.net]));
      const rs = ts.flatMap((t) => (t.r === undefined ? [] : [t.r]));
      const known = ts.flatMap((t) => (outcome(t) === undefined ? [] : [outcome(t)!]));
      return {
        key: k,
        n: ts.length,
        net: nets.length
          ? round(
              nets.reduce((s, x) => s + x, 0),
              2,
            )
          : null,
        avgR: r2(avg(rs)),
        winRate: known.length ? round(known.filter((x) => x > 0).length / known.length, 4) : null,
      };
    })
    .sort((a, b) => b.n - a.n || a.key.localeCompare(b.key));
}

/** The deepest fall from a peak of the running total, starting at `start`. */
export function drawdown(values: number[], start = 0): { amount: number; percent: number | null } {
  let peak = start;
  let total = start;
  let amount = 0;
  let percent = 0;
  for (const v of values) {
    total += v;
    peak = Math.max(peak, total);
    const fall = peak - total;
    if (fall > amount) amount = fall;
    if (peak > 0 && fall / peak > percent) percent = fall / peak;
  }
  return { amount: round(amount, 2), percent: start > 0 ? round(percent, 4) : null };
}

export function computePerformance(all: ClosedTrade[], opts: { startBalance?: number } = {}): Performance {
  const trades = [...all].sort((a, b) => a.closedAt - b.closedAt);
  const known = trades.filter((t) => outcome(t) !== undefined);
  const wins = known.filter((t) => outcome(t)! > 0);
  const losses = known.filter((t) => outcome(t)! < 0);
  const money = trades.filter((t) => t.net !== undefined);
  const rs = trades.filter((t) => t.r !== undefined);
  // money only when every trade has it: adding dollars to nothing would draw a false curve
  const useMoney = money.length > 0 && money.length === known.length;
  const series = useMoney ? money : rs;
  const val = (t: ClosedTrade) => (useMoney ? t.net! : t.r!);
  let run = useMoney ? (opts.startBalance ?? 0) : 0;
  const curve = series.map((t) => ({ t: t.closedAt, value: round((run += val(t)), 2) }));
  const winNet = wins.flatMap((t) => (t.net === undefined ? [] : [t.net]));
  const lossNet = losses.flatMap((t) => (t.net === undefined ? [] : [t.net]));
  const sumWin = useMoney ? winNet.reduce((s, x) => s + x, 0) : wins.reduce((s, t) => s + (t.r ?? 0), 0);
  const sumLoss = Math.abs(useMoney ? lossNet.reduce((s, x) => s + x, 0) : losses.reduce((s, t) => s + (t.r ?? 0), 0));
  const planned = trades.filter((t) => t.followedPlan !== undefined);
  const deviation = trades.flatMap((t) => (t.plannedRisk && t.actualRisk !== undefined ? [t.actualRisk / t.plannedRisk - 1] : []));
  const streak = { wins: 0, losses: 0 };
  let w = 0;
  let l = 0;
  for (const t of known) {
    const o = outcome(t)!;
    w = o > 0 ? w + 1 : 0;
    l = o < 0 ? l + 1 : 0;
    streak.wins = Math.max(streak.wins, w);
    streak.losses = Math.max(streak.losses, l);
  }
  const mist = new Map<string, number>();
  for (const t of trades) for (const m of t.mistakes ?? []) mist.set(m, (mist.get(m) ?? 0) + 1);
  const rVals = rs.map((t) => t.r!);
  return {
    n: trades.length,
    wins: wins.length,
    losses: losses.length,
    breakeven: known.length - wins.length - losses.length,
    winRate: known.length ? round(wins.length / known.length, 4) : null,
    gross: money.length
      ? round(
          money.reduce((s, t) => s + (t.gross ?? t.net! + (t.fees ?? 0)), 0),
          2,
        )
      : null,
    fees: round(
      trades.reduce((s, t) => s + (t.fees ?? 0), 0),
      2,
    ),
    net: money.length
      ? round(
          money.reduce((s, t) => s + t.net!, 0),
          2,
        )
      : null,
    avgWin: r2(avg(winNet)),
    avgLoss: r2(avg(lossNet)),
    avgR: r2(avg(rVals)),
    totalR: rVals.length
      ? round(
          rVals.reduce((s, x) => s + x, 0),
          2,
        )
      : null,
    expectancyR: r2(avg(rVals), 3),
    profitFactor: sumLoss > 0 ? round(sumWin / sumLoss, 2) : null,
    maxDrawdown:
      money.length && useMoney
        ? drawdown(
            money.map((t) => t.net!),
            opts.startBalance ?? 0,
          )
        : null,
    maxDrawdownR: rVals.length ? drawdown(rVals).amount : null,
    planRate: planned.length ? round(planned.filter((t) => t.followedPlan).length / planned.length, 4) : null,
    planSample: planned.length,
    riskDeviation: r2(avg(deviation), 4),
    avgHoldSeconds: trades.length ? Math.round(avg(trades.map((t) => Math.max(0, t.closedAt - t.openedAt)))!) : null,
    streak,
    curve,
    curveUnit: useMoney ? "money" : "R",
    bySymbol: buckets(trades, (t) => t.symbol),
    byStrategy: buckets(trades, (t) => t.strategy),
    bySession: buckets(trades, (t) => t.session),
    byTimeframe: buckets(trades, (t) => t.timeframe),
    mistakes: [...mist].map(([key, n]) => ({ key, n })).sort((a, b) => b.n - a.n),
    smallSample: trades.length < MIN_SAMPLE,
  };
}
