/**
 * Canonical timeframe definitions used across the platform.
 * Every engine, provider adapter and UI component must speak this vocabulary.
 */
export const TIMEFRAMES = ["1m", "3m", "5m", "15m", "30m", "1h", "2h", "4h", "12h", "1d", "1w", "1M"] as const;

export type Timeframe = (typeof TIMEFRAMES)[number];

/** Timeframe → duration in seconds (1M approximated as 30 days for math; aggregation handles months by calendar). */
export const TIMEFRAME_SECONDS: Record<Timeframe, number> = {
  "1m": 60,
  "3m": 180,
  "5m": 300,
  "15m": 900,
  "30m": 1800,
  "1h": 3600,
  "2h": 7200,
  "4h": 14400,
  "12h": 43200,
  "1d": 86400,
  "1w": 604800,
  "1M": 2592000,
};

export function isTimeframe(v: string): v is Timeframe {
  return (TIMEFRAMES as readonly string[]).includes(v);
}

/** The chart's timeframe menu. A unit without entries is one no connected source serves: the menu says so instead of offering it. */
export const TIMEFRAME_GROUPS: { id: string; ar: string; en: string; items: readonly string[] }[] = [
  { id: "tick", ar: "تِك", en: "Ticks", items: [] },
  { id: "second", ar: "ثوانٍ", en: "Seconds", items: [] },
  { id: "minute", ar: "دقائق", en: "Minutes", items: ["1m", "2m", "3m", "5m", "10m", "15m", "20m", "30m", "45m"] },
  { id: "hour", ar: "ساعات", en: "Hours", items: ["1h", "2h", "3h", "4h", "6h", "8h", "12h"] },
  { id: "day", ar: "أيام", en: "Days", items: ["1d", "2d", "3d"] },
  { id: "week", ar: "أسابيع", en: "Weeks", items: ["1w", "2w"] },
  { id: "month", ar: "أشهر", en: "Months", items: ["1M", "3M", "6M"] },
  { id: "year", ar: "سنوات", en: "Years", items: ["1Y"] },
];
export interface ChartFrame {
  /** as typed and shown: 45m, 6h, 2d, 1Y */
  id: string;
  /** the served timeframe its bars are built from */
  base: Timeframe;
  /** how many base bars make one */
  factor: number;
  /** seconds per bar (months and years by convention) */
  step: number;
}
/**
 * Reads any timeframe a chart can show: a served one as it is, or a custom one (45m, 6h, 2w, 1Y) built from the largest
 * served timeframe that divides it. Undefined when it cannot be built from real bars.
 */
export function chartFrame(id: string): ChartFrame | undefined {
  if (isTimeframe(id)) return { id, base: id, factor: 1, step: TIMEFRAME_SECONDS[id] };
  const m = /^([1-9]\d{0,3})(m|h|d|w|M|Y)$/.exec(id);
  if (!m) return undefined;
  const n = Number(m[1]);
  const unit = m[2]!;
  if (unit === "M" || unit === "Y") {
    const months = unit === "Y" ? n * 12 : n;
    return months <= 60 ? { id, base: "1M", factor: months, step: months * TIMEFRAME_SECONDS["1M"] } : undefined;
  }
  const step = n * { m: 60, h: 3600, d: 86400, w: 604800 }[unit as "m" | "h" | "d" | "w"];
  // days are built from days and weeks from weeks, so their edges are the source's own
  const pool = unit === "w" ? (["1w"] as const) : unit === "d" ? (["1d"] as const) : TIMEFRAMES.filter((t) => TIMEFRAME_SECONDS[t] < 86400);
  if ((unit === "m" || unit === "h") && step >= 86400) return undefined;
  const base = [...pool].reverse().find((t) => step % TIMEFRAME_SECONDS[t] === 0);
  return base && step / TIMEFRAME_SECONDS[base] <= 60 ? { id, base, factor: step / TIMEFRAME_SECONDS[base], step } : undefined;
}
/** The opening time (s, UTC) of the chart bar that holds `time`. */
export function frameStart(time: number, f: ChartFrame): number {
  if (f.factor === 1) return time;
  if (f.base === "1M") {
    const d = new Date(time * 1000);
    const months = d.getUTCFullYear() * 12 + d.getUTCMonth();
    const first = Math.floor(months / f.factor) * f.factor;
    return Date.UTC(Math.floor(first / 12), first % 12, 1) / 1000;
  }
  // within a day, bars restart at 00:00 UTC, so 45m or 7h bars always open at the same hours
  if (f.step < 86400) {
    const day = Math.floor(time / 86400) * 86400;
    return day + Math.floor((time - day) / f.step) * f.step;
  }
  const monday = 4 * 86400; // 1970-01-05
  return Math.floor((time - monday) / f.step) * f.step + monday;
}
/** Joins base bars into the frame's bars. Input ascending. */
export function buildFrame<B extends { time: number; open: number; high: number; low: number; close: number; volume?: number }>(
  bars: readonly B[],
  f: ChartFrame,
): B[] {
  if (f.factor === 1) return [...bars];
  const out: B[] = [];
  for (const b of bars) {
    const time = frameStart(b.time, f);
    const cur = out[out.length - 1];
    if (cur && cur.time === time) {
      cur.high = Math.max(cur.high, b.high);
      cur.low = Math.min(cur.low, b.low);
      cur.close = b.close;
      if (b.volume !== undefined) cur.volume = (cur.volume ?? 0) + b.volume;
    } else out.push({ ...b, time });
  }
  return out;
}

/** Higher timeframes that the engine consults for a given base timeframe (ordered high → low). */
export const MTF_CONTEXT: Record<Timeframe, Timeframe[]> = {
  "1m": ["1d", "4h", "1h", "15m", "5m"],
  "3m": ["1d", "4h", "1h", "15m"],
  "5m": ["1d", "4h", "1h", "15m"],
  "15m": ["1w", "1d", "4h", "1h"],
  "30m": ["1w", "1d", "4h", "1h"],
  "1h": ["1w", "1d", "4h"],
  "2h": ["1w", "1d", "4h"],
  "4h": ["1M", "1w", "1d"],
  "12h": ["1M", "1w", "1d"],
  "1d": ["1M", "1w"],
  "1w": ["1M"],
  "1M": [],
};
