"use client";
import { useMemo } from "react";
import Link from "next/link";
import {
  FX_SESSIONS,
  NY_PERIODS,
  offsetMinutes,
  sessionSpans,
  sessionState,
  usMarketHolidays,
  wallClock,
  zonedTime,
  type SessionSpan,
} from "@tradingworld/shared";
import { useApp, zoneOf } from "@/store/useApp";
import { useApi } from "@/hooks/useApi";
import { call } from "@/lib/client";
import { hms } from "@/store/useTimer";
import { useNow } from "../shell/SheetBar";
import { Icon } from "../Icon";
import { Badge, Bar, Card, Loading, Note, NumInput, PageHead, useAction, useDates, useL } from "../ui/kit";

const COLORS: Record<string, string> = {
  sydney: "var(--ses-sydney)",
  tokyo: "var(--ses-tokyo)",
  london: "var(--ses-london)",
  newyork: "var(--ses-newyork)",
};
export const offsetText = (min: number) =>
  `UTC${min < 0 ? "−" : "+"}${String(Math.floor(Math.abs(min) / 60)).padStart(2, "0")}:${String(Math.abs(min) % 60).padStart(2, "0")}`;
/** The day's sessions as bars on the user's own clock, with now marked. */
export function SessionStrip({ now, tz, split = 12 }: { now: number; tz: string; split?: number }) {
  const { T, L } = useL();
  const d = useDates();
  const w = wallClock(now, tz);
  const start = zonedTime({ year: w.year, month: w.month, day: w.day }, tz);
  const end = start + 864e5;
  const spans = useMemo(() => sessionSpans(start, end), [start, end]);
  const ny = spans.filter((s) => s.id === "newyork");
  const periods: SessionSpan[] = ny.flatMap((s) => {
    const cut = s.start + (split - 8) * 36e5;
    return [
      { ...s, id: "ny_am", name: NY_PERIODS[0].name, end: cut },
      { ...s, id: "ny_pm", name: NY_PERIODS[1].name, start: cut },
    ];
  });
  const x = (t: number) => `${(Math.max(0, Math.min(1, (t - start) / (end - start))) * 100).toFixed(2)}%`;
  const row = (id: string, name: string, list: SessionSpan[], color: string, thin?: boolean) => (
    <div key={id} className="grid grid-cols-[96px_1fr] items-center gap-2 text-xs sm:grid-cols-[130px_1fr]">
      <span className={thin ? "ps-3 text-ink-3" : "text-ink-2"}>{name}</span>
      <div className={`relative rounded bg-field ${thin ? "h-3" : "h-6"}`} dir="ltr">
        {list.map((s) => (
          <span
            key={s.start}
            title={`${d.time(s.start)} – ${d.time(s.end)}`}
            className="absolute inset-y-0 rounded"
            style={{
              left: x(s.start),
              width: `calc(${x(s.end)} - ${x(s.start)})`,
              background: color,
              opacity: now >= s.start && now < s.end ? 0.95 : 0.4,
            }}
          />
        ))}
        <span className="absolute inset-y-[-3px] w-[2px] bg-ink" style={{ left: x(now) }} />
      </div>
    </div>
  );
  return (
    <div className="space-y-2">
      {FX_SESSIONS.map((s) =>
        row(
          s.id,
          T(s.name),
          spans.filter((y) => y.id === s.id),
          COLORS[s.id]!,
        ),
      )}
      {row(
        "ny_am",
        T(NY_PERIODS[0].name),
        periods.filter((p) => p.id === "ny_am"),
        COLORS.newyork!,
        true,
      )}
      {row(
        "ny_pm",
        T(NY_PERIODS[1].name),
        periods.filter((p) => p.id === "ny_pm"),
        "var(--ses-newyork-pm)",
        true,
      )}
      <div className="grid grid-cols-[96px_1fr] gap-2 sm:grid-cols-[130px_1fr]">
        <span className="text-xs text-ink-3">{L("بتوقيتك", "Your time")}</span>
        <div className="num flex justify-between text-xs text-ink-3" dir="ltr">
          {[0, 6, 12, 18, 24].map((h) => (
            <span key={h}>{String(h).padStart(2, "0")}:00</span>
          ))}
        </div>
      </div>
    </div>
  );
}
export function NextSession({ now }: { now: number }) {
  const { T, L } = useL();
  const s = sessionState(now);
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-1.5">
        {s.open.map((o) => (
          <Badge key={o.id} tone="up">
            {T(o.name)}
          </Badge>
        ))}
        {!s.open.length && (
          <Badge tone={s.market.open ? "warn" : undefined}>
            {s.market.open
              ? L("بين الجلسات", "Between sessions")
              : s.market.reason === "holiday"
                ? L("عطلة رسمية", "Holiday")
                : L("عطلة نهاية الأسبوع", "Weekend")}
          </Badge>
        )}
        {s.overlap && <Badge tone="gold">{L("تداخل جلسات", "Sessions overlap")}</Badge>}
        {s.nyPeriod && <Badge>{T(NY_PERIODS.find((p) => p.id === s.nyPeriod)!.name)}</Badge>}
      </div>
      {s.open.map((o) => (
        <div key={o.id}>
          <div className="mb-1 flex justify-between text-xs text-ink-2">
            <span>
              {L("تُغلق", "Closes")} {T(o.name)} {L("بعد", "in")}
            </span>
            <span className="num">{hms((o.end - now) / 1000)}</span>
          </div>
          <Bar value={((now - o.start) / (o.end - o.start)) * 100} label={T(o.name)} />
        </div>
      ))}
      {s.next && (
        <p className="flex justify-between text-sm">
          <span>
            {L("التالية", "Next")}: <b>{T(s.next.name)}</b>
          </span>
          <span className="num font-semibold">{hms(s.nextIn! / 1000)}</span>
        </p>
      )}
    </div>
  );
}
export function TradingClock() {
  const { L, T } = useL();
  const tz = zoneOf(useApp());
  const d = useDates();
  const now = useNow();
  if (!now) return <Loading />;
  const face = (label: string, zone: string, big?: boolean) => {
    const w = wallClock(now, zone);
    const open = FX_SESSIONS.find((s) => s.tz === zone && sessionState(now).open.some((o) => o.id === s.id));
    const [h, m, s] = [((w.hour % 12) + w.minute / 60) * 30, (w.minute + w.second / 60) * 6, w.second * 6];
    const hand = (a: number, len: number, width: number, color: string) => (
      <line
        x1={50}
        y1={50}
        x2={50 + len * Math.sin((a * Math.PI) / 180)}
        y2={50 - len * Math.cos((a * Math.PI) / 180)}
        stroke={color}
        strokeWidth={width}
        strokeLinecap="round"
      />
    );
    return (
      <div key={zone + label} className={`flex items-center gap-4 ${big ? "sm:col-span-2" : "border-t border-hair pt-4"}`}>
        <svg width={big ? 116 : 72} height={big ? 116 : 72} viewBox="0 0 100 100" aria-hidden="true" className="flex-none">
          <circle cx={50} cy={50} r={47} fill="var(--field)" stroke="var(--line-control)" strokeWidth={2} />
          {Array.from({ length: 12 }, (_, i) => (
            <line
              key={i}
              x1={50 + 40 * Math.sin((i * Math.PI) / 6)}
              y1={50 - 40 * Math.cos((i * Math.PI) / 6)}
              x2={50 + 44 * Math.sin((i * Math.PI) / 6)}
              y2={50 - 44 * Math.cos((i * Math.PI) / 6)}
              stroke="var(--ink-3)"
              strokeWidth={i % 3 ? 1 : 2.4}
            />
          ))}
          {hand(h, 24, 3.6, "var(--ink)")}
          {hand(m, 34, 2.4, "var(--ink)")}
          {hand(s, 38, 1, "var(--ink)")}
          <circle cx={50} cy={50} r={3} fill="var(--ink)" />
        </svg>
        <div className="min-w-0">
          <p className="truncate text-sm text-ink-2">{label}</p>
          <p className={`num font-semibold ${big ? "text-4xl" : "text-xl"}`}>
            {String(w.hour).padStart(2, "0")}:{String(w.minute).padStart(2, "0")}
            <span className="text-ink-3">:{String(w.second).padStart(2, "0")}</span>
          </p>
          <p className="num text-xs text-ink-3">{offsetText(offsetMinutes(now, zone))}</p>
          {open && <Badge tone="up">{L("الجلسة مفتوحة", "Session open")}</Badge>}
        </div>
      </div>
    );
  };
  return (
    <>
      <PageHead title={L("ساعة التداول", "Trading clock")} sub={d.day(now)} />
      <div className="grid gap-x-8 gap-y-8 sm:grid-cols-2 xl:grid-cols-4">
        {face(`${L("توقيتك", "Your time")} · ${tz.split("/").pop()!.replace(/_/g, " ")}`, tz, true)}
        {face("UTC", "UTC", true)}
        {FX_SESSIONS.map((s) => face(T(s.name), s.tz))}
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-[1fr_2fr]">
        <Card title={L("العدّاد", "Countdown")}>
          <NextSession now={now} />
        </Card>
        <Card
          title={L("جلسات اليوم", "Today's sessions")}
          actions={
            <Link className="btn-ghost" href="/tools/sessions">
              {L("التفاصيل", "Details")}
            </Link>
          }
        >
          <SessionStrip now={now} tz={tz} />
        </Card>
      </div>
      <p className="mt-3 text-xs text-ink-3">
        {L("المنطقة الزمنية تُضبط من", "Set your time zone in")}{" "}
        <Link className="underline" href="/settings">
          {L("الإعدادات", "Settings")}
        </Link>
        .
      </p>
    </>
  );
}
export function SessionsView() {
  const { L, T } = useL();
  const tz = zoneOf(useApp());
  const token = useApp((s) => s.token);
  const d = useDates();
  const now = useNow();
  const cfg = useApi<{ settings: { nyPeriod?: { split: number } } }>(token ? "/settings" : null);
  const { run } = useAction();
  const split = cfg.data?.settings.nyPeriod?.split ?? 12;
  if (!now) return <Loading />;
  const spans = sessionSpans(now - 12 * 36e5, now + 3 * 864e5);
  const year = new Date(now).getUTCFullYear();
  const today = new Date(now).toISOString().slice(0, 10);
  const holidays = [...usMarketHolidays(year), ...usMarketHolidays(year + 1)].filter((h) => h.date >= today).slice(0, 6);
  return (
    <>
      <PageHead
        title={L("الجلسات", "Sessions")}
        sub={L(
          "سيدني وطوكيو ولندن ونيويورك. الأوقات تُحسب من توقيت كل مدينة، فالتوقيت الصيفي مضبوط تلقائيًا.",
          "Sydney, Tokyo, London and New York, worked out from each city's own clock, so summer time is always right.",
        )}
      />
      <div className="grid gap-x-8 gap-y-8 lg:grid-cols-[2fr_1fr]">
        <Card title={`${L("اليوم بتوقيتك", "Today in your time")} · ${tz}`}>
          <SessionStrip now={now} tz={tz} split={split} />
          {token && (
            <label className="mt-4 flex flex-wrap items-center gap-2 border-t border-hair pt-3 text-sm text-ink-2">
              {L("الحد بين نيويورك الصباحية والمسائية (بتوقيت نيويورك)", "Boundary between New York morning and afternoon (New York time)")}
              <span className="w-20">
                <NumInput
                  value={split}
                  min={9}
                  max={16}
                  onChange={(v) =>
                    v &&
                    v >= 9 &&
                    v <= 16 &&
                    void run(() => call("PATCH", "/settings", { nyPeriod: { split: v } })).then(() => cfg.reload())
                  }
                />
              </span>
            </label>
          )}
        </Card>
        <Card title={L("الآن", "Now")}>
          <NextSession now={now} />
        </Card>
      </div>
      <Card className="mt-4" title={L("مواعيد كل جلسة", "Session times")} pad={false}>
        {/* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- a scrolling box has to be reachable from the keyboard (WCAG 2.1.1) */}
        <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={L("مواعيد كل جلسة", "Session times")}>
          <table className="table">
            <thead>
              <tr>
                <th>{L("الجلسة", "Session")}</th>
                <th>{L("بتوقيت المدينة", "City time")}</th>
                <th>{L("الفرق الحالي", "Offset now")}</th>
                <th>{L("تفتح (بتوقيتك)", "Opens (your time)")}</th>
                <th>{L("تغلق (بتوقيتك)", "Closes (your time)")}</th>
              </tr>
            </thead>
            <tbody>
              {FX_SESSIONS.map((s) => {
                const n = spans.find((x) => x.id === s.id && x.end > now);
                const off = offsetMinutes(now, s.tz);
                const jan = offsetMinutes(Date.UTC(year, 0, 5), s.tz);
                const jul = offsetMinutes(Date.UTC(year, 6, 5), s.tz);
                return (
                  <tr key={s.id}>
                    <td className="font-semibold">
                      <span className="me-2 inline-block h-2.5 w-2.5 rounded-full" style={{ background: COLORS[s.id] }} />
                      {T(s.name)}
                    </td>
                    <td className="num">
                      {String(s.open).padStart(2, "0")}:00 – {String(s.close).padStart(2, "0")}:00
                    </td>
                    <td>
                      <span className="num">{offsetText(off)}</span>{" "}
                      {jan !== jul && (
                        <span className="text-xs text-ink-3">
                          {off === Math.max(jan, jul) ? L("صيفي", "summer time") : L("شتوي", "standard time")}
                        </span>
                      )}
                    </td>
                    <td>{n ? d.full(n.start) : "—"}</td>
                    <td>{n ? d.full(n.end) : "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
      <Card className="mt-4" title={L("عطل السوق الأمريكي القادمة", "Coming US market holidays")}>
        <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {holidays.map((h) => (
            <li key={h.date} className="flex justify-between gap-2 py-2 text-sm border-b border-hair">
              {T(h.name)}
              <span className="text-xs text-ink-3">{d.plain(h.date)}</span>
            </li>
          ))}
        </ul>
        <Note className="mt-3">
          {L(
            "محسوبة بقواعد بورصة نيويورك. وسيطك قد يعدّل ساعات الأدوات الأخرى في هذه الأيام.",
            "Worked out from the New York exchange's rules. Your broker may change hours for other instruments on these days.",
          )}
        </Note>
      </Card>
      <p className="mt-3 flex items-center gap-1.5 text-xs text-ink-3">
        <Icon name="alarm" size={13} />
        <Link className="underline" href="/tools/alarms">
          {L("أضف تذكيرًا قبل افتتاح جلسة", "Add a reminder before a session opens")}
        </Link>
      </p>
    </>
  );
}
