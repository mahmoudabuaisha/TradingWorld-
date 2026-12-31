"use client";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import type { Candle } from "@tradingworld/analysis-engine";
import {
  can,
  dateKey,
  DEFAULT_INSTRUMENTS,
  findInstrument,
  riskBreaches,
  sessionState,
  type FeedStatus,
  type Performance,
} from "@tradingworld/shared";
import { type api, type OverviewRow } from "@/lib/api";
import { call } from "@/lib/client";
import { useApi, useMounted } from "@/hooks/useApi";
import { blank, useRecords } from "@/hooks/useRecords";
import { hms } from "@/store/useTimer";
import { useApp, zoneOf } from "@/store/useApp";
import { AssetIcon } from "../ui/AssetIcon";
import { Icon, type IconName } from "../Icon";
import {
  Bar,
  Badge,
  Card,
  Checks,
  confirm,
  Dialog,
  Empty,
  fmt,
  Loading,
  money,
  Note,
  Segments,
  signClass,
  signed,
  Switch,
  useAction,
  useDates,
  useL,
} from "../ui/kit";
import { Spark } from "../ui/charts";
import { Fields, type FieldDef, type Words } from "../ui/form";
import { CoachPanel } from "../learn/pages";
import { LEVEL } from "../learn/library";
import { PlacementCard } from "../account/Placement";
import { IMPORTANCE, useEvents } from "../markets/CalendarView";
import { CLASS, FeedBadge, regimeText } from "../markets/MarketsView";
import type { DemoAcc, Trade } from "../journal/trades";
import { NextSession, SessionStrip } from "../tools/TradingClock";
import { useRiskRules } from "../tools/RiskCalculator";
import { TaskRow, useRoutine } from "../work/RoutineView";
import { useNow } from "../shell/SheetBar";

type Level = keyof typeof LEVEL;
const EMPTY = "—";

// ── what changed since yesterday's close
function ChangeRow({ symbol, row, levels }: { symbol: string; row?: OverviewRow; levels: { price: number; label: string }[] }) {
  const { L, ar } = useL();
  const d = useDates();
  const inst = findInstrument(symbol);
  const p = inst?.pricePrecision ?? 2;
  const q = useApi<{ candles: Candle[]; feed: FeedStatus }>(`/candles?symbol=${symbol}&timeframe=1d&limit=3`, 60_000);
  const [prev, day] = q.data?.candles.slice(-2) ?? [];
  const diff = prev && day ? day.close - prev.close : undefined;
  const pct = diff !== undefined && prev ? (diff / prev.close) * 100 : undefined;
  const near = day
    ? levels.filter((l) => (l.price >= day.low && l.price <= day.high) || Math.abs(l.price - day.close) / day.close < 0.003).slice(0, 3)
    : [];
  return (
    <li>
      <Link href={`/chart?symbol=${symbol}`} className="block rounded-lg px-2 py-3 hover:bg-hover">
        <div className="flex items-center gap-3">
          <AssetIcon symbol={symbol} size={32} />
          <span className="min-w-0 flex-1">
            <b className="block truncate text-sm">{ar ? inst?.nameAr : inst?.name}</b>
            <span className="num text-xs text-ink-3">{symbol}</span>
          </span>
          <span className="hidden sm:block">{row?.spark && <Spark values={row.spark} w={84} h={30} />}</span>
          <span className="text-end">
            <span className="num block font-semibold">{day ? day.close.toFixed(p) : EMPTY}</span>
            <span className={`num block text-xs ${signClass(diff)}`}>
              {diff === undefined ? L("غير متاح", "Unavailable") : `${signed(diff, p)} (${signed(pct!, 2)}%)`}
            </span>
          </span>
        </div>
        {day && prev && (
          <p className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-3">
            <span>
              {L("المدى", "Range")} <bdi className="num">{`${day.low.toFixed(p)} – ${day.high.toFixed(p)}`}</bdi>
            </span>
            <span>
              {L("إغلاق سابق", "Previous close")} <span className="num">{prev.close.toFixed(p)}</span> · {d.date(prev.time * 1000)}
            </span>
            {row?.regime && (
              <span>
                {regimeText(row.regime, ar)}
                {row.volatility === "HIGH" && ` · ${L("تقلب مرتفع", "high volatility")}`}
              </span>
            )}
            {q.data?.feed && (
              <FeedBadge state={q.data.feed.transport === "synthetic" ? "DEMO" : q.data.feed.state} provider={q.data.feed.provider} />
            )}
          </p>
        )}
        {near.map((l) => (
          <p key={`${l.label}${l.price}`} className="mt-1 text-xs text-accent-ink">
            <Icon name="target" size={12} className="me-1 inline" />
            {L("قريب من مستوى محفوظ", "Near a saved level")}: {l.label} <span className="num">{l.price.toFixed(p)}</span>
          </p>
        ))}
      </Link>
    </li>
  );
}
function Changed() {
  const { L } = useL();
  const { watchlist, token } = useApp();
  const rows = useApi<{ rows: OverviewRow[] }>(watchlist.length ? `/overview?symbols=${watchlist.join(",")}` : null, 60_000);
  const analyses = useRecords("analysis");
  const alerts = useApi<{ alerts: { symbol: string; price?: number; active: boolean }[] }>(token ? "/alerts" : null);
  const levels = (s: string) => [
    ...analyses.items
      .filter((a) => a.data.symbol === s)
      .flatMap((a) => a.data.levels.map((l) => ({ price: l.price, label: l.label || a.data.title }))),
    ...(alerts.data?.alerts
      .filter((a) => a.symbol === s && a.active && a.price)
      .map((a) => ({ price: a.price!, label: L("تنبيه", "Alert") })) ?? []),
  ];
  return (
    <Card
      title={L("ماذا تغيّر منذ إغلاق الأمس؟", "What changed since yesterday's close?")}
      icon="trend"
      actions={
        <Link className="btn-ghost" href="/markets">
          {L("كل الأسواق", "All markets")}
        </Link>
      }
    >
      <ul className="-mx-2 divide-y divide-hair">
        {watchlist.slice(0, 8).map((s) => (
          <ChangeRow key={s} symbol={s} row={rows.data?.rows.find((r) => r.symbol === s)} levels={levels(s)} />
        ))}
      </ul>
      {!watchlist.length && (
        <Empty
          icon="eye"
          title={L("قائمة متابعتك فارغة", "Your watchlist is empty")}
          action={
            <Link className="btn-line" href="/markets">
              {L("اختر أصولًا", "Choose instruments")}
            </Link>
          }
        />
      )}
    </Card>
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
    <Card
      title={L("خطة اليوم", "Today's plan")}
      icon="target"
      actions={
        <button className="btn-ghost" onClick={() => setEdit({ ...data })}>
          <Icon name="edit" size={14} />
          {rec ? L("تعديل", "Edit") : L("كتابة", "Write")}
        </button>
      }
    >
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
                <Link key={s} className="chip hover:border-accent" href={`/chart?symbol=${s}`}>
                  <AssetIcon symbol={s} size={14} />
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
        <p className="mb-4 text-sm text-ink-3">
          {L(
            "لا خطة لليوم بعد. القرار عند غياب الشروط هو الانتظار.",
            "No plan for today yet. Without conditions, the decision is to wait.",
          )}
        </p>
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
      <div className="mt-4 flex flex-wrap gap-2 border-t border-hair pt-3">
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
          icon="target"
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
          icon="check"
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
              <Link key={h} className="text-accent-ink underline" href={h}>
                {L(a, e)}
              </Link>
            ))}
          </div>
        </Dialog>
      )}
    </Card>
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
      <Card title={L("المخاطر والديمو", "Risk and demo")} icon="scale">
        <Loading rows={1} />
      </Card>
    );
  if (!a)
    return (
      <Card title={L("المخاطر والديمو", "Risk and demo")} icon="scale">
        <Empty
          icon="monitor"
          title={L("لا حساب تجريبي بعد", "No demo account yet")}
          text={L("رصيد وهمي لاختبار خطتك، بلا أموال حقيقية.", "Virtual money to test your plan; nothing real.")}
          action={
            <Link className="btn" href="/journal/tracker">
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
      icon="scale"
      actions={
        acc.data.accounts.length > 1 ? (
          <select
            className="input !h-8 w-36 text-xs"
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
        ) : (
          <Badge tone="gold">{L("تجريبي", "Demo")}</Badge>
        )
      }
    >
      <div className="grid grid-cols-2 gap-3">
        <div>
          <span className="text-xs text-ink-3">{L("حقوق الملكية", "Equity")}</span>
          <p className="num text-xl font-semibold">{money(s.equity, a.currency)}</p>
        </div>
        <div>
          <span className="text-xs text-ink-3">{L("ربح/خسارة مفتوحة", "Open result")}</span>
          <p className={`num text-xl font-semibold ${signClass(s.unrealized)}`}>{money(s.unrealized, a.currency, true)}</p>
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
          <Link className="mt-2 block text-xs text-accent-ink underline" href="/profile?tab=risk">
            {L("ضع حد المخاطرة لكل صفقة ولكل يوم", "Set your limit per trade and per day")}
          </Link>
        )}
      </div>
      <div className="mt-4 flex gap-2">
        <Link className="btn flex-1" href="/tools/position">
          {L("حجم الصفقة", "Position size")}
        </Link>
        <Link className="btn-line flex-1" href="/journal/tracker">
          {L("الديمو", "Demo")} ({s.open})
        </Link>
      </div>
    </Card>
  );
}
function Sessions() {
  const { L } = useL();
  const app = useApp();
  const now = useNow(1000);
  const s = now ? sessionState(now) : undefined;
  return (
    <Card
      title={L("الجلسات", "Sessions")}
      icon="clock"
      actions={
        <Link className="btn-ghost" href="/tools/sessions">
          {L("التفاصيل", "Details")}
        </Link>
      }
    >
      {now && s ? (
        <div className="space-y-4">
          <SessionStrip now={now} tz={zoneOf(app)} />
          <NextSession now={now} />
        </div>
      ) : (
        <Loading rows={1} />
      )}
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
  const ev = q.data?.events.slice(0, 5) ?? [];
  return (
    <Card
      title={L("أحداث اليوم والأخبار", "Today's events and news")}
      icon="news"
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
          {ev.map((e) => (
            <li key={e.id} className="flex items-center gap-3 py-2.5 text-sm">
              <Badge tone={IMPORTANCE[e.importance][2]}>{e.currency}</Badge>
              <span className="min-w-0 flex-1">
                <span className="block truncate">{T(e.title as { ar: string; en: string })}</span>
                <span className="num text-xs text-ink-3" dir="ltr">
                  A {e.actual || EMPTY} · F {e.forecast || EMPTY} · P {e.previous || EMPTY}
                </span>
              </span>
              <span className="text-end text-xs">
                <span className="num block">{d.time(e.at)}</span>
                <span className="num text-accent-ink">{e.at > now ? hms((e.at - now) / 1000) : L("صدر", "Out")}</span>
              </span>
            </li>
          ))}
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
                className="flex justify-between gap-3 py-1.5 text-sm hover:text-accent-ink"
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
      icon="calendar"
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
      icon="analysis"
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
              <Link href={`/chart?analysis=${a.id}`} className="block py-2.5 hover:text-accent-ink">
                <span className="flex items-center gap-2 text-sm">
                  <AssetIcon symbol={a.data.symbol} size={20} />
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
      <span className="num text-lg font-semibold">{v}</span>
    </div>
  );
  return (
    <Card
      title={L("سجل التداول", "Trading journal")}
      icon="journal"
      actions={
        <Segments
          label={L("النوع", "Kind")}
          value={mode}
          onChange={setMode}
          items={[
            { id: "demo", label: L("تجريبي", "Demo") },
            { id: "real", label: L("حقيقي", "Real") },
          ]}
        />
      }
    >
      {!p ? (
        <Loading rows={1} />
      ) : p.n || open ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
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
  return (
    <Card title={L("نظرة على الأسواق", "Markets at a glance")} icon="markets">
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
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {q.data.rows.map((r) => (
            <Link key={r.symbol} href={`/chart?symbol=${r.symbol}`} className="tile !p-3">
              <span className="flex items-center gap-2 text-sm">
                <AssetIcon symbol={r.symbol} size={20} />
                <span className="truncate">{ar ? findInstrument(r.symbol)?.nameAr : r.symbol}</span>
              </span>
              <span className="mt-1 flex items-baseline justify-between">
                <span className="num text-sm font-semibold">{r.price?.toFixed(r.precision ?? 2) ?? L("غير متاح", "Unavailable")}</span>
                {r.changePct !== undefined && <span className={`num text-xs ${signClass(r.changePct)}`}>{signed(r.changePct, 2)}%</span>}
              </span>
            </Link>
          ))}
        </div>
      )}
    </Card>
  );
}
function Shortcuts() {
  const { L } = useL();
  const links: [string, IconName, ...Words][] = [
    ["/scanner", "search", "الفاحص", "Scanner"],
    ["/confluence", "layers", "توافق التحليل", "Confluence"],
    ["/lab/strategy", "lab", "مختبر الاستراتيجية", "Strategy lab"],
    ["/lab/replay", "history", "إعادة السوق", "Replay"],
    ["/market-map", "grid", "خريطة الأسواق", "Market map"],
    ["/strategies", "target", "استراتيجياتي", "Strategies"],
  ];
  return (
    <Card title={L("أدوات متقدمة", "Advanced tools")} icon="layers">
      <div className="grid grid-cols-2 gap-2">
        {links.map(([h, i, a, e]) => (
          <Link key={h} href={h} className="tile flex items-center gap-2 !p-3 text-sm">
            <Icon name={i} size={17} className="text-accent" />
            {L(a, e)}
          </Link>
        ))}
      </div>
    </Card>
  );
}
const CARDS: Record<string, { words: Words; el: ReactNode; signed?: boolean }> = {
  changed: { words: ["ماذا تغيّر", "What changed"], el: <Changed /> },
  sessions: { words: ["الجلسات", "Sessions"], el: <Sessions /> },
  plan: { words: ["خطة اليوم", "Plan"], el: <Plan />, signed: true },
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
const ORDER: Record<Level, string[]> = {
  beginner: ["coach", "sessions", "changed", "level", "routine", "plan", "risk", "events", "journal", "analyses", "markets", "tools"],
  intermediate: ["plan", "changed", "risk", "sessions", "analyses", "events", "routine", "coach", "journal", "markets", "level", "tools"],
  professional: ["changed", "risk", "plan", "tools", "sessions", "events", "analyses", "journal", "markets", "routine", "coach", "level"],
};
const FOCUS = ["plan", "risk", "sessions"];
type Layout = { order: string[]; hidden: string[] };
interface Saved {
  dailyLayout?: Partial<Record<"phone" | "desktop", Layout>>;
  dailyFocus?: boolean;
}

/** 01 — the command sheet of the day. Every card is a summary of a central service; the work itself lives in its own section. */
export function DailySheet() {
  const { L, ar } = useL();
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
  const order = saved ? [...saved.order.filter((k) => CARDS[k]), ...base.filter((k) => !saved.order.includes(k))] : base;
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
  const shown = order.filter((k) => (token || !CARDS[k]!.signed) && (focus && !edit ? FOCUS.includes(k) : edit || !hidden.includes(k)));
  const hour = now ? Number(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", timeZone: zoneOf(app) }).format(now)) : 12;
  const inst = findInstrument(symbol);
  return (
    <div>
      <section className="card relative mb-4 overflow-hidden p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold sm:text-3xl">
              {hour < 12 ? L("صباح الخير", "Good morning") : L("مساء الخير", "Good evening")}
              {user ? (ar ? `، ${user.displayName}` : `, ${user.displayName}`) : ""}
            </h1>
            <p className="mt-1 text-sm text-ink-2">
              {now ? d.day(now) : ""} · <span className="num">{now ? d.time(now) : ""}</span>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Link href={`/chart?symbol=${symbol}`} className="tile flex items-center gap-3 !py-2.5">
              <AssetIcon symbol={symbol} size={34} />
              <span>
                <span className="block text-sm font-semibold">{ar ? inst?.nameAr : inst?.name}</span>
                <span className="flex items-center gap-2 text-xs">
                  {feed && (
                    <span className={feed.marketOpen ? "text-up-ink" : "text-ink-3"}>
                      {feed.marketOpen ? L("السوق مفتوح", "Market open") : L("السوق مغلق", "Market closed")}
                    </span>
                  )}
                  {feed && <FeedBadge state={feed.transport === "synthetic" ? "DEMO" : feed.state} provider={feed.provider} />}
                </span>
              </span>
            </Link>
            <Link href="/chart" className="btn">
              <Icon name="analysis" size={16} />
              {L("مركز التحليل", "Analysis")}
            </Link>
          </div>
        </div>
        {token && (
          <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-hair pt-3">
            <Segments
              label={L("المستوى", "Level")}
              value={level}
              onChange={(l) => void run(() => identity.save({ ...(rec?.data ?? blank("tradingIdentity", {})), level: l }, rec))}
              items={(Object.keys(LEVEL) as Level[]).map((k) => ({ id: k, label: L(...LEVEL[k]) }))}
            />
            <span className="flex-1" />
            <Switch inline on={focus} onChange={(dailyFocus) => put({ dailyFocus })} label={L("وضع التركيز", "Focus mode")} />
            <button className={edit ? "btn" : "btn-ghost"} onClick={() => setEdit(!edit)}>
              <Icon name="grid" size={15} />
              {edit ? L("تم", "Done") : L("ترتيب البطاقات", "Arrange cards")}
            </button>
          </div>
        )}
        {!token && (
          <p className="mt-4 border-t border-hair pt-3 text-sm text-ink-2">
            <Link className="text-accent-ink underline" href="/login">
              {L("سجّل الدخول", "Sign in")}
            </Link>{" "}
            {L("لتظهر خطتك ومخاطرك وروتينك هنا.", "to see your plan, risk and routine here.")}
          </p>
        )}
      </section>
      {edit && (
        <Note className="mb-4" tone="gold">
          {L(
            "اسحب البطاقة أو استعمل الأسهم. الترتيب يُحفظ منفصلًا للهاتف وللكمبيوتر.",
            "Drag a card or use the arrows. The order is saved separately for phone and computer.",
          )}{" "}
          <button className="underline" onClick={() => layout({ order: base, hidden: [] })}>
            {L("العودة لترتيب مستواي", "Back to my level's order")}
          </button>
        </Note>
      )}
      <div className="gap-4 md:columns-2 2xl:columns-3 [&>*]:mb-4 [&>*]:break-inside-avoid">
        {shown.map((k) => (
          <div
            key={k}
            draggable={edit}
            onDragStart={() => (drag.current = k)}
            onDragOver={(e) => edit && e.preventDefault()}
            onDrop={() => drag.current && drag.current !== k && move(drag.current, k)}
            className={edit ? `rounded-xl ring-1 ring-accent-line ${hidden.includes(k) ? "opacity-45" : ""}` : ""}
          >
            {edit && (
              <div className="flex items-center gap-1 px-3 py-1.5 text-sm">
                <Icon name="drag" size={15} className="cursor-grab text-ink-3" />
                <span className="flex-1">{L(...CARDS[k]!.words)}</span>
                <button className="btn-icon" aria-label={L("أعلى", "Up")} onClick={() => move(k, -1)}>
                  <Icon name="chevron" size={14} className="rotate-90 rtl:-rotate-90 rtl:scale-x-[-1]" />
                </button>
                <button className="btn-icon" aria-label={L("أسفل", "Down")} onClick={() => move(k, 1)}>
                  <Icon name="down" size={14} />
                </button>
                <button
                  className="btn-icon"
                  aria-label={hidden.includes(k) ? L("إظهار", "Show") : L("إخفاء", "Hide")}
                  onClick={() => layout({ hidden: hidden.includes(k) ? hidden.filter((x) => x !== k) : [...hidden, k] })}
                >
                  <Icon name={hidden.includes(k) ? "eye-off" : "eye"} size={15} />
                </button>
              </div>
            )}
            <div className={edit ? "pointer-events-none max-h-40 overflow-hidden" : ""}>{CARDS[k]!.el}</div>
          </div>
        ))}
      </div>
      {can(user?.role, "content.publish") && <DraftsHint />}
    </div>
  );
}
/** the owner's reminder: nothing educational is public until approved */
function DraftsHint() {
  const { L } = useL();
  const q = useApi<{ items: { status: string }[] }>("/admin/content");
  const n = q.data?.items.filter((i) => i.status === "draft" || i.status === "review").length;
  if (!n) return null;
  return (
    <Note tone="gold" className="mt-2">
      <span className="num">{n}</span> {L("عنصرًا تعليميًا بانتظار اعتمادك.", "educational items await your approval.")}{" "}
      <Link className="underline" href="/admin?tab=content">
        {L("مراجعة ونشر", "Review and publish")}
      </Link>
    </Note>
  );
}
