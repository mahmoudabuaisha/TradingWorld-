"use client";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import type { Candle } from "@tradingworld/analysis-engine";
import { can, dateKey, DEFAULT_INSTRUMENTS, findInstrument, riskBreaches, type FeedStatus, type Performance } from "@tradingworld/shared";
import { type api, type OverviewRow } from "@/lib/api";
import { call } from "@/lib/client";
import { useApi, useMounted } from "@/hooks/useApi";
import { useChartData } from "@/hooks/useChartData";
import { blank, useRecords } from "@/hooks/useRecords";
import { hms } from "@/store/useTimer";
import { useApp, zoneOf } from "@/store/useApp";
import { Icon } from "../Icon";
import {
  Bar,
  Card,
  Checks,
  confirm,
  DemoMark,
  Dialog,
  Empty,
  Failed,
  fmt,
  Loading,
  money,
  Note,
  PlainCards,
  Segments,
  signClass,
  signed,
  Switch,
  useAction,
  useDates,
  useL,
} from "../ui/kit";
import { Fields, type FieldDef, type Words } from "../ui/form";
import { TimeframeBar } from "../chart/TimeframeBar";
import { TradingChart } from "../chart/TradingChart";
import { CoachPanel } from "../learn/pages";
import { LEVEL } from "../learn/library";
import { PlacementCard } from "../account/Placement";
import { IMPORTANCE, useEvents } from "../markets/CalendarView";
import { CLASS, FeedBadge, regimeText } from "../markets/MarketsView";
import type { DemoAcc, Trade } from "../journal/trades";
import { NextSession } from "../tools/TradingClock";
import { useRiskRules } from "../tools/RiskCalculator";
import { TaskRow, useRoutine } from "../work/RoutineView";
import { useNow } from "../shell/SheetBar";

type Level = keyof typeof LEVEL;
const EMPTY = "—";

// ── the prices: a strip to pick from and the chart of the one picked
/** A number that flashes in place when it changes: green up, red down. Nothing around it moves. */
function Price({ value, digits, className = "" }: { value?: number; digits: number; className?: string }) {
  const last = useRef(value);
  const [hit, setHit] = useState<{ n: number; dir: "up" | "down" }>();
  useEffect(() => {
    const was = last.current;
    last.current = value;
    if (was !== undefined && value !== undefined && was !== value)
      setHit((h) => ({ n: (h?.n ?? 0) + 1, dir: value > was ? "up" : "down" }));
  }, [value]);
  return (
    <span key={hit?.n} data-dir={hit?.dir} className={`num flash ${className}`}>
      {value === undefined ? EMPTY : value.toFixed(digits)}
    </span>
  );
}
/** Up or down by arrow, sign and colour together. */
function Delta({ diff, pct, digits, short, wait }: { diff?: number; pct?: number; digits: number; short?: boolean; wait?: boolean }) {
  const { L } = useL();
  if (wait) return <span className="text-ink-2">{EMPTY}</span>;
  if (diff === undefined || pct === undefined) return <span className="text-ink-2">{L("التغير غير متاح", "Change unavailable")}</span>;
  return (
    <span className={`num whitespace-nowrap ${signClass(diff)}`}>
      {diff > 0 ? "▲ " : diff < 0 ? "▼ " : ""}
      {short ? `${signed(pct, 2)}%` : `${signed(diff, digits)} (${signed(pct, 2)}%)`}
    </span>
  );
}
type SavedLevel = { price: number; label: string };
/** An instrument against yesterday's close, and the saved levels it is touching. */
function useChange(symbol: string, levels: SavedLevel[]) {
  const q = useApi<{ candles: Candle[]; feed: FeedStatus }>(`/candles?symbol=${symbol}&timeframe=1d&limit=3`, 60_000);
  const [prev, day] = q.data?.candles.slice(-2) ?? [];
  const diff = prev && day ? day.close - prev.close : undefined;
  const near = day
    ? levels.filter((l) => (l.price >= day.low && l.price <= day.high) || Math.abs(l.price - day.close) / day.close < 0.003).slice(0, 3)
    : [];
  return { q, prev, day, diff, pct: diff !== undefined && prev ? (diff / prev.close) * 100 : undefined, near };
}
/** The user's own levels for an instrument: from saved analyses and from active alerts. */
function useLevels() {
  const { L } = useL();
  const token = useApp((s) => s.token);
  const analyses = useRecords("analysis");
  const alerts = useApi<{ alerts: { symbol: string; price?: number; active: boolean }[] }>(token ? "/alerts" : null);
  return (s: string): SavedLevel[] => [
    ...analyses.items
      .filter((a) => a.data.symbol === s)
      .flatMap((a) => a.data.levels.map((l) => ({ price: l.price, label: l.label || a.data.title }))),
    ...(alerts.data?.alerts
      .filter((a) => a.symbol === s && a.active && a.price)
      .map((a) => ({ price: a.price!, label: L("تنبيه", "Alert") })) ?? []),
  ];
}
const mark = (f?: FeedStatus) => f && <FeedBadge state={f.state} provider={f.transport === "synthetic" ? "demo" : f.provider} />;

function Tick({ symbol, levels, on, own, pick }: { symbol: string; levels: SavedLevel[]; on: boolean; own: boolean; pick: () => void }) {
  const { L, ar } = useL();
  const inst = findInstrument(symbol);
  const p = inst?.pricePrecision ?? 2;
  const c = useChange(symbol, levels);
  return (
    <li className="flex-none border-e border-hair">
      <button
        type="button"
        onClick={pick}
        aria-pressed={on}
        title={ar ? inst?.nameAr : inst?.name}
        className={`h-full min-w-[132px] px-3.5 py-2 text-start outline-offset-[-2px] transition hover:bg-hover ${on ? "bg-sheet" : ""}`}
      >
        <span className={`flex items-center justify-between gap-2 text-xs ${on ? "font-semibold text-ink" : "text-ink-2"}`}>
          <bdi className="num">{symbol}</bdi>
          {c.near.length > 0 && <span className="text-ink">{L("عند مستوى", "At a level")}</span>}
        </span>
        <span className="mt-0.5 flex items-baseline justify-between gap-3">
          <Price value={c.day?.close} digits={p} className="text-base font-semibold" />
          <span className="text-xs">
            <Delta diff={c.diff} pct={c.pct} digits={p} short wait={c.q.loading && !c.q.data} />
          </span>
        </span>
        {own && <span className="mt-1 block">{mark(c.q.data?.feed)}</span>}
      </button>
    </li>
  );
}
function Strip({ feeds }: { feeds?: FeedStatus[] }) {
  const { L } = useL();
  const { watchlist, symbol, setSymbol } = useApp();
  const levels = useLevels();
  const list = watchlist.slice(0, 8);
  // one mark for the strip; only a strip that mixes sources says it per instrument
  const own = new Set(list.map((s) => feeds?.find((f) => f.symbol === s)?.provider)).size > 1;
  return (
    <section aria-label={L("التغير منذ إغلاق الأمس", "Change since yesterday's close")}>
      <div className="mb-1.5 flex min-h-[26px] flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-2">
        <h2>{L("منذ إغلاق الأمس", "Since yesterday's close")}</h2>
        {!own && mark(feeds?.find((f) => f.symbol === list[0]))}
        <Link className="ms-auto hover:text-ink hover:underline" href="/markets">
          {L("كل الأسواق", "All markets")}
        </Link>
      </div>
      {list.length ? (
        <ul className="flex min-h-[64px] overflow-x-auto border-y border-hair">
          {list.map((s) => (
            <Tick key={s} symbol={s} levels={levels(s)} on={s === symbol} own={own} pick={() => setSymbol(s)} />
          ))}
        </ul>
      ) : (
        <p className="border-y border-hair py-3 text-sm text-ink-2">
          {L("قائمة متابعتك فارغة.", "Your watchlist is empty.")}{" "}
          <Link className="text-ink underline underline-offset-4" href="/markets">
            {L("اختر أصولًا", "Choose instruments")}
          </Link>
        </p>
      )}
    </section>
  );
}
function DayChart() {
  const { L, ar, locale } = useL();
  const d = useDates();
  const { symbol, timeframe, sources } = useApp();
  const [frame, setFrame] = useState<string>(timeframe);
  const inst = findInstrument(symbol);
  const p = inst?.pricePrecision ?? 2;
  const q = useChartData(symbol, frame, sources[symbol]);
  const c = useChange(symbol, useLevels()(symbol));
  const row = useApi<{ rows: OverviewRow[] }>(`/overview?symbols=${symbol}`, 60_000).data?.rows[0];
  const last = q.live?.close ?? q.candles.at(-1)?.close ?? c.day?.close;
  const diff = last !== undefined && c.prev ? last - c.prev.close : undefined;
  const fact = (k: string, v: ReactNode) => (
    <span className="whitespace-nowrap">
      {k} <span className="text-ink">{v}</span>
    </span>
  );
  return (
    <section className="flex min-w-0 flex-col" aria-label={L("شارت اليوم", "Today's chart")}>
      <div className="flex min-h-[56px] flex-wrap items-end gap-x-4 gap-y-1 pb-2">
        <div>
          <h2 className="flex min-h-[26px] items-center gap-2 text-sm text-ink-2">
            {ar ? inst?.nameAr : inst?.name} <bdi className="num">{symbol}</bdi> {mark(q.feed)}
          </h2>
          <p className="flex flex-col gap-x-3 sm:flex-row sm:items-baseline">
            <Price value={last} digits={p} className="text-[34px] font-semibold leading-[42px]" />
            <span className="text-base">
              <Delta
                diff={diff}
                pct={diff !== undefined && c.prev ? (diff / c.prev.close) * 100 : undefined}
                digits={p}
                wait={c.q.loading && !c.q.data}
              />
            </span>
          </p>
        </div>
        <div className="ms-auto flex items-center gap-2">
          <TimeframeBar value={frame} onChange={setFrame} />
          <Link href={`/chart?symbol=${symbol}`} className="btn-ghost whitespace-nowrap">
            {L("مركز التحليل", "Analysis")}
          </Link>
        </div>
      </div>
      <div className="relative h-[300px] border-y border-hair md:h-auto md:min-h-[400px] md:flex-1">
        {q.error ? (
          <div className="p-3">
            <Failed error={new Error(q.error)} retry={() => void q.load()} />
          </div>
        ) : !q.candles.length ? (
          q.loading ? (
            <div className="skeleton h-full" aria-busy="true" />
          ) : (
            <p className="p-4 text-sm text-ink-2">{L("لا شموع لهذا الأصل على هذا الفريم.", "No candles for this instrument here.")}</p>
          )
        ) : (
          <div className="absolute inset-0">
            <TradingChart candles={q.candles} liveCandle={q.live} precision={p} stepSeconds={q.frame.step} locale={locale} />
          </div>
        )}
      </div>
      {/* the line keeps its height while the numbers load */}
      <p className="flex min-h-[58px] sm:min-h-[36px] flex-wrap content-start items-center gap-x-5 gap-y-1 pt-2 text-xs text-ink-2">
        {c.day && fact(L("مدى اليوم", "Day range"), <bdi className="num">{`${c.day.low.toFixed(p)} – ${c.day.high.toFixed(p)}`}</bdi>)}
        {c.prev &&
          fact(
            L("إغلاق سابق", "Previous close"),
            <>
              <span className="num">{c.prev.close.toFixed(p)}</span> <span className="text-ink-2">{d.date(c.prev.time * 1000)}</span>
            </>,
          )}
        {row?.regime && fact(L("الحالة", "State"), regimeText(row.regime, ar))}
        {row?.volatility === "HIGH" && <span className="text-ink">{L("تقلب مرتفع", "High volatility")}</span>}
        {c.near.map((l) => (
          <span key={`${l.label}${l.price}`}>
            {fact(
              L("قريب من", "Near"),
              <>
                {l.label} <span className="num">{l.price.toFixed(p)}</span>
              </>,
            )}
          </span>
        ))}
      </p>
    </section>
  );
}
// ── plan of the day
const PLAN: FieldDef[] = [
  { name: "assets", label: ["أصول اليوم", "Today's instruments"], type: "symbols" },
  { name: "timeframes", label: ["الفريمات الكبيرة", "Higher timeframes"], type: "timeframes" },
  {
    name: "bias",
    label: ["الاتجاه المبدئي", "First bias"],
    type: "select",
    half: true,
    options: [
      ["unclear", "غير واضح", "Unclear"],
      ["bullish", "صاعد", "Bullish"],
      ["bearish", "هابط", "Bearish"],
      ["neutral", "محايد", "Neutral"],
    ],
  },
  { name: "news", label: ["أخبار أنتبه لها", "News to watch"], type: "text", half: true },
  { name: "levels", label: ["المستويات المهمة", "Key levels"], type: "area" },
  { name: "bull", label: ["السيناريو الصاعد", "Bullish scenario"], type: "area" },
  { name: "bear", label: ["السيناريو الهابط", "Bearish scenario"], type: "area" },
  { name: "confirm", label: ["شروط التأكيد", "Confirmation"], type: "area" },
  { name: "cancel", label: ["شروط الإلغاء", "Cancellation"], type: "area" },
];
const CHECKS: [string, ...Words][] = [
  ["rules", "شروط استراتيجيتي متحققة", "My strategy's conditions are met"],
  ["risk", "حسبت المخاطرة وحجم الصفقة", "I calculated risk and size"],
  ["limit", "لم أصل حد الخسارة اليومي", "I'm within the daily loss limit"],
  ["news", "لا خبر قوي قريب", "No major news close by"],
];
const WAIT: [string, ...Words][] = [
  ["missing", "شرط أساسي غائب", "A key condition is missing"],
  ["news", "خبر قوي قريب", "Major news is close"],
  ["unclear", "حركة غير واضحة", "Price action is unclear"],
  ["tired", "تعب أو فقدان تركيز", "Tired or unfocused"],
];
function usePlan() {
  const app = useApp();
  const date = dateKey(Date.now(), zoneOf(app));
  const q = useRecords("dayPlan", 60);
  const rec = q.items.find((r) => r.data.date === date);
  return { q, date, rec, data: rec?.data ?? blank("dayPlan", { date }) };
}
function Plan() {
  const { L } = useL();
  const d = useDates();
  const { q, rec, data } = usePlan();
  const [edit, setEdit] = useState<Record<string, unknown>>();
  const [close, setClose] = useState<Record<string, unknown>>();
  const { busy, run } = useAction();
  const save = (p: Partial<typeof data>, done?: string) => run(() => q.save({ ...data, ...p }, rec), done);
  const stop = async () => {
    const reason = await confirm({
      title: L("التوقف عن التداول اليوم؟", "Stop trading for today?"),
      text: L(
        "يُسجَّل قرارك في خطة اليوم وتظهر رسالة توقف حتى الغد.",
        "It is recorded in today's plan and a stop notice shows until tomorrow.",
      ),
      reason: L("السبب", "Why"),
      yes: L("أتوقف اليوم", "I stop for today"),
    });
    if (reason !== false) void save({ stopped: { at: Date.now(), reason } });
  };
  const checked = CHECKS.filter(([k]) => data.checks[k]).length;
  return (
    <section className="card flex min-w-0 flex-col p-4">
      <div className="mb-3 flex min-h-[34px] items-center justify-between gap-2">
        <h2 className="text-base font-semibold">{L("خطة اليوم", "Today's plan")}</h2>
        {rec && (
          <button className="btn-ghost" onClick={() => setEdit({ ...data })}>
            {L("تعديل", "Edit")}
          </button>
        )}
      </div>
      {data.stopped && (
        <Note tone="down" icon="warning" className="mb-3">
          {L("قررت التوقف اليوم", "You decided to stop today")} ({d.time(data.stopped.at)}): {data.stopped.reason}{" "}
          <button className="underline" onClick={() => void save({ stopped: undefined })}>
            {L("تراجع", "Undo")}
          </button>
        </Note>
      )}
      {rec && (data.bull || data.bear || data.levels || data.assets.length > 0) ? (
        <dl className="mb-4 space-y-2 text-sm">
          {data.assets.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {data.assets.map((s) => (
                <Link key={s} className="chip num hover:border-control" href={`/chart?symbol=${s}`}>
                  {s}
                </Link>
              ))}
              {data.timeframes.map((t) => (
                <span key={t} className="chip num">
                  {t}
                </span>
              ))}
            </div>
          )}
          {(
            [
              [L("صاعد", "Bullish"), data.bull, "text-up-ink"],
              [L("هابط", "Bearish"), data.bear, "text-down-ink"],
              [L("التأكيد", "Confirm"), data.confirm, ""],
              [L("الإلغاء", "Cancel"), data.cancel, ""],
              [L("المستويات", "Levels"), data.levels, ""],
            ] as const
          )
            .filter(([, v]) => v)
            .map(([k, v, c]) => (
              <div key={k} className="grid grid-cols-[70px_1fr] gap-2">
                <dt className={`text-xs ${c || "text-ink-3"}`}>{k}</dt>
                <dd className="whitespace-pre-line">{v}</dd>
              </div>
            ))}
        </dl>
      ) : (
        <p className="mb-3 text-sm text-ink-2">
          {L(
            "لا خطة لليوم بعد. القرار عند غياب الشروط هو الانتظار.",
            "No plan for today yet. Without conditions, the decision is to wait.",
          )}
        </p>
      )}
      {!rec && (
        <button className="btn mb-4 w-full" onClick={() => setEdit({ ...data })}>
          {L("اكتب خطة اليوم", "Write today's plan")}
        </button>
      )}
      <p className="label">
        {L("قبل أي صفقة", "Before any trade")}{" "}
        <span className="num">
          {checked}/{CHECKS.length}
        </span>
      </p>
      <div className="space-y-1.5">
        {CHECKS.map(([k, a, e]) => (
          <label key={k} className="flex cursor-pointer items-center gap-2.5 text-sm">
            <input
              type="checkbox"
              disabled={busy}
              checked={!!data.checks[k]}
              onChange={() => void save({ checks: { ...data.checks, [k]: !data.checks[k] } })}
            />
            {L(a, e)}
          </label>
        ))}
      </div>
      <p className="label mt-4">{L("أسباب للانتظار الآن", "Reasons to wait now")}</p>
      <Checks options={WAIT.map(([id, a, e]) => ({ id, label: L(a, e) }))} value={data.wait} onChange={(wait) => void save({ wait })} />
      {data.wait.length > 0 && (
        <Note tone="warn" className="mt-2">
          {L("بحسب خطتك أنت: انتظر.", "By your own plan: wait.")}
        </Note>
      )}
      <div className="mt-auto flex flex-wrap gap-2 pt-4">
        {!data.stopped && (
          <button className="btn-danger" disabled={busy} onClick={() => void stop()}>
            {L("أتوقف اليوم", "Stop for today")}
          </button>
        )}
        <button className="btn-line" onClick={() => setClose({ ...data })}>
          {data.closed ? L("مراجعة نهاية اليوم ✓", "End-of-day review ✓") : L("مراجعة نهاية اليوم", "End-of-day review")}
        </button>
      </div>
      {edit && (
        <Dialog
          wide
          title={L("خطة اليوم", "Today's plan")}
          onClose={() => setEdit(undefined)}
          footer={
            <button
              className="btn"
              disabled={busy}
              onClick={() => void save(edit as typeof data, L("حُفظت الخطة", "Plan saved")).then((r) => r && setEdit(undefined))}
            >
              {L("حفظ", "Save")}
            </button>
          }
        >
          <Fields defs={PLAN} data={edit} onChange={setEdit} />
        </Dialog>
      )}
      {close && (
        <Dialog
          title={L("مراجعة نهاية اليوم", "End-of-day review")}
          onClose={() => setClose(undefined)}
          footer={
            <button
              className="btn"
              disabled={busy}
              onClick={() =>
                void save({ ...(close as typeof data), closed: true }, L("أُغلق اليوم", "Day closed")).then((r) => r && setClose(undefined))
              }
            >
              {L("إغلاق اليوم", "Close the day")}
            </button>
          }
        >
          <Fields
            defs={[
              { name: "kept", label: ["ما التزمت به", "What I kept to"], type: "area" },
              { name: "mistakes", label: ["ما أخطأت فيه", "What went wrong"], type: "area" },
              { name: "tomorrow", label: ["ما سأحسنه غدًا", "What I'll improve tomorrow"], type: "area" },
            ]}
            data={close}
            onChange={setClose}
          />
          <div className="mt-3 flex flex-wrap gap-3 text-sm">
            {(
              [
                ["/journal", "السجل", "Journal"],
                ["/memory", "الذاكرة", "Memory"],
                ["/goals", "الأهداف", "Goals"],
              ] as const
            ).map(([h, a, e]) => (
              <Link key={h} className="text-ink underline underline-offset-4" href={h}>
                {L(a, e)}
              </Link>
            ))}
          </div>
        </Dialog>
      )}
    </section>
  );
}
// ── risk and demo
function Risk() {
  const { L } = useL();
  const app = useApp();
  const { rules } = useRiskRules();
  const acc = useApi<{ accounts: DemoAcc[] }>("/demo/accounts", 30_000);
  const j = useApi<{ trades: Trade[] }>("/journal?mode=demo", 60_000);
  const [id, setId] = useState<string>();
  const a = acc.data?.accounts.find((x) => x.id === id) ?? acc.data?.accounts[0];
  const f = useMemo(() => new Intl.DateTimeFormat("en-CA", { timeZone: zoneOf(app) }), [app]);
  if (!acc.data)
    return (
      <Card title={L("المخاطر والديمو", "Risk and demo")}>
        <Loading rows={1} />
      </Card>
    );
  if (!a)
    return (
      <Card title={L("المخاطر والديمو", "Risk and demo")}>
        <Empty
          icon="monitor"
          title={L("لا حساب تجريبي بعد", "No demo account yet")}
          text={L("رصيد وهمي لاختبار خطتك، بلا أموال حقيقية.", "Virtual money to test your plan; nothing real.")}
          action={
            <Link className="btn-line" href="/journal/tracker">
              {L("إنشاء حساب ديمو", "Create a demo account")}
            </Link>
          }
        />
      </Card>
    );
  const s = a.summary;
  const usedPct = s.equity ? ((s.openRisk ?? 0) / s.equity) * 100 : 0;
  const cap = rules?.perDayPercent;
  const today = f.format(Date.now());
  const over =
    rules && j.data ? riskBreaches(j.data.trades, rules, (t) => f.format(t * 1000), a.startBalance).filter((b) => b.day === today) : [];
  return (
    <Card
      title={L("المخاطر والديمو", "Risk and demo")}
      actions={
        <>
          {acc.data.accounts.length > 1 && (
            <select
              className="input !min-h-[32px] w-36 !py-0.5"
              aria-label={L("الحساب", "Account")}
              value={a.id}
              onChange={(e) => setId(e.target.value)}
            >
              {acc.data.accounts.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
          )}
          <DemoMark />
        </>
      }
    >
      <div className="flex flex-wrap gap-x-8 gap-y-2">
        <div>
          <span className="text-xs text-ink-3">{L("حقوق الملكية", "Equity")}</span>
          <p className="num text-base font-semibold">{money(s.equity, a.currency)}</p>
        </div>
        <div>
          <span className="text-xs text-ink-3">{L("ربح/خسارة مفتوحة", "Open result")}</span>
          <p className={`num text-base font-semibold ${signClass(s.unrealized)}`}>{money(s.unrealized, a.currency, true)}</p>
        </div>
      </div>
      <div className="mt-3">
        <p className="mb-1 flex justify-between text-xs text-ink-2">
          {L("المخاطرة المستخدمة الآن", "Risk in use now")}
          <span className="num">
            {fmt(usedPct, 2)}% {cap ? `/ ${cap}%` : ""}
          </span>
        </p>
        <Bar value={cap ? Math.min(100, (usedPct / cap) * 100) : 0} />
        {cap && usedPct >= cap * 0.8 ? (
          <Note className="mt-2" tone={usedPct > cap ? "down" : "warn"}>
            {usedPct > cap
              ? L("تجاوزت حدك اليومي.", "You're over your daily limit.")
              : L("تقترب من حدك اليومي.", "You're close to your daily limit.")}
          </Note>
        ) : null}
        {over.length > 0 && (
          <Note className="mt-2" tone="down">
            {L("تجاوزت حدودك اليوم", "You crossed your limits today")} <span className="num">{over.length}×</span>
          </Note>
        )}
        {!rules?.perTradePercent && (
          <Link className="mt-2 block text-xs text-ink underline underline-offset-4" href="/profile?tab=risk">
            {L("ضع حد المخاطرة لكل صفقة ولكل يوم", "Set your limit per trade and per day")}
          </Link>
        )}
      </div>
      <div className="mt-4 flex gap-2">
        <Link className="btn-line flex-1" href="/tools/position">
          {L("حجم الصفقة", "Position size")}
        </Link>
        <Link className="btn-line flex-1" href="/journal/tracker">
          {L("الديمو", "Demo")} ({s.open})
        </Link>
      </div>
    </Card>
  );
}
/** The strip above the page draws the day; here are the countdowns. */
function Sessions() {
  const { L } = useL();
  const now = useNow(1000);
  return (
    <Card
      title={L("الجلسات", "Sessions")}
      actions={
        <Link className="btn-ghost" href="/tools/sessions">
          {L("التفاصيل", "Details")}
        </Link>
      }
    >
      {now ? <NextSession now={now} /> : <Loading rows={1} />}
    </Card>
  );
}
function Events() {
  const { L, T } = useL();
  const d = useDates();
  const now = useNow(1000) ?? Date.now();
  const q = useEvents(1);
  const news = useApi<{ items: { id: string; title: { ar?: string; en?: string }; source: string; url: string; publishedAt: number }[] }>(
    "/news",
    300_000,
  );
  const ev = [...(q.data?.events ?? [])].sort((a, b) => a.at - b.at).slice(0, 6);
  const nextId = ev.find((e) => e.at > now)?.id;
  return (
    <Card
      title={L("أحداث اليوم والأخبار", "Today's events and news")}
      actions={
        <Link className="btn-ghost" href="/calendar">
          {L("التقويم", "Calendar")}
        </Link>
      }
    >
      {!q.data ? (
        <Loading rows={1} />
      ) : (
        <ul className="divide-y divide-hair">
          {ev.map((e) => {
            const next = e.id === nextId;
            return (
              <li
                key={e.id}
                className={`flex gap-3 py-2 text-sm ${next ? "-mx-2 rounded bg-sheet px-2" : ""} ${e.at <= now ? "text-ink-2" : ""}`}
              >
                <span className="num w-11 flex-none font-semibold">{d.time(e.at)}</span>
                <span className="min-w-0 flex-1">
                  <span className={`block ${next ? "font-semibold" : ""}`}>{T(e.title as { ar: string; en: string })}</span>
                  <span className="flex flex-wrap gap-x-3 text-xs text-ink-2">
                    <span>
                      <bdi className="num">{e.currency}</bdi>، {L("تأثير", "impact")}{" "}
                      {L(IMPORTANCE[e.importance][0], IMPORTANCE[e.importance][1])}
                    </span>
                    {(
                      [
                        [L("فعلي", "actual"), e.actual],
                        [L("متوقع", "forecast"), e.forecast],
                        [L("سابق", "previous"), e.previous],
                      ] as const
                    ).map(([k, v]) => (
                      <span key={k}>
                        {k} <bdi className="num">{v || EMPTY}</bdi>
                      </span>
                    ))}
                  </span>
                </span>
                <span className="num flex-none text-xs">{e.at > now ? hms((e.at - now) / 1000) : L("صدر", "Out")}</span>
              </li>
            );
          })}
          {!ev.length && (
            <li className="py-2 text-sm text-ink-3">
              {L(
                "لا أحداث مسجلة لليوم. لا نعرض أرقامًا بلا مصدر.",
                "No events recorded for today. We don't show numbers without a source.",
              )}
            </li>
          )}
        </ul>
      )}
      {!!news.data?.items.length && (
        <ul className="mt-2 border-t border-hair pt-2">
          {news.data.items.slice(0, 3).map((n) => (
            <li key={n.id}>
              <a
                className="flex justify-between gap-3 py-1.5 text-sm hover:underline"
                href={n.url}
                target="_blank"
                rel="noopener noreferrer"
              >
                <span className="truncate">{T(n.title as { ar: string; en: string })}</span>
                <span className="whitespace-nowrap text-xs text-ink-3">{n.source}</span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
function Routine() {
  const { L } = useL();
  const app = useApp();
  const r = useRoutine();
  const date = dateKey(Date.now(), zoneOf(app));
  const due = r.due(date);
  const done = due.filter((t) => r.logOf(t.id, date)?.data.status === "done").length;
  return (
    <Card
      title={L("روتين اليوم", "Today's routine")}
      actions={
        <span className="num text-sm text-ink-3">
          {done}/{due.length}
        </span>
      }
    >
      {due.length ? (
        <>
          <Bar value={(done / due.length) * 100} />
          <ul className="mt-2 divide-y divide-hair">
            {due.slice(0, 6).map((t) => (
              <TaskRow key={t.id} t={t} date={date} r={r} />
            ))}
          </ul>
        </>
      ) : (
        <Empty
          icon="calendar"
          title={L("لا مهام اليوم", "No tasks today")}
          action={
            <Link className="btn-line" href="/routine">
              {L("بناء روتيني", "Build my routine")}
            </Link>
          }
        />
      )}
    </Card>
  );
}
function Analyses() {
  const { L } = useL();
  const app = useApp();
  const d = useDates();
  const q = useRecords("analysis");
  const today = dateKey(Date.now(), zoneOf(app));
  const list = q.items.filter((a) => dateKey(a.createdAt, zoneOf(app)) === today);
  const BIAS: Record<string, [string, string, string]> = {
    bullish: ["صاعد", "Bullish", "text-up-ink"],
    bearish: ["هابط", "Bearish", "text-down-ink"],
    neutral: ["محايد", "Neutral", "text-ink-3"],
  };
  return (
    <Card
      title={L("تحليلات اليوم", "Today's analyses")}
      actions={
        <Link className="btn-ghost" href="/snapshots?tab=analysis">
          {L("الكل", "All")}
        </Link>
      }
    >
      {list.length ? (
        <ul className="divide-y divide-hair">
          {list.slice(0, 5).map((a) => (
            <li key={a.id}>
              <Link href={`/chart?analysis=${a.id}`} className="block py-2.5 hover:underline">
                <span className="flex items-center gap-2 text-sm">
                  <b className="num">
                    {a.data.symbol} {a.data.timeframe}
                  </b>
                  <span className="min-w-0 flex-1 truncate">{a.data.title}</span>
                  <span className={BIAS[a.data.bias]![2]}>{L(BIAS[a.data.bias]![0], BIAS[a.data.bias]![1])}</span>
                </span>
                {a.data.cancel && (
                  <span className="mt-1 block truncate text-xs text-ink-3">
                    {L("يُلغى إذا", "Cancelled if")}: {a.data.cancel}
                  </span>
                )}
                <span className="text-xs text-ink-3">
                  {d.time(a.createdAt)} · {L("قارنه بما حدث", "Compare with what happened")}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <Empty
          icon="analysis"
          title={L("لم تحفظ تحليلًا اليوم", "No analysis saved today")}
          action={
            <Link className="btn-line" href="/chart">
              {L("إلى الشارت", "To the chart")}
            </Link>
          }
        />
      )}
    </Card>
  );
}
function JournalCard() {
  const { L } = useL();
  const [mode, setMode] = useState<"real" | "demo">("demo");
  const q = useApi<{ performance: Performance }>(`/performance?mode=${mode}`);
  const all = useApi<{ trades: Trade[] }>(`/journal?mode=${mode}`);
  const p = q.data?.performance;
  const open = all.data?.trades.filter((t) => t.status === "open").length;
  const cell = (k: string, v: ReactNode) => (
    <div>
      <span className="block text-xs text-ink-3">{k}</span>
      <span className="num text-base font-semibold">{v}</span>
    </div>
  );
  return (
    <Card
      title={L("سجل التداول", "Trading journal")}
      actions={
        <>
          {mode === "demo" && <DemoMark />}
          <Segments
            label={L("النوع", "Kind")}
            value={mode}
            onChange={setMode}
            items={[
              { id: "demo", label: L("تجريبي", "Demo") },
              { id: "real", label: L("حقيقي", "Real") },
            ]}
          />
        </>
      }
    >
      {!p ? (
        <Loading rows={1} />
      ) : p.n || open ? (
        <div className="grid grid-cols-2 gap-3">
          {cell(L("مفتوحة", "Open"), open ?? EMPTY)}
          {cell(L("مغلقة", "Closed"), p.n)}
          {cell(L("مجموع R", "Total R"), <span className={signClass(p.totalR)}>{fmt(p.totalR)}</span>)}
          {cell(L("الالتزام بالخطة", "Plan followed"), p.planRate === null ? EMPTY : `${Math.round(p.planRate * 100)}%`)}
        </div>
      ) : (
        <p className="text-sm text-ink-3">
          {L(
            "لا صفقات مسجلة بعد، ولا نعرض نتائج حتى تسجل نشاطًا.",
            "No trades recorded yet; no results are shown until there is activity.",
          )}
        </p>
      )}
      <div className="mt-4 flex gap-2">
        <Link className="btn-line flex-1" href="/journal">
          {L("السجل", "Journal")}
        </Link>
        <Link className="btn-line flex-1" href="/journal/performance">
          {L("الأداء", "Performance")}
        </Link>
      </div>
    </Card>
  );
}
function Markets() {
  const { L, ar } = useL();
  const [cls, setCls] = useState<string>("metal");
  const classes = [...new Set(DEFAULT_INSTRUMENTS.map((i) => i.assetClass))];
  const symbols = DEFAULT_INSTRUMENTS.filter((i) => i.assetClass === cls).map((i) => i.symbol);
  const q = useApi<{ rows: OverviewRow[] }>(`/overview?symbols=${symbols.join(",")}`, 60_000);
  const feeds = useApi<Awaited<ReturnType<typeof api.feeds>>>("/feeds", 30_000);
  return (
    <Card title={L("نظرة على الأسواق", "Markets at a glance")} actions={mark(feeds.data?.feeds.find((f) => f.symbol === symbols[0]))}>
      <div className="mb-3 flex flex-wrap gap-1.5">
        {classes.map((c) => (
          <button key={c} className={`chip ${c === cls ? "sel" : ""}`} aria-pressed={c === cls} onClick={() => setCls(c)}>
            {L(...CLASS[c])}
          </button>
        ))}
      </div>
      {!q.data ? (
        <Loading rows={1} />
      ) : (
        <>
          <p className="flex justify-between text-xs text-ink-2">
            {L("السعر", "Price")} <span>{L("التغير خلال 24 ساعة", "24h change")}</span>
          </p>
          <ul className="divide-y divide-hair">
            {q.data.rows.map((r) => (
              <li key={r.symbol}>
                <Link href={`/chart?symbol=${r.symbol}`} className="flex items-baseline gap-3 py-1.5 text-sm hover:bg-hover">
                  <span className="min-w-0 flex-1 truncate">{ar ? findInstrument(r.symbol)?.nameAr : r.symbol}</span>
                  <span className="num font-semibold">{r.price?.toFixed(r.precision ?? 2) ?? L("غير متاح", "Unavailable")}</span>
                  <span className={`num w-20 text-end text-xs ${signClass(r.changePct)}`}>
                    {r.changePct === undefined ? "" : `${r.changePct > 0 ? "▲ " : r.changePct < 0 ? "▼ " : ""}${signed(r.changePct, 2)}%`}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </Card>
  );
}
function Shortcuts() {
  const { L } = useL();
  const links: [string, ...Words][] = [
    ["/scanner", "الفاحص", "Scanner"],
    ["/confluence", "توافق التحليل", "Confluence"],
    ["/lab/strategy", "مختبر الاستراتيجية", "Strategy lab"],
    ["/lab/replay", "إعادة السوق", "Replay"],
    ["/market-map", "خريطة الأسواق", "Market map"],
    ["/strategies", "استراتيجياتي", "Strategies"],
  ];
  return (
    <Card title={L("أدوات متقدمة", "Advanced tools")}>
      <ul className="grid grid-cols-2 gap-x-4">
        {links.map(([h, a, e]) => (
          <li key={h}>
            <Link href={h} className="flex min-h-[34px] items-center text-sm text-ink-2 hover:text-ink hover:underline">
              {L(a, e)}
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  );
}
const CARDS: Record<string, { words: Words; el: ReactNode; signed?: boolean }> = {
  changed: { words: ["الأسعار والشارت", "Prices and chart"], el: null },
  sessions: { words: ["الجلسات", "Sessions"], el: <Sessions /> },
  plan: { words: ["خطة اليوم", "Plan"], el: null, signed: true },
  risk: { words: ["المخاطر والديمو", "Risk and demo"], el: <Risk />, signed: true },
  coach: { words: ["المدرب الذكي", "AI coach"], el: <CoachPanel compact /> },
  level: { words: ["مستواي", "My level"], el: <PlacementCard />, signed: true },
  routine: { words: ["الروتين", "Routine"], el: <Routine />, signed: true },
  events: { words: ["الأحداث والأخبار", "Events and news"], el: <Events /> },
  analyses: { words: ["تحليلات اليوم", "Analyses"], el: <Analyses />, signed: true },
  journal: { words: ["سجل التداول", "Journal"], el: <JournalCard />, signed: true },
  markets: { words: ["الأسواق", "Markets"], el: <Markets /> },
  tools: { words: ["أدوات متقدمة", "Advanced tools"], el: <Shortcuts /> },
};
/** these two are the top of the sheet: they can be hidden but not moved */
const FIXED = ["changed", "plan"];
// the routine and the events of the day come first at every level, then what that level leans on
const ORDER: Record<Level, string[]> = {
  beginner: ["routine", "events", "coach", "level", "risk", "sessions", "journal", "analyses", "markets", "tools"],
  intermediate: ["routine", "events", "risk", "analyses", "journal", "coach", "sessions", "markets", "level", "tools"],
  professional: ["routine", "events", "risk", "tools", "analyses", "journal", "sessions", "markets", "coach", "level"],
};
const FOCUS = ["plan", "risk", "sessions"];
type Layout = { order: string[]; hidden: string[] };
interface Saved {
  dailyLayout?: Partial<Record<"phone" | "desktop", Layout>>;
  dailyFocus?: boolean;
}

/**
 * 01 — the work sheet of the day, read in a minute: prices, the chart beside the plan, then plain lists.
 * Every section is a summary of a central service; the work itself lives in its own page.
 */
export function DailySheet() {
  const { L } = useL();
  const d = useDates();
  const mounted = useMounted();
  const app = useApp();
  const { token, user, symbol } = app;
  const now = useNow(1000);
  const settings = useApi<{ settings: Saved }>(token ? "/settings" : null);
  const identity = useRecords("tradingIdentity");
  const [edit, setEdit] = useState(false);
  const [phone, setPhone] = useState(false);
  const drag = useRef<string | undefined>(undefined);
  const { run } = useAction();
  useEffect(() => {
    const m = window.matchMedia("(max-width: 767px)");
    const f = () => setPhone(m.matches);
    f();
    m.addEventListener("change", f);
    if (new URLSearchParams(window.location.search).get("edit")) setEdit(true);
    return () => m.removeEventListener("change", f);
  }, []);
  const feeds = useApi<Awaited<ReturnType<typeof api.feeds>>>("/feeds", 30_000);
  const feed = feeds.data?.feeds.find((f) => f.symbol === symbol);
  if (!mounted) return <Loading rows={4} />;
  const s = settings.data?.settings;
  const rec = identity.items[0];
  const level: Level = rec?.data.level ?? "beginner";
  const size = phone ? "phone" : "desktop";
  const saved = s?.dailyLayout?.[size];
  const base = ORDER[level];
  const known = saved?.order.filter((k) => CARDS[k] && !FIXED.includes(k)) ?? [];
  const order = [...known, ...base.filter((k) => !known.includes(k))];
  const hidden = saved?.hidden ?? [];
  const focus = !!s?.dailyFocus;
  const put = (p: Saved) => {
    settings.setData((x) => ({ settings: { ...x?.settings, ...p } }));
    void run(() => call("PATCH", "/settings", p));
  };
  const layout = (l: Partial<Layout>) => put({ dailyLayout: { ...s?.dailyLayout, [size]: { order, hidden, ...l } } });
  const move = (k: string, to: string | number) => {
    const next = order.filter((x) => x !== k);
    const at = typeof to === "number" ? order.indexOf(k) + to : next.indexOf(to);
    next.splice(Math.max(0, Math.min(next.length, at)), 0, k);
    layout({ order: next });
  };
  const on = (k: string) => (!!token || !CARDS[k]!.signed) && (focus && !edit ? FOCUS.includes(k) : !hidden.includes(k));
  const shown = order.filter((k) => (edit ? !!token || !CARDS[k]!.signed : on(k)));
  const hide = (k: string) => layout({ hidden: hidden.includes(k) ? hidden.filter((x) => x !== k) : [...hidden, k] });
  const eye = (k: string) => (
    <button
      className="btn-icon"
      aria-label={`${hidden.includes(k) ? L("إظهار", "Show") : L("إخفاء", "Hide")} ${L(...CARDS[k]!.words)}`}
      onClick={() => hide(k)}
    >
      <Icon name={hidden.includes(k) ? "eye-off" : "eye"} size={15} />
    </button>
  );
  const prices = on("changed");
  const plan = on("plan");
  const rest = (
    <div className={`grid min-w-0 items-start gap-x-8 gap-y-6 md:grid-cols-2 ${prices || !plan ? "xl:grid-cols-3" : ""}`}>
      {shown.map((k) => (
        <div
          key={k}
          draggable={edit}
          onDragStart={() => (drag.current = k)}
          onDragOver={(e) => edit && e.preventDefault()}
          onDrop={() => drag.current && drag.current !== k && move(drag.current, k)}
          className={`min-w-0 ${edit ? `rounded border border-dashed border-control p-2 ${hidden.includes(k) ? "opacity-45" : ""}` : ""}`}
        >
          {edit && (
            <div className="flex items-center gap-1 text-sm">
              <Icon name="drag" size={15} className="cursor-grab text-ink-3" />
              <span className="flex-1">{L(...CARDS[k]!.words)}</span>
              <button className="btn-icon" aria-label={L("أعلى", "Up")} onClick={() => move(k, -1)}>
                <Icon name="down" size={14} className="rotate-180" />
              </button>
              <button className="btn-icon" aria-label={L("أسفل", "Down")} onClick={() => move(k, 1)}>
                <Icon name="down" size={14} />
              </button>
              {eye(k)}
            </div>
          )}
          <div className={edit ? "pointer-events-none max-h-40 overflow-hidden" : ""}>{CARDS[k]!.el}</div>
        </div>
      ))}
    </div>
  );
  return (
    <PlainCards>
      <header className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2">
        <h1 className="text-xl font-semibold">{L("ورقة اليوم", "Daily sheet")}</h1>
        <p className="flex flex-wrap items-center gap-x-3 text-sm text-ink-2">
          <span>{now ? d.day(now) : ""}</span>
          {feed && !feed.marketOpen && (
            <span>
              <bdi className="num">{symbol}</bdi> {L("مغلق الآن", "is closed now")}
            </span>
          )}
        </p>
        {token ? (
          <div className="flex flex-wrap items-center gap-x-2 gap-y-2 sm:ms-auto sm:gap-x-4">
            <Segments
              label={L("المستوى", "Level")}
              value={level}
              onChange={(l) => void run(() => identity.save({ ...(rec?.data ?? blank("tradingIdentity", {})), level: l }, rec))}
              items={(Object.keys(LEVEL) as Level[]).map((k) => ({ id: k, label: L(...LEVEL[k]) }))}
            />
            <Switch inline on={focus} onChange={(dailyFocus) => put({ dailyFocus })} label={L("تركيز", "Focus")} />
            <button className={edit ? "btn-line" : "btn-ghost"} aria-pressed={edit} onClick={() => setEdit(!edit)}>
              {edit ? L("تم", "Done") : L("ترتيب", "Arrange")}
            </button>
          </div>
        ) : (
          <p className="text-sm text-ink-2 sm:ms-auto">
            <Link className="text-ink underline underline-offset-4" href="/login">
              {L("سجّل الدخول", "Sign in")}
            </Link>{" "}
            {L("لتظهر خطتك ومخاطرك وروتينك هنا.", "to see your plan, risk and routine here.")}
          </p>
        )}
      </header>
      {edit && (
        <Note className="mb-4">
          <p>
            {L(
              "اسحب القسم أو استعمل الأسهم. الترتيب يُحفظ منفصلًا للهاتف وللكمبيوتر.",
              "Drag a section or use the arrows. The order is saved separately for phone and computer.",
            )}{" "}
            <button className="underline underline-offset-4" onClick={() => layout({ order: base, hidden: [] })}>
              {L("العودة لترتيب مستواي", "Back to my level's order")}
            </button>
          </p>
          <p className="mt-1 flex flex-wrap items-center gap-x-4">
            {L("أعلى الورقة ثابت، ويمكن إخفاؤه:", "The top of the sheet stays in place and can be hidden:")}
            {FIXED.map((k) => (
              <span key={k} className="flex items-center">
                {L(...CARDS[k]!.words)} {eye(k)}
              </span>
            ))}
          </p>
        </Note>
      )}
      {prices ? (
        <>
          <Strip feeds={feeds.data?.feeds} />
          <div className={`mb-7 mt-4 grid gap-5 ${plan ? "lg:grid-cols-[minmax(0,1fr)_340px]" : ""}`}>
            <DayChart />
            {plan && <Plan />}
          </div>
          {rest}
        </>
      ) : plan ? (
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,420px)_minmax(0,1fr)]">
          <Plan />
          {rest}
        </div>
      ) : (
        rest
      )}
      {can(user?.role, "content.publish") && <DraftsHint />}
    </PlainCards>
  );
}
/** the owner's reminder: nothing educational is public until approved */
function DraftsHint() {
  const { L } = useL();
  const q = useApi<{ items: { status: string }[] }>("/admin/content");
  const n = q.data?.items.filter((i) => i.status === "draft" || i.status === "review").length;
  if (!n) return null;
  return (
    <Note className="mt-6">
      <span className="num">{n}</span> {L("عنصرًا تعليميًا بانتظار اعتمادك.", "educational items await your approval.")}{" "}
      <Link className="underline" href="/admin?tab=content">
        {L("مراجعة ونشر", "Review and publish")}
      </Link>
    </Note>
  );
}
