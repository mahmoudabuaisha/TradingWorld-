"use client";
import { useMemo, useState } from "react";
import { dateKey, occursOn, type RecordData } from "@tradingworld/shared";
import { useApp, zoneOf } from "@/store/useApp";
import { useParam } from "@/hooks/useParam";
import { useRecords, type Rec } from "@/hooks/useRecords";
import { Icon } from "../Icon";
import { Badge, Bar, Card, Empty, Failed, Loading, PageHead, Private, Segments, useAction, useDates, useL } from "../ui/kit";
import { RecordDialog, type FieldDef, type Words } from "../ui/form";
import { IconBtn, RecordSelect, useRemove } from "./parts";

export const REPEAT: [string, ...Words][] = [
  ["none", "مرة واحدة", "Once"],
  ["daily", "كل يوم", "Every day"],
  ["weekdays", "أيام التداول (الإثنين إلى الجمعة)", "Weekdays"],
  ["weekly", "أسبوعي", "Weekly"],
  ["monthly", "شهري", "Monthly"],
];
const DAYS: [number, ...Words][] = [
  [0, "الأحد", "Sun"],
  [1, "الإثنين", "Mon"],
  [2, "الثلاثاء", "Tue"],
  [3, "الأربعاء", "Wed"],
  [4, "الخميس", "Thu"],
  [5, "الجمعة", "Fri"],
  [6, "السبت", "Sat"],
];
export function DaysField({ value, set }: { value: number[]; set: (v: unknown) => void }) {
  const { L } = useL();
  return (
    <div className="flex flex-wrap gap-1.5">
      {DAYS.map(([n, a, e]) => (
        <button
          key={n}
          type="button"
          aria-pressed={value.includes(n)}
          className={`btn-ghost ${value.includes(n) ? "sel" : ""}`}
          onClick={() => set(value.includes(n) ? value.filter((x) => x !== n) : [...value, n].sort())}
        >
          {L(a, e)}
        </button>
      ))}
    </div>
  );
}
const PHASE: Record<RecordData<"task">["phase"], Words> = {
  pre: ["قبل الجلسة", "Before the session"],
  during: ["أثناء الجلسة", "During the session"],
  post: ["بعد الجلسة", "After the session"],
  any: ["أي وقت", "Any time"],
};
const FIELDS: FieldDef[] = [
  { name: "title", label: ["المهمة", "Task"], type: "text" },
  {
    name: "phase",
    label: ["وقتها من اليوم", "Part of the day"],
    type: "select",
    half: true,
    options: Object.entries(PHASE).map(([k, w]) => [k, ...w]),
  },
  {
    name: "priority",
    label: ["الأولوية", "Priority"],
    type: "select",
    half: true,
    options: [
      ["low", "منخفضة", "Low"],
      ["normal", "عادية", "Normal"],
      ["high", "عالية", "High"],
    ],
  },
  { name: "date", label: ["تبدأ من", "Starts on"], type: "date", half: true },
  { name: "time", label: ["الساعة", "Time"], type: "time", half: true },
  { name: "minutes", label: ["المدة (دقيقة)", "Length (minutes)"], type: "number", half: true, min: 1, max: 1440 },
  { name: "repeat", label: ["التكرار", "Repeat"], type: "select", half: true, options: REPEAT },
  {
    name: "days",
    label: ["أيام الأسبوع", "Days of the week"],
    type: "custom",
    when: (d) => d.repeat === "weekly",
    render: (v, set) => <DaysField value={(v as number[]) ?? []} set={set} />,
  },
  { name: "until", label: ["ينتهي في", "Ends on"], type: "date", half: true, when: (d) => d.repeat !== "none" },
  { name: "remind", label: ["ذكّرني قبلها (دقيقة)", "Remind me before (minutes)"], type: "number", half: true, min: 0, max: 1440 },
  {
    name: "goalId",
    label: ["مرتبطة بهدف", "Part of a goal"],
    type: "custom",
    half: true,
    render: (v, set) => <RecordSelect kind="goal" value={v as string} onChange={set} />,
  },
  { name: "note", label: ["ملاحظة", "Note"], type: "area" },
];
const START: [phase: RecordData<"task">["phase"], time: string, ...w: Words][] = [
  ["pre", "08:00", "مراجعة التقويم والأخبار", "Check the calendar and the news"],
  ["pre", "08:15", "كتابة خطة اليوم", "Write today's plan"],
  ["during", "10:00", "التداول وفق الخطة فقط", "Trade only what is in the plan"],
  ["post", "18:00", "تسجيل الصفقات ومراجعتها", "Record and review trades"],
];
export const addDay = (d: string, n: number) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
export function useRoutine() {
  const tasks = useRecords("task");
  const logs = useRecords("taskLog", 1000);
  const logOf = (taskId: string, date: string) => logs.items.find((l) => l.data.taskId === taskId && l.data.date === date);
  const due = (date: string) =>
    tasks.items
      .filter((t) => !t.data.archived)
      .filter(
        (t) => occursOn({ ...t.data, days: t.data.days }, date) || logs.items.some((l) => l.data.taskId === t.id && l.data.to === date),
      )
      .sort((a, b) => a.data.time.localeCompare(b.data.time));
  const mark = (
    taskId: string,
    date: string,
    status: "done" | "postponed" | "skipped" | undefined,
    extra: { to?: string; reason?: string } = {},
  ) => {
    const cur = logOf(taskId, date);
    if (!status) return cur ? logs.remove(cur.id).then(() => true) : Promise.resolve(true);
    return logs.save({ taskId, date, status, to: extra.to, reason: extra.reason ?? "" }, cur).then(() => true);
  };
  return { tasks, logs, logOf, due, mark };
}
export function TaskRow({ t, date, r, onEdit }: { t: Rec<"task">; date: string; r: ReturnType<typeof useRoutine>; onEdit?: () => void }) {
  const { L } = useL();
  const { busy, run } = useAction();
  const log = r.logOf(t.id, date);
  const s = log?.data.status;
  return (
    <li className="flex items-center gap-3 py-2">
      <button
        type="button"
        disabled={busy}
        role="checkbox"
        aria-checked={s === "done"}
        aria-label={t.data.title}
        onClick={() => void run(() => r.mark(t.id, date, s === "done" ? undefined : "done"))}
        className={`grid h-6 w-6 flex-none place-items-center rounded-full border transition ${s === "done" ? "border-accent bg-accent text-on-accent" : "border-rule hover:border-accent"}`}
      >
        {s === "done" && <Icon name="check" size={14} />}
      </button>
      <span className="min-w-0 flex-1">
        <span className={`block truncate text-sm ${s === "done" ? "text-ink-3 line-through" : ""}`}>{t.data.title}</span>
        <span className="block text-xs text-ink-3">
          <span className="num">{t.data.time}</span> · {t.data.minutes} {L("د", "min")}
          {s === "postponed" && ` · ${L("أُجلت", "Postponed")}`}
          {s === "skipped" && ` · ${L("تُجاوزت", "Skipped")}`}
        </span>
      </span>
      {t.data.priority === "high" && <Badge tone="warn">{L("مهم", "High")}</Badge>}
      {onEdit && !s && (
        <>
          <IconBtn
            icon="chevron"
            label={L("تأجيل للغد", "Postpone to tomorrow")}
            onClick={() => void run(() => r.mark(t.id, date, "postponed", { to: addDay(date, 1) }), L("أُجلت للغد", "Moved to tomorrow"))}
          />
          <IconBtn icon="minus" label={L("تجاوز اليوم", "Skip today")} onClick={() => void run(() => r.mark(t.id, date, "skipped"))} />
        </>
      )}
      {onEdit && <IconBtn icon="edit" label={L("تعديل", "Edit")} onClick={onEdit} />}
    </li>
  );
}
function Inner() {
  const { L } = useL();
  const d = useDates();
  const tz = zoneOf(useApp());
  const r = useRoutine();
  const [view, setView] = useState<"day" | "week" | "month">("day");
  const today = dateKey(Date.now(), tz);
  const [date, setDate] = useState(today);
  const [id, setId] = useParam("id");
  const [create, setCreate] = useState(false);
  const { busy, run } = useAction();
  const remove = useRemove("task", r.tasks);
  const cur = r.tasks.items.find((t) => t.id === id);
  const range = useMemo(() => {
    if (view === "day") return [date];
    const wd = new Date(`${date}T12:00:00Z`).getUTCDay();
    if (view === "week") return Array.from({ length: 7 }, (_, i) => addDay(date, i - wd));
    const first = `${date.slice(0, 7)}-01`;
    const lead = new Date(`${first}T12:00:00Z`).getUTCDay();
    const days = new Date(Date.UTC(+date.slice(0, 4), +date.slice(5, 7), 0)).getUTCDate();
    return Array.from({ length: Math.ceil((lead + days) / 7) * 7 }, (_, i) => addDay(first, i - lead));
  }, [view, date]);
  const move = (n: number) => {
    if (view !== "month") return setDate(addDay(date, n * (view === "day" ? 1 : 7)));
    const x = new Date(Date.UTC(+date.slice(0, 4), +date.slice(5, 7) - 1 + n, 1));
    setDate(x.toISOString().slice(0, 10));
  };
  const past = range.filter((x) => x <= today && (view !== "month" || x.slice(0, 7) === date.slice(0, 7)));
  const all = past.flatMap((x) => r.due(x).map((t) => r.logOf(t.id, x)?.data.status));
  const done = all.filter((x) => x === "done").length;
  const initial = { date, time: "08:00", tz, minutes: 30, phase: "any" as const };
  const make = (
    <button className="btn" onClick={() => setCreate(true)}>
      <Icon name="plus" size={16} />
      {L("مهمة جديدة", "New task")}
    </button>
  );
  if (r.tasks.loading && !r.tasks.items.length) return <Loading />;
  return (
    <>
      <PageHead
        icon="calendar"
        title={L("الروتين", "Routine")}
        sub={L(
          "مهامك قبل الجلسة وأثناءها وبعدها، متكررة ومرتبطة بأهدافك.",
          "What you do before, during and after the session; repeating, and tied to your goals.",
        )}
        actions={make}
      />
      {!!r.tasks.error && <Failed error={r.tasks.error} retry={() => void r.tasks.reload()} />}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Segments
          label={L("العرض", "View")}
          value={view}
          onChange={setView}
          items={[
            { id: "day", label: L("يوم", "Day") },
            { id: "week", label: L("أسبوع", "Week") },
            { id: "month", label: L("شهر", "Month") },
          ]}
        />
        <IconBtn icon="chevron" label={L("السابق", "Previous")} onClick={() => move(-1)} />
        <button className="btn-ghost" onClick={() => setDate(today)}>
          {L("اليوم", "Today")}
        </button>
        <span className="rotate-180">
          <IconBtn icon="chevron" label={L("التالي", "Next")} onClick={() => move(1)} />
        </span>
        <span className="font-semibold">{view === "month" ? date.slice(0, 7) : d.plain(date)}</span>
        {all.length > 0 && (
          <span className="ms-auto flex items-center gap-2 text-sm">
            {L("الالتزام", "Kept")}
            <span className="num font-semibold">
              {done}/{all.length}
            </span>
            <span className="w-24">
              <Bar value={(done / all.length) * 100} label={L("الالتزام", "Kept")} />
            </span>
          </span>
        )}
      </div>
      {!r.tasks.items.length ? (
        <Card>
          <Empty
            icon="calendar"
            title={L("لا روتين بعد", "No routine yet")}
            text={L(
              "ابدأ بأربع مهام أساسية وعدّلها كما يناسبك، أو أضف مهمتك الأولى.",
              "Start with four basic tasks and adjust them, or add your own.",
            )}
            action={
              <>
                <button
                  className="btn"
                  disabled={busy}
                  onClick={() =>
                    void run(
                      async () => {
                        for (const [phase, time, a, e] of START)
                          await r.tasks.save({
                            ...initial,
                            title: L(a, e),
                            phase,
                            time,
                            repeat: "weekdays",
                            days: [],
                            priority: "normal",
                            note: "",
                            archived: false,
                          });
                        return true;
                      },
                      L("أُضيف الروتين", "Routine added"),
                    )
                  }
                >
                  {L("أضف المهام الأربع", "Add the four tasks")}
                </button>
                <button className="btn-line" onClick={() => setCreate(true)}>
                  {L("مهمة من عندي", "My own task")}
                </button>
              </>
            }
          />
        </Card>
      ) : view === "day" ? (
        <div className="grid gap-4 lg:grid-cols-2">
          {(Object.keys(PHASE) as (keyof typeof PHASE)[]).map((p) => {
            const list = r.due(date).filter((t) => t.data.phase === p);
            if (!list.length && p === "any") return null;
            return (
              <Card key={p} title={L(...PHASE[p])} icon="calendar">
                {list.length ? (
                  <ul className="divide-y divide-hair">
                    {list.map((t) => (
                      <TaskRow key={t.id} t={t} date={date} r={r} onEdit={() => setId(t.id)} />
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-ink-3">{L("لا مهام في هذا الجزء.", "Nothing in this part.")}</p>
                )}
              </Card>
            );
          })}
        </div>
      ) : (
        <div className="grid grid-cols-7 gap-1 sm:gap-2">
          {range.map((x) => {
            const list = r.due(x);
            const ok = list.filter((t) => r.logOf(t.id, x)?.data.status === "done").length;
            const off = view === "month" && x.slice(0, 7) !== date.slice(0, 7);
            return (
              <button
                key={x}
                onClick={() => (setDate(x), setView("day"))}
                className={`tile min-h-[74px] !p-2 text-start align-top ${x === today ? "!border-accent" : ""} ${off ? "opacity-40" : ""}`}
              >
                <span className="num text-xs font-semibold">{+x.slice(8)}</span>
                {list.length > 0 && (
                  <span className={`mt-1 block text-[11px] ${ok === list.length ? "text-up-ink" : "text-ink-2"}`}>
                    <span className="num">
                      {ok}/{list.length}
                    </span>
                  </span>
                )}
                {view === "week" && (
                  <span className="mt-1 hidden space-y-0.5 sm:block">
                    {list.slice(0, 5).map((t) => (
                      <span key={t.id} className="block truncate text-[11px] text-ink-2">
                        {t.data.title}
                      </span>
                    ))}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
      {(create || cur) && (
        <RecordDialog
          kind="task"
          title={cur ? L("تعديل المهمة", "Edit task") : L("مهمة جديدة", "New task")}
          defs={FIELDS}
          initial={initial}
          record={cur}
          save={r.tasks.save}
          onClose={() => (setCreate(false), cur && setId(undefined))}
        >
          {cur && (
            <button type="button" className="btn-danger mt-4" onClick={() => void remove(cur).then((ok) => ok && setId(undefined))}>
              <Icon name="trash" size={15} />
              {L("حذف المهمة", "Delete task")}
            </button>
          )}
        </RecordDialog>
      )}
    </>
  );
}
export const RoutineView = () => (
  <Private>
    <Inner />
  </Private>
);
