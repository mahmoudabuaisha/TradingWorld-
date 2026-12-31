"use client";
import { useState } from "react";
import { useRecords } from "@/hooks/useRecords";
import { useApp } from "@/store/useApp";
import { hms, timer, useTimer, watch, watchMs, type Activity, type Phase } from "@/store/useTimer";
import { useMounted } from "@/hooks/useApi";
import { useNow } from "../shell/SheetBar";
import { Icon } from "../Icon";
import { Card, Field, Loading, NumInput, PageHead, Stat, useAction, useDates, useL } from "../ui/kit";
import { IconBtn, useRemove } from "../work/parts";
import { ACTIVITY } from "./TimerHost";

const m = (activity: Activity, min: number): Phase => ({ activity, seconds: min * 60 });
const TEMPLATES: { ar: string; en: string; phases: Phase[] }[] = [
  { ar: "تركيز 25 + راحة 5", en: "Focus 25 + break 5", phases: [m("analysis", 25), m("break", 5)] },
  { ar: "دراسة 50 + راحة 10", en: "Study 50 + break 10", phases: [m("learning", 50), m("break", 10)] },
  { ar: "أربع جولات 25/5", en: "Four rounds 25/5", phases: [0, 1, 2, 3].flatMap(() => [m("learning", 25), m("break", 5)]) },
  { ar: "اختبار تاريخي 45", en: "Backtest 45", phases: [m("backtest", 45)] },
  { ar: "مراجعة صفقات 30", en: "Trade review 30", phases: [m("review", 30)] },
  { ar: "راحة 15", en: "Break 15", phases: [m("break", 15)] },
];
function ActivitySelect({ value, onChange }: { value: Activity; onChange: (a: Activity) => void }) {
  const { L } = useL();
  return (
    <select className="input" value={value} onChange={(e) => onChange(e.target.value as Activity)}>
      {(Object.keys(ACTIVITY) as Activity[]).map((k) => (
        <option key={k} value={k}>
          {L(...ACTIVITY[k])}
        </option>
      ))}
    </select>
  );
}
function Log() {
  const { L } = useL();
  const d = useDates();
  const token = useApp((s) => s.token);
  const q = useRecords("timer");
  const remove = useRemove("timer", q);
  if (!token)
    return <p className="mt-4 text-sm text-ink-3">{L("سجّل الدخول ليُحفظ وقتك في السجل.", "Sign in to keep a log of your time.")}</p>;
  const week = q.items.filter((r) => r.data.startedAt > Date.now() - 7 * 864e5);
  const sum = (a?: Activity) =>
    week.filter((r) => (a ? r.data.activity === a : r.data.activity !== "break")).reduce((s, r) => s + r.data.seconds, 0);
  return (
    <Card className="mt-4" title={L("سجل الوقت", "Time log")} icon="history">
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label={L("عمل هذا الأسبوع", "Work this week")} value={<span className="num">{hms(sum())}</span>} />
        {(["analysis", "learning", "review"] as const).map((a) => (
          <Stat key={a} label={L(...ACTIVITY[a])} value={<span className="num">{hms(sum(a))}</span>} />
        ))}
      </div>
      {q.items.length ? (
        <ul className="divide-y divide-hair">
          {q.items.slice(0, 40).map((r) => (
            <li key={r.id} className="flex items-center gap-3 py-2 text-sm">
              <Icon name={r.data.kind === "timer" ? "timer" : "clock"} size={16} className="text-accent" />
              <span className="min-w-0 flex-1 truncate">
                {L(...ACTIVITY[r.data.activity])} {r.data.label && `· ${r.data.label}`}
                {r.data.laps.length > 0 && (
                  <span className="text-xs text-ink-3">
                    {" "}
                    · {r.data.laps.length} {L("جولات", "laps")}
                  </span>
                )}
              </span>
              <span className="text-xs text-ink-3">{d.full(r.data.startedAt)}</span>
              <span className="num font-semibold">{hms(r.data.seconds)}</span>
              <IconBtn icon="trash" label={L("حذف", "Delete")} onClick={() => void remove(r)} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-ink-3">{L("لا جلسات مسجلة بعد.", "No timed sessions yet.")}</p>
      )}
    </Card>
  );
}
export function Timer() {
  const { L } = useL();
  const s = useTimer();
  const now = useNow(250);
  const mounted = useMounted();
  const token = useApp((x) => x.token);
  const { run } = useAction();
  const q = useRecords("timer", 1);
  const [min, setMin] = useState<number | undefined>(30);
  const [act, setAct] = useState<Activity>("analysis");
  if (!mounted || !now) return <Loading />;
  const p = s.phases[s.at]!;
  const left = s.endsAt ? (s.endsAt - now) / 1000 : s.left !== undefined ? s.left / 1000 : p.seconds;
  const started = s.startedAt !== undefined;
  const stop = () => {
    const spent = Math.round(p.seconds - left);
    if (token && spent >= 10)
      void run(
        () =>
          q.save({
            kind: "timer",
            activity: p.activity,
            label: s.label,
            plannedSeconds: p.seconds,
            seconds: spent,
            laps: [],
            startedAt: s.startedAt!,
            links: [],
          }),
        L("سُجل الوقت الفعلي", "Actual time recorded"),
      );
    timer.reset();
  };
  const C = 2 * Math.PI * 104;
  return (
    <>
      <PageHead
        icon="timer"
        title={L("المؤقت", "Timer")}
        sub={L(
          "قوالب للدراسة والتحليل والراحة. يستمر ويُنبهك من أي صفحة في المنصة.",
          "Templates for study, analysis and breaks. It keeps running and tells you on any page.",
        )}
      />
      <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
        <Card>
          <div className="grid place-items-center gap-4 py-4">
            <div className="relative grid place-items-center" role="timer" aria-label={hms(left)}>
              <svg width={236} height={236} className="-rotate-90">
                <circle cx={118} cy={118} r={104} fill="none" stroke="var(--hair)" strokeWidth={8} />
                <circle
                  cx={118}
                  cy={118}
                  r={104}
                  fill="none"
                  stroke="var(--accent)"
                  strokeWidth={8}
                  strokeLinecap="round"
                  strokeDasharray={C}
                  strokeDashoffset={C * (1 - Math.max(0, Math.min(1, left / p.seconds)))}
                />
              </svg>
              <div className="absolute text-center">
                <p className="text-sm text-ink-2">{L(...ACTIVITY[p.activity])}</p>
                <p className="num text-4xl font-semibold">{hms(Math.ceil(left))}</p>
                {s.phases.length > 1 && (
                  <p className="num text-xs text-ink-3">
                    {s.at + 1}/{s.phases.length}
                  </p>
                )}
              </div>
            </div>
            <input
              className="input max-w-xs text-center"
              value={s.label}
              onChange={(e) => useTimer.setState({ label: e.target.value })}
              placeholder={L("على ماذا تعمل؟ (اختياري)", "What are you working on? (optional)")}
              aria-label={L("على ماذا تعمل؟", "What are you working on?")}
            />
            <div className="flex gap-2">
              <button className="btn min-w-[130px]" onClick={() => (s.endsAt ? timer.pause() : timer.start())}>
                <Icon name={s.endsAt ? "pause" : "play"} size={16} />
                {s.endsAt ? L("إيقاف مؤقت", "Pause") : started ? L("متابعة", "Resume") : L("ابدأ", "Start")}
              </button>
              {started && (
                <button className="btn-ghost" onClick={stop}>
                  {L("إنهاء وتسجيل", "Stop and record")}
                </button>
              )}
            </div>
          </div>
        </Card>
        <Card title={L("القوالب", "Templates")} icon="grid">
          <div className="grid gap-2">
            {TEMPLATES.map((t) => (
              <button
                key={t.en}
                className="tile flex items-center justify-between !py-2.5 text-sm"
                disabled={started}
                onClick={() => timer.set(t.phases, s.label)}
              >
                {L(t.ar, t.en)}
                <span className="num text-xs text-ink-3">{t.phases.reduce((x, y) => x + y.seconds, 0) / 60}m</span>
              </button>
            ))}
          </div>
          <div className="mt-4 grid grid-cols-2 gap-2 border-t border-hair pt-4">
            <Field label={L("دقائق", "Minutes")}>
              <NumInput value={min} onChange={setMin} min={1} max={600} />
            </Field>
            <Field label={L("النشاط", "Activity")}>
              <ActivitySelect value={act} onChange={setAct} />
            </Field>
            <button
              className="btn-line col-span-2"
              disabled={started || !min || min > 600}
              onClick={() => timer.set([m(act, min!)], s.label)}
            >
              {L("استخدم هذه المدة", "Use this length")}
            </button>
          </div>
        </Card>
      </div>
      <Log />
    </>
  );
}
export function Stopwatch() {
  const { L } = useL();
  const w = useTimer((s) => s.watch);
  const now = useNow(100);
  const mounted = useMounted();
  const token = useApp((x) => x.token);
  const { busy, run } = useAction();
  const q = useRecords("timer", 1);
  if (!mounted || !now) return <Loading />;
  const sec = watchMs(w, now) / 1000;
  const laps = w.laps.map((t, i) => ({ n: i + 1, total: t, part: t - (w.laps[i - 1] ?? 0) }));
  const parts = laps.map((l) => l.part);
  const save = () =>
    run(
      () =>
        q.save({
          kind: "stopwatch",
          activity: w.activity,
          label: w.label,
          seconds: Math.round(watchMs(w, Date.now()) / 100) / 10,
          laps: w.laps,
          startedAt: w.startedAt!,
          links: [],
        }),
      L("حُفظ الوقت", "Time saved"),
    ).then((r) => r && watch.reset());
  return (
    <>
      <PageHead
        icon="clock"
        title={L("ساعة الإيقاف", "Stopwatch")}
        sub={L("قِس كم يأخذ منك التحليل فعلًا، بجولات منفصلة.", "Measure how long your analysis really takes, lap by lap.")}
      />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <div className="grid place-items-center gap-4 py-6">
            <p className="num text-5xl font-semibold" role="timer">
              {hms(sec, true)}
            </p>
            <div className="flex flex-wrap justify-center gap-2">
              <button className="btn min-w-[120px]" onClick={watch.toggle}>
                <Icon name={w.runningFrom ? "pause" : "play"} size={16} />
                {w.runningFrom ? L("إيقاف", "Stop") : sec ? L("متابعة", "Resume") : L("ابدأ", "Start")}
              </button>
              <button className="btn-line" disabled={!w.runningFrom} onClick={watch.lap}>
                <Icon name="flag" size={15} />
                {L("جولة", "Lap")}
              </button>
              <button className="btn-ghost" disabled={!sec} onClick={watch.reset}>
                {L("تصفير", "Reset")}
              </button>
            </div>
            <div className="grid w-full max-w-md grid-cols-2 gap-2">
              <ActivitySelect value={w.activity} onChange={(activity) => watch.set({ activity })} />
              <input
                className="input"
                value={w.label}
                onChange={(e) => watch.set({ label: e.target.value })}
                placeholder={L("وصف", "Label")}
                aria-label={L("وصف", "Label")}
              />
            </div>
            {token && (
              <button className="btn-line" disabled={busy || !sec || !!w.runningFrom} onClick={() => void save()}>
                {L("حفظ في السجل", "Save to the log")}
              </button>
            )}
          </div>
        </Card>
        <Card title={L("الجولات", "Laps")} icon="flag">
          {laps.length ? (
            <table className="table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>{L("الجولة", "Lap")}</th>
                  <th>{L("الإجمالي", "Total")}</th>
                </tr>
              </thead>
              <tbody>
                {[...laps].reverse().map((l) => (
                  <tr key={l.n}>
                    <td className="num">{l.n}</td>
                    <td
                      className={`num ${laps.length > 1 ? (l.part === Math.min(...parts) ? "text-up-ink" : l.part === Math.max(...parts) ? "text-down-ink" : "") : ""}`}
                    >
                      {hms(l.part, true)}
                    </td>
                    <td className="num text-ink-2">{hms(l.total, true)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="text-sm text-ink-3">{L("اضغط «جولة» أثناء العدّ.", "Press Lap while it runs.")}</p>
          )}
        </Card>
      </div>
      <Log />
    </>
  );
}
