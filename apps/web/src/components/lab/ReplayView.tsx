"use client";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { Candle } from "@tradingworld/analysis-engine";
import { findInstrument, realizedR, TIMEFRAME_SECONDS, type RecordData, type Timeframe } from "@tradingworld/shared";
import { api } from "@/lib/api";
import { get } from "@/lib/client";
import { useParam } from "@/hooks/useParam";
import { useRecords, type Rec } from "@/hooks/useRecords";
import { useApp } from "@/store/useApp";
import { Icon } from "../Icon";
import { AssetIcon } from "../ui/AssetIcon";
import {
  Badge,
  Card,
  Empty,
  Field,
  fmt,
  ListInput,
  Loading,
  Note,
  NumInput,
  PageHead,
  Private,
  signClass,
  useAction,
  useDates,
  useL,
} from "../ui/kit";
import { SymbolSelect, TimeframeSelect } from "../ui/form";
import { IconBtn } from "../work/parts";

const TradingChart = dynamic(() => import("../chart/TradingChart").then((m) => m.TradingChart), { ssr: false });
type Session = RecordData<"replay">;
type Decision = Session["decisions"][number];
const PAST = 200;
const AHEAD = 500;
/** What an open decision became on bars already revealed. If a bar touches both, the stop counts: the order inside a bar is unknown. */
export function settle(d: Decision, bars: { time: number; high: number; low: number; close: number }[]): Decision {
  if (d.side === "none" || d.resolvedAt || !d.entry || !d.stop) return d;
  const dir = d.side === "long" ? 1 : -1;
  for (const c of bars) {
    if (c.time <= d.at) continue;
    if (dir === 1 ? c.low <= d.stop : c.high >= d.stop) return { ...d, resolvedAt: c.time, r: -1 };
    if (d.target && (dir === 1 ? c.high >= d.target : c.low <= d.target))
      return { ...d, resolvedAt: c.time, r: realizedR(d.entry, d.stop, d.target, d.side) };
  }
  return d;
}
function Play({
  rec,
  save,
  onBack,
}: {
  rec: Rec<"replay">;
  save: (d: Session, r: Rec<"replay">) => Promise<Rec<"replay">>;
  onBack: () => void;
}) {
  const { L } = useL();
  const d = useDates();
  const s = rec.data;
  const inst = findInstrument(s.symbol)!;
  const [bars, setBars] = useState<Candle[]>();
  const [err, setErr] = useState<string>();
  const [pos, setPos] = useState(s.position);
  const [decisions, setDecisions] = useState(s.decisions);
  const [play, setPlay] = useState(false);
  const [speed, setSpeed] = useState(700);
  const [f, setF] = useState<{ stop?: number; target?: number; reason: string }>({ reason: "" });
  const [note, setNote] = useState(s.note);
  const [mistakes, setMistakes] = useState(s.mistakes);
  const { busy, run } = useAction();
  useEffect(() => {
    get<{ candles: Candle[] }>(
      `/candles?symbol=${s.symbol}&timeframe=${s.timeframe}&limit=${PAST + AHEAD}&to=${s.start + AHEAD * TIMEFRAME_SECONDS[s.timeframe as Timeframe]}`,
    ).then(
      (r) => setBars(r.candles),
      (e: Error) => setErr(e.message),
    );
  }, [s.symbol, s.timeframe, s.start]);
  // only revealed bars ever reach the chart or the decision form
  const seen = useMemo(() => bars?.filter((c) => c.time <= pos) ?? [], [bars, pos]);
  const last = seen.at(-1);
  const more = !!bars?.some((c) => c.time > pos);
  const step = useCallback(() => {
    const next = bars?.find((c) => c.time > pos);
    if (!next) return setPlay(false);
    setPos(next.time);
    setDecisions((x) => x.map((y) => settle(y, [next])));
  }, [bars, pos]);
  useEffect(() => {
    if (!play) return;
    const t = setTimeout(step, speed);
    return () => clearTimeout(t);
  }, [play, step, speed]);
  const decide = (side: Decision["side"]) => {
    if (!last) return;
    setDecisions([
      ...decisions,
      {
        id: Math.random().toString(36).slice(2, 10),
        at: last.time,
        side,
        entry: side === "none" ? undefined : last.close,
        stop: side === "none" ? undefined : f.stop,
        target: side === "none" ? undefined : f.target,
        reason: f.reason,
        repeat: s.repeats,
      },
    ]);
    setF({ reason: "" });
    setPlay(false);
  };
  const store = (extra: Partial<Session> = {}) =>
    run(() => save({ ...s, position: pos, decisions, note, mistakes, ...extra }, rec), L("حُفظت الجلسة", "Session saved"));
  const okSide = (dir: 1 | -1) => !!last && !!f.stop && (last.close - f.stop) * dir > 0 && (!f.target || (f.target - last.close) * dir > 0);
  const done = decisions.filter((x) => x.r !== undefined);
  const openTrades = decisions
    .filter((x) => x.side !== "none" && !x.resolvedAt && x.entry && x.stop)
    .map((x) => ({ id: x.id, entry: x.entry!, stopLoss: x.stop!, takeProfit: x.target, direction: x.side as "long" | "short" }));
  if (err) return <Note tone="down">{err}</Note>;
  if (!bars) return <Loading rows={5} />;
  return (
    <div className="grid gap-4 xl:grid-cols-[1fr_340px]">
      <div className="min-w-0">
        <div className="card overflow-hidden">
          <div className="flex flex-wrap items-center gap-2 border-b border-hair p-2.5">
            <button className="btn-icon" onClick={onBack} aria-label={L("رجوع", "Back")}>
              <Icon name="back" size={17} />
            </button>
            <AssetIcon symbol={s.symbol} size={26} />
            <b>{s.symbol}</b>
            <span className="num text-sm text-ink-2">{s.timeframe}</span>
            {last && <span className="text-xs text-ink-3">{d.full(last.time * 1000)}</span>}
            <span className="num ms-auto text-lg font-semibold">{last?.close.toFixed(inst.pricePrecision)}</span>
          </div>
          <div className="relative h-[460px]" dir="ltr">
            <TradingChart
              candles={seen}
              precision={inst.pricePrecision}
              trades={openTrades}
              stepSeconds={TIMEFRAME_SECONDS[s.timeframe as Timeframe]}
            />
          </div>
          <div className="flex flex-wrap items-center gap-2 border-t border-hair p-2.5">
            <button className="btn" disabled={!more || s.done} onClick={() => setPlay(!play)}>
              <Icon name={play ? "pause" : "play"} size={16} />
              {play ? L("إيقاف", "Pause") : L("تشغيل", "Play")}
            </button>
            <button className="btn-line" disabled={!more || play || s.done} onClick={step}>
              <Icon name="step" size={16} />
              {L("شمعة", "One bar")}
            </button>
            <label className="flex items-center gap-2 text-xs text-ink-2">
              {L("السرعة", "Speed")}
              <input
                type="range"
                min={120}
                max={1500}
                step={20}
                value={1620 - speed}
                onChange={(e) => setSpeed(1620 - Number(e.target.value))}
              />
            </label>
            <span className="ms-auto text-xs text-ink-3">
              {more ? L("ما بعد هذه الشمعة مخفي", "Everything after this bar is hidden") : L("انتهت النافذة", "End of the window")}
            </span>
          </div>
        </div>
        {s.repeats > 0 && (
          <Note className="mt-3" tone="warn">
            {L(
              `أعدت هذه النافذة ${s.repeats} مرة. نتائج الإعادة لا تُقارن بالمرة الأولى لأنك رأيت المستقبل.`,
              `This window was restarted ${s.repeats} time(s). Repeats aren't comparable with the first run because you have seen the future.`,
            )}
          </Note>
        )}
      </div>
      <div className="space-y-4">
        {!s.done && (
          <Card title={L("قرارك الآن", "Your decision now")} icon="target">
            <div className="grid grid-cols-2 gap-3">
              <Field label={L("الوقف", "Stop")}>
                <NumInput value={f.stop} onChange={(stop) => setF({ ...f, stop })} min={0} />
              </Field>
              <Field label={L("الهدف", "Target")}>
                <NumInput value={f.target} onChange={(target) => setF({ ...f, target })} min={0} />
              </Field>
            </div>
            <textarea
              className="input mt-3"
              rows={2}
              value={f.reason}
              placeholder={L("لماذا؟ (اكتبه قبل كشف الشمعة التالية)", "Why? (before the next bar is revealed)")}
              aria-label={L("السبب", "Reason")}
              onChange={(e) => setF({ ...f, reason: e.target.value })}
            />
            <div className="mt-3 grid grid-cols-3 gap-2">
              <button className="btn-line !border-up text-up-ink" disabled={!okSide(1)} onClick={() => decide("long")}>
                {L("شراء", "Long")}
              </button>
              <button className="btn-line !border-down text-down-ink" disabled={!okSide(-1)} onClick={() => decide("short")}>
                {L("بيع", "Short")}
              </button>
              <button className="btn-line" onClick={() => decide("none")}>
                {L("لا صفقة", "No trade")}
              </button>
            </div>
            <p className="mt-2 text-xs text-ink-3">
              {L("الوقف إلزامي، ويجب أن يكون في الجهة الصحيحة.", "A stop is required and must be on the right side.")}
            </p>
          </Card>
        )}
        <Card title={L("قرارات الجلسة", "Decisions")} icon="journal">
          {decisions.length ? (
            <>
              <p className="mb-2 text-sm text-ink-2">
                {done.length} {L("منتهية", "settled")} ·{" "}
                <span className={`num ${signClass(done.reduce((x, y) => x + y.r!, 0))}`}>{fmt(done.reduce((x, y) => x + y.r!, 0))}R</span>
              </p>
              <ul className="max-h-60 space-y-1.5 overflow-y-auto text-sm">
                {[...decisions].reverse().map((x) => (
                  <li key={x.id} className="raised flex items-center gap-2 px-2.5 py-1.5">
                    <Badge tone={x.side === "long" ? "up" : x.side === "short" ? "down" : undefined}>
                      {x.side === "long" ? L("شراء", "Long") : x.side === "short" ? L("بيع", "Short") : L("لا صفقة", "None")}
                    </Badge>
                    <span className="min-w-0 flex-1 truncate text-xs text-ink-2">{x.reason || d.full(x.at * 1000)}</span>
                    <span className={`num ${signClass(x.r)}`}>
                      {x.r !== undefined ? `${fmt(x.r)}R` : x.side === "none" ? "" : L("مفتوحة", "open")}
                    </span>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="text-sm text-ink-3">{L("لا قرارات بعد.", "No decisions yet.")}</p>
          )}
        </Card>
        <Card title={L("ملاحظات الجلسة", "Session notes")} icon="edit">
          <textarea className="input" rows={3} value={note} onChange={(e) => setNote(e.target.value)} aria-label={L("ملاحظات", "Notes")} />
          <span className="label mt-3">{L("أخطاء لاحظتها", "Mistakes I noticed")}</span>
          <ListInput value={mistakes} onChange={setMistakes} />
          <div className="mt-3 flex flex-wrap gap-2">
            <button className="btn-line" disabled={busy} onClick={() => void store()}>
              {L("حفظ والمتابعة لاحقًا", "Save for later")}
            </button>
            {!s.done && (
              <button className="btn" disabled={busy || !decisions.length} onClick={() => void store({ done: true })}>
                {L("إنهاء الجلسة", "Finish")}
              </button>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}
function Inner() {
  const { L } = useL();
  const d = useDates();
  const app = useApp();
  const q = useRecords("replay");
  const [id, setId] = useParam("id");
  const [symbol, setSymbol] = useState(app.symbol);
  const [tf, setTf] = useState<Timeframe>("15m");
  const [date, setDate] = useState("");
  const { busy, run } = useAction();
  const cur = q.items.find((r) => r.id === id);
  const begin = () =>
    void run(async () => {
      const step = TIMEFRAME_SECONDS[tf];
      const { candles, provider } = await api.candles(symbol, tf, 5000);
      if (candles.length < PAST + 60)
        throw new Error(L("لا تاريخ كافٍ لهذا الأصل والفريم.", "Not enough history for this instrument and timeframe."));
      // a random start, unless a day was chosen: picking a move you remember is not practice
      const max = candles.length - Math.min(AHEAD, Math.floor((candles.length - PAST) / 2));
      const wanted = date ? candles.findIndex((c) => c.time >= Date.parse(date) / 1000) : -1;
      const i = date ? wanted : PAST + Math.floor(Math.random() * Math.max(1, max - PAST));
      if (i < 50 || i > candles.length - 5)
        throw new Error(L("هذا التاريخ خارج البيانات المتاحة.", "That date is outside the available data."));
      const start = Math.floor(candles[i]!.time / step) * step;
      return q.save({
        symbol,
        timeframe: tf,
        source: provider,
        start: Math.min(start, candles[i]!.time),
        position: candles[i]!.time,
        repeats: 0,
        decisions: [],
        note: "",
        mistakes: [],
        done: false,
      });
    }).then((r) => r && setId(r.id));
  return (
    <>
      <PageHead
        icon="history"
        title={L("إعادة السوق", "Market replay")}
        sub={L(
          "شمعة بشمعة. تتخذ القرار قبل أن ترى ما حدث، والجلسة تُحفظ لتكملها لاحقًا.",
          "Bar by bar. You decide before seeing what happened, and the session is saved to continue later.",
        )}
      />
      {cur ? (
        <Play key={`${cur.id}`} rec={cur} save={(x, r) => q.save(x, r)} onBack={() => setId(undefined)} />
      ) : (
        <div className="grid gap-4 lg:grid-cols-[340px_1fr]">
          <Card title={L("جلسة جديدة", "New session")} icon="plus">
            <div className="space-y-3">
              <Field label={L("الأصل", "Instrument")}>
                <SymbolSelect value={symbol} onChange={setSymbol} />
              </Field>
              <Field label={L("الفريم", "Timeframe")}>
                <TimeframeSelect value={tf} onChange={(t) => setTf(t as Timeframe)} />
              </Field>
              <Field label={L("من تاريخ (فارغ = نقطة عشوائية)", "From a date (empty = random)")}>
                <input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
              </Field>
              <button className="btn w-full" disabled={busy} onClick={begin}>
                <Icon name="play" size={16} />
                {L("ابدأ", "Start")}
              </button>
            </div>
          </Card>
          <Card title={L("جلسات التدريب المحفوظة", "Saved sessions")} icon="history" pad={false}>
            {q.loading ? (
              <div className="p-4">
                <Loading rows={2} />
              </div>
            ) : q.items.length ? (
              <ul className="divide-y divide-hair">
                {q.items.map((r) => {
                  const settled = r.data.decisions.filter((x) => x.r !== undefined);
                  return (
                    <li key={r.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                      <AssetIcon symbol={r.data.symbol} size={30} />
                      <button className="min-w-0 flex-1 text-start" onClick={() => setId(r.id)}>
                        <span className="block font-semibold hover:text-accent-ink">
                          {r.data.symbol} <span className="num text-ink-2">{r.data.timeframe}</span>
                        </span>
                        <span className="text-xs text-ink-3">
                          {d.date(r.data.start * 1000)} · {r.data.decisions.length} {L("قرار", "decisions")}
                        </span>
                      </button>
                      {settled.length > 0 && (
                        <span className={`num ${signClass(settled.reduce((s, x) => s + x.r!, 0))}`}>
                          {fmt(settled.reduce((s, x) => s + x.r!, 0))}R
                        </span>
                      )}
                      <Badge tone={r.data.done ? "up" : "warn"}>{r.data.done ? L("منتهية", "Finished") : L("مستمرة", "In progress")}</Badge>
                      <IconBtn
                        icon="refresh"
                        label={L("أعد من البداية", "Restart")}
                        onClick={() =>
                          void run(() => q.save({ ...r.data, position: r.data.start, repeats: r.data.repeats + 1, done: false }, r)).then(
                            (x) => x && setId(x.id),
                          )
                        }
                      />
                      <IconBtn icon="trash" label={L("حذف", "Delete")} onClick={() => void run(() => q.remove(r.id))} />
                    </li>
                  );
                })}
              </ul>
            ) : (
              <Empty
                icon="history"
                title={L("لا جلسات بعد", "No sessions yet")}
                text={L("ابدأ من نقطة عشوائية وتدرّب على القرار.", "Start from a random point and practise deciding.")}
              />
            )}
          </Card>
        </div>
      )}
    </>
  );
}
export const ReplayView = () => (
  <Private>
    <Inner />
  </Private>
);
