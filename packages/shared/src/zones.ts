/**
 * One time service: every clock, session, reminder and conversion reads from here. Time zones are IANA names and the
 * offset is always looked up for the date in question, so summer time is right on any day of any year.
 */
const DTF = new Map<string, Intl.DateTimeFormat>();
function fmt(tz: string): Intl.DateTimeFormat {
  let f = DTF.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      weekday: "short",
      hourCycle: "h23",
    });
    DTF.set(tz, f);
  }
  return f;
}
const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export interface Wall {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  /** 0 = Sunday */
  weekday: number;
}
export function isTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}
/** What a clock on the wall in `tz` shows at this instant. */
export function wallClock(ms: number, tz: string): Wall {
  const p = fmt(tz).formatToParts(new Date(ms));
  const g = (t: string) => Number(p.find((x) => x.type === t)?.value ?? 0);
  return {
    year: g("year"),
    month: g("month"),
    day: g("day"),
    hour: g("hour") % 24,
    minute: g("minute"),
    second: g("second"),
    weekday: WD.indexOf(p.find((x) => x.type === "weekday")?.value ?? ""),
  };
}
/** Minutes east of UTC in `tz` at this instant. */
export function offsetMinutes(ms: number, tz: string): number {
  const w = wallClock(ms, tz);
  return Math.round((Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute, w.second) - Math.floor(ms / 1000) * 1000) / 60000);
}
/**
 * The instant a wall clock in `tz` shows this date and time. In the hour skipped by summer time it is the instant after
 * the jump; in the repeated hour, the first one.
 */
export function zonedTime(d: { year: number; month: number; day: number; hour?: number; minute?: number }, tz: string): number {
  const guess = Date.UTC(d.year, d.month - 1, d.day, d.hour ?? 0, d.minute ?? 0);
  const before = offsetMinutes(guess - 864e5, tz);
  const after = offsetMinutes(guess + 864e5, tz);
  const a = guess - before * 60000;
  if (offsetMinutes(a, tz) === before) return a;
  const b = guess - after * 60000;
  return offsetMinutes(b, tz) === after ? b : a;
}
export const dateKey = (ms: number, tz: string): string => {
  const w = wallClock(ms, tz);
  return `${w.year}-${String(w.month).padStart(2, "0")}-${String(w.day).padStart(2, "0")}`;
};
const addDays = (y: number, m: number, d: number, n: number) => {
  const x = new Date(Date.UTC(y, m - 1, d + n));
  return { year: x.getUTCFullYear(), month: x.getUTCMonth() + 1, day: x.getUTCDate() };
};

export interface Converted {
  tz: string;
  wall: Wall;
  /** −1 the day before, +1 the day after, relative to the source zone's date */
  dayShift: number;
  offset: number;
  /** minutes ahead of the source zone */
  difference: number;
}
export function convertTime(
  d: { year: number; month: number; day: number; hour: number; minute: number },
  from: string,
  to: string[],
): { at: number; rows: Converted[] } {
  const at = zonedTime(d, from);
  const src = wallClock(at, from);
  const srcOffset = offsetMinutes(at, from);
  return {
    at,
    rows: to.map((tz) => {
      const wall = wallClock(at, tz);
      const offset = offsetMinutes(at, tz);
      return {
        tz,
        wall,
        offset,
        difference: offset - srcOffset,
        dayShift: Math.round((Date.UTC(wall.year, wall.month - 1, wall.day) - Date.UTC(src.year, src.month - 1, src.day)) / 864e5),
      };
    }),
  };
}

// ── sessions ────────────────────────────────────────────────
export type FxSessionId = "sydney" | "tokyo" | "london" | "newyork";
export interface FxSession {
  id: FxSessionId;
  name: { ar: string; en: string };
  tz: string;
  /** local wall-clock hours */
  open: number;
  close: number;
}
export const FX_SESSIONS: FxSession[] = [
  { id: "sydney", name: { ar: "سيدني", en: "Sydney" }, tz: "Australia/Sydney", open: 7, close: 16 },
  { id: "tokyo", name: { ar: "طوكيو (آسيا)", en: "Tokyo (Asia)" }, tz: "Asia/Tokyo", open: 9, close: 18 },
  { id: "london", name: { ar: "لندن", en: "London" }, tz: "Europe/London", open: 8, close: 17 },
  { id: "newyork", name: { ar: "نيويورك", en: "New York" }, tz: "America/New_York", open: 8, close: 17 },
];
/** Two periods inside the New York session, not two sessions. The user can move the boundary. */
export const NY_PERIODS = [
  { id: "ny_am", name: { ar: "نيويورك الصباحية", en: "New York morning" }, open: 8, close: 12 },
  { id: "ny_pm", name: { ar: "نيويورك المسائية", en: "New York afternoon" }, open: 12, close: 17 },
] as const;

export interface SessionSpan {
  id: string;
  name: { ar: string; en: string };
  /** ms */
  start: number;
  end: number;
}
/** Forex trades from Sunday 17:00 to Friday 17:00 New York time, except on the days most venues close. */
export function fxOpen(ms: number): { open: boolean; reason?: "weekend" | "holiday" } {
  const w = wallClock(ms, "America/New_York");
  const m = w.hour * 60 + w.minute;
  if (w.weekday === 6 || (w.weekday === 0 && m < 1020) || (w.weekday === 5 && m >= 1020)) return { open: false, reason: "weekend" };
  // the trading day turns at 17:00 New York: 25 December and 1 January are closed
  const d = m >= 1020 ? addDays(w.year, w.month, w.day, 1) : w;
  if ((d.month === 12 && d.day === 25) || (d.month === 1 && d.day === 1)) return { open: false, reason: "holiday" };
  return { open: true };
}
/** The spans of the four sessions that touch [from, to). */
export function sessionSpans(
  from: number,
  to: number,
  sessions: { id: string; name: { ar: string; en: string }; tz: string; open: number; close: number }[] = FX_SESSIONS,
): SessionSpan[] {
  const out: SessionSpan[] = [];
  for (const s of sessions) {
    const w = wallClock(from - 864e5, s.tz);
    for (let i = 0; i * 864e5 <= to - from + 3 * 864e5; i++) {
      const d = addDays(w.year, w.month, w.day, i);
      const wd = new Date(Date.UTC(d.year, d.month - 1, d.day)).getUTCDay();
      if (wd === 0 || wd === 6) continue;
      const start = zonedTime({ ...d, hour: s.open }, s.tz);
      const end = zonedTime({ ...d, hour: Math.floor(s.close), minute: Math.round((s.close % 1) * 60) }, s.tz);
      if (end > from && start < to && fxOpen(start + 36e5).open) out.push({ id: s.id, name: s.name, start, end });
    }
  }
  return out.sort((a, b) => a.start - b.start);
}
export interface SessionState {
  now: number;
  market: { open: boolean; reason?: "weekend" | "holiday" };
  open: SessionSpan[];
  next?: SessionSpan;
  /** ms until the next session opens */
  nextIn?: number;
  overlap: boolean;
  nyPeriod?: (typeof NY_PERIODS)[number]["id"];
}
export function sessionState(now: number): SessionState {
  const spans = sessionSpans(now - 864e5, now + 5 * 864e5);
  const open = spans.filter((s) => s.start <= now && now < s.end);
  const next = spans.find((s) => s.start > now);
  const ny = wallClock(now, "America/New_York").hour;
  return {
    now,
    market: fxOpen(now),
    open,
    next,
    nextIn: next ? next.start - now : undefined,
    overlap: open.length > 1,
    nyPeriod: open.some((s) => s.id === "newyork") ? NY_PERIODS.find((p) => ny >= p.open && ny < p.close)?.id : undefined,
  };
}
/** Which session a trade opened in, for statistics: the latest-opened one that was running. */
export function sessionOf(ms: number): FxSessionId | "off" {
  const s = sessionState(ms).open;
  return s.length ? (s.at(-1)!.id as FxSessionId) : "off";
}

// ── exchange holidays (US equities): computed, not listed ───
function easter(y: number): { month: number; day: number } {
  const a = y % 19;
  const b = Math.floor(y / 100);
  const c = y % 100;
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  return { month: Math.floor(n / 31), day: (n % 31) + 1 };
}
const nth = (y: number, m: number, wd: number, n: number) => {
  const first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
  return 1 + ((wd - first + 7) % 7) + (n - 1) * 7;
};
export function usMarketHolidays(y: number): { date: string; name: { ar: string; en: string } }[] {
  const iso = (m: number, d: number) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  const observed = (m: number, d: number, newYear = false): string | undefined => {
    const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
    if (wd === 6) return newYear ? undefined : iso(addDays(y, m, d, -1).month, addDays(y, m, d, -1).day);
    if (wd === 0) return iso(addDays(y, m, d, 1).month, addDays(y, m, d, 1).day);
    return iso(m, d);
  };
  const e = easter(y);
  const gf = addDays(y, e.month, e.day, -2);
  const lastMon = 31 - ((new Date(Date.UTC(y, 4, 31)).getUTCDay() + 6) % 7);
  const list: [string | undefined, string, string][] = [
    [observed(1, 1, true), "رأس السنة", "New Year's Day"],
    [iso(1, nth(y, 1, 1, 3)), "يوم مارتن لوثر كينغ", "Martin Luther King Jr. Day"],
    [iso(2, nth(y, 2, 1, 3)), "يوم الرؤساء", "Presidents' Day"],
    [iso(gf.month, gf.day), "الجمعة العظيمة", "Good Friday"],
    [iso(5, lastMon), "يوم الذكرى", "Memorial Day"],
    [observed(6, 19), "جونتينث", "Juneteenth"],
    [observed(7, 4), "عيد الاستقلال", "Independence Day"],
    [iso(9, nth(y, 9, 1, 1)), "عيد العمال", "Labor Day"],
    [iso(11, nth(y, 11, 4, 4)), "عيد الشكر", "Thanksgiving"],
    [observed(12, 25), "عيد الميلاد", "Christmas Day"],
  ];
  return list.flatMap(([date, ar, en]) => (date ? [{ date, name: { ar, en } }] : []));
}

// ── recurring times (routine, reminders) ────────────────────
export interface Recurrence {
  /** first date, YYYY-MM-DD, in `tz` */
  date: string;
  /** HH:MM on the wall clock of `tz`: a daily 08:00 stays 08:00 across summer time */
  time: string;
  tz: string;
  repeat: "none" | "daily" | "weekdays" | "weekly" | "monthly";
  /** weekly: 0 = Sunday */
  days?: number[];
  until?: string;
}
const parseDate = (s: string) => {
  const [year, month, day] = s.split("-").map(Number) as [number, number, number];
  return { year, month, day };
};
export function occursOn(r: Recurrence, date: string): boolean {
  if (date < r.date || (r.until && date > r.until)) return false;
  if (r.repeat === "none") return date === r.date;
  const d = parseDate(date);
  const wd = new Date(Date.UTC(d.year, d.month - 1, d.day)).getUTCDay();
  if (r.repeat === "daily") return true;
  if (r.repeat === "weekdays") return wd >= 1 && wd <= 5;
  if (r.repeat === "weekly") {
    const s = parseDate(r.date);
    return (r.days?.length ? r.days : [new Date(Date.UTC(s.year, s.month - 1, s.day)).getUTCDay()]).includes(wd);
  }
  // monthly on the 31st falls on the last day of a shorter month
  const last = new Date(Date.UTC(d.year, d.month, 0)).getUTCDate();
  return d.day === Math.min(parseDate(r.date).day, last);
}
export function occurrenceAt(r: Recurrence, date: string): number {
  const [hour, minute] = r.time.split(":").map(Number) as [number, number];
  return zonedTime({ ...parseDate(date), hour, minute }, r.tz);
}
/** The first occurrence strictly after `after` (ms), or undefined when there is none left. */
export function nextOccurrence(r: Recurrence, after: number): number | undefined {
  const from = dateKey(after, r.tz);
  let d = parseDate(from > r.date ? from : r.date);
  for (let i = 0; i < 800; i++) {
    const key = `${d.year}-${String(d.month).padStart(2, "0")}-${String(d.day).padStart(2, "0")}`;
    if (r.until && key > r.until) return undefined;
    if (occursOn(r, key)) {
      const at = occurrenceAt(r, key);
      if (at > after) return at;
    }
    if (r.repeat === "none" && key > r.date) return undefined;
    d = addDays(d.year, d.month, d.day, 1);
  }
  return undefined;
}
