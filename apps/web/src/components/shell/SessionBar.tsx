"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { FX_SESSIONS, sessionSpans, sessionState, wallClock, zonedTime } from "@tradingworld/shared";
import { useApp, zoneOf } from "@/store/useApp";
import { Icon } from "../Icon";
import { useDates, useL } from "../ui/kit";
import { useNow } from "./useNow";

const HOUR = 36e5;
/**
 * The trading day across the top of every page: 24 hours on the reader's own clock, left to right in both languages.
 * Each session is one translucent layer, so where two overlap the strip is brighter by itself. Press it for the times.
 * On a phone it is one line: the session now and what is left of it.
 */
export function SessionBar() {
  const { L, T, ar } = useL();
  const d = useDates();
  const tz = zoneOf(useApp());
  const now = useNow(5000);
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const off = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", off);
    document.addEventListener("keydown", off);
    return () => {
      document.removeEventListener("mousedown", off);
      document.removeEventListener("keydown", off);
    };
  }, [open]);
  const w = now ? wallClock(now, tz) : undefined;
  const start = w ? zonedTime({ year: w.year, month: w.month, day: w.day }, tz) : 0;
  const end = start + 24 * HOUR;
  const spans = useMemo(() => (start ? sessionSpans(start, end) : []), [start, end]);
  // the height is there before the clock is, so nothing below moves
  if (!now) return <div className="h-[var(--strip-h)] flex-none border-b border-hair" aria-hidden="true" />;

  const s = sessionState(now);
  const left = (ms: number) => {
    const m = Math.max(0, Math.ceil(ms / 6e4));
    const [h, r] = [Math.floor(m / 60), m % 60];
    return ar
      ? [h && `${h} س`, (r || !h) && `${r} د`].filter(Boolean).join(" ")
      : [h && `${h}h`, (r || !h) && `${r}m`].filter(Boolean).join(" ");
  };
  const short = (o: { id: string; name: { ar: string; en: string } }) => T(o.name).replace(/ \(.*\)$/, "");
  const soonest = [...s.open].sort((a, b) => a.end - b.end)[0];
  const state = s.open.length
    ? s.open.map(short).join(" + ")
    : s.market.open
      ? L("بين الجلسات", "Between sessions")
      : s.market.reason === "holiday"
        ? L("عطلة رسمية", "Market holiday")
        : L("السوق مغلق", "Market closed");
  const then = soonest
    ? `${s.open.length > 1 ? L(`تُغلق ${short(soonest)} بعد`, `${short(soonest)} closes in`) : L("تُغلق بعد", "closes in")} ${left(soonest.end - now)}`
    : s.next
      ? `${L(`تفتح ${short(s.next)} بعد`, `${short(s.next)} opens in`)} ${left(s.nextIn!)}`
      : "";
  const x = (t: number) => Math.max(0, Math.min(1, (t - start) / (end - start))) * 100;
  const week = open ? sessionSpans(now - 12 * HOUR, now + 4 * 864e5) : [];
  return (
    <div ref={box} className="no-print relative z-40 h-[var(--strip-h)] flex-none border-b border-hair bg-field text-xs md:sticky md:top-0">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-label={`${L("جلسات التداول", "Trading sessions")}: ${state}. ${then}`}
        className="flex h-full w-full items-stretch outline-offset-[-2px] transition hover:bg-sheet"
      >
        <span className="flex min-w-0 flex-1 items-center gap-2 px-3 md:w-[var(--strip-text)] md:flex-none md:border-e md:border-hair md:px-4">
          <span className="num font-semibold text-ink">{d.time(now)}</span>
          <span className={`truncate ${s.open.length ? "text-ink" : "text-ink-2"}`}>{state}</span>
          <span className="ms-auto whitespace-nowrap text-ink-2">{then}</span>
          <Icon name="down" size={13} className={`flex-none text-ink-2 ${open ? "rotate-180" : ""}`} />
        </span>
        <span className="session-track hidden flex-1 md:block" aria-hidden="true">
          {spans.map((o) => (
            <span
              key={`${o.id}${o.start}`}
              className="session-span flex items-center"
              data-open={now >= o.start && now < o.end}
              style={{
                left: `${x(o.start)}%`,
                width: `${x(o.end) - x(o.start)}%`,
                // just after the open the mark would cross the name: the name steps past it
                paddingLeft:
                  now >= o.start && now - Math.max(start, o.start) < 1.8 * HOUR ? `calc(${x(now) - x(o.start)}% + 8px)` : undefined,
              }}
            >
              {short(o)}
            </span>
          ))}
          {!spans.length && (
            <span className="absolute inset-0 flex items-center ps-3 text-ink-2" dir={ar ? "rtl" : "ltr"}>
              {L("لا جلسات اليوم", "No sessions today")}
            </span>
          )}
          <span className="session-now" style={{ left: `${x(now)}%` }} />
        </span>
      </button>
      {open && (
        <div className="float page-in absolute inset-x-2 top-[calc(100%+4px)] p-4 text-sm md:inset-x-auto md:start-3 md:w-[620px]">
          <div className="overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>{L("الجلسة", "Session")}</th>
                  <th>{L("تفتح", "Opens")}</th>
                  <th>{L("تُغلق", "Closes")}</th>
                  <th>{L("الساعة هناك", "Time there")}</th>
                  <th>{L("الحالة", "State")}</th>
                </tr>
              </thead>
              <tbody>
                {FX_SESSIONS.map((f) => {
                  const o = week.find((y) => y.id === f.id && y.end > now);
                  const on = !!o && o.start <= now;
                  const c = wallClock(now, f.tz);
                  // a time on another day says which day
                  const when = (t: number) => (t - now < 20 * HOUR ? d.time(t) : d.full(t));
                  return (
                    <tr key={f.id}>
                      <td className={on ? "font-semibold" : ""}>{short(f)}</td>
                      <td className="whitespace-nowrap">{o ? when(o.start) : "—"}</td>
                      <td className="whitespace-nowrap">{o ? when(o.end) : "—"}</td>
                      <td className="num text-ink-2">{`${String(c.hour).padStart(2, "0")}:${String(c.minute).padStart(2, "0")}`}</td>
                      <td className={`whitespace-nowrap ${on ? "text-up-ink" : "text-ink-2"}`}>
                        {on ? L("مفتوحة", "Open") : o ? `${L("بعد", "in")} ${left(o.start - now)}` : L("مغلقة", "Closed")}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-xs text-ink-2">
            {L("الأوقات بتوقيتك", "Times are in your zone")} <bdi className="num">{tz}</bdi>.{" "}
            {L("التوقيت الصيفي لكل مدينة محسوب.", "Each city's summer time is accounted for.")}
          </p>
          <p className="mt-2 flex flex-wrap gap-x-5 gap-y-1">
            <Link className="underline underline-offset-4" href="/tools/sessions">
              {L("تفاصيل الجلسات", "Session details")}
            </Link>
            <Link className="underline underline-offset-4" href="/tools/clock">
              {L("ساعة التداول", "Trading clock")}
            </Link>
          </p>
        </div>
      )}
    </div>
  );
}
