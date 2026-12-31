"use client";
import { useState } from "react";
import type { RecordData } from "@tradingworld/shared";
import { useApi } from "@/hooks/useApi";
import { useApp, zoneOf } from "@/store/useApp";
import { dateKey } from "@tradingworld/shared";
import type { FieldDef, Words } from "../ui/form";
import { Icon } from "../Icon";
import { Badge, Bar, Private, Segments, useAction, useDates, useL, type Tone } from "../ui/kit";
import { Board } from "./Board";
import { LinkChips, linksField, RecordSelect } from "./parts";

const strategyField: FieldDef = {
  name: "strategyId",
  label: ["الاستراتيجية", "Strategy"],
  type: "custom",
  half: true,
  render: (v, set) => <RecordSelect kind="strategy" value={v as string} onChange={set} />,
};

// ── 23 trader memory
const MEM: Record<RecordData<"memory">["kind"], Words> = {
  lesson: ["درس", "Lesson"],
  example: ["مثال", "Example"],
  mistake: ["خطأ", "Mistake"],
  preference: ["تفضيل", "Preference"],
};
export function MemoryView() {
  const { L } = useL();
  const { run } = useAction();
  const [kind, setKind] = useState("all");
  return (
    <Private>
      <Board
        kind="memory"
        icon="brain"
        title={["ذاكرة المتداول", "Trader memory"]}
        sub={[
          "دروسك وأخطاؤك وتفضيلاتك. كلها خاصة بك، ولا يقرأ المساعد إلا ما تسمح به عنصرًا بعنصر.",
          "Your lessons, mistakes and preferences. Private to you; the assistant reads only what you allow, item by item.",
        ]}
        add={["إضافة إلى الذاكرة", "Add to memory"]}
        initial={{ kind: "lesson" }}
        defs={[
          { name: "title", label: ["العنوان", "Title"], type: "text" },
          { name: "kind", label: ["النوع", "Kind"], type: "select", half: true, options: Object.entries(MEM).map(([k, w]) => [k, ...w]) },
          { name: "symbol", label: ["الأصل", "Instrument"], type: "symbol", half: true },
          { name: "body", label: ["التفاصيل", "Details"], type: "area" },
          { name: "issue", label: ["المشكلة أو الموضوع", "Issue or topic"], type: "text", half: true },
          strategyField,
          { name: "tags", label: ["الوسوم", "Tags"], type: "tags" },
          {
            name: "useForAi",
            label: ["اسمح للمساعد بقراءة هذا العنصر", "Let the assistant read this item"],
            type: "switch",
            hint: [
              "مغلق افتراضيًا. يعمل فقط إذا كانت ذاكرة المساعد مفعّلة في الإعدادات.",
              "Off by default. Works only when the assistant's memory is on in Settings.",
            ],
          },
          { name: "pinned", label: ["تثبيت في الأعلى", "Pin to the top"], type: "switch" },
          { name: "archived", label: ["أرشفة", "Archive"], type: "switch" },
          linksField,
        ]}
        find={(d) => `${d.title} ${d.body} ${d.tags.join(" ")} ${d.issue}`}
        filter={(r) => (kind === "archived" ? r.data.archived : !r.data.archived && (kind === "all" || r.data.kind === kind))}
        toolbar={
          <Segments
            label={L("النوع", "Kind")}
            value={kind}
            onChange={setKind}
            items={[
              { id: "all", label: L("الكل", "All") },
              ...Object.entries(MEM).map(([id, w]) => ({ id, label: L(...w) })),
              { id: "archived", label: L("الأرشيف", "Archive") },
            ]}
          />
        }
        empty={{
          title: ["ذاكرتك فارغة", "Your memory is empty"],
          text: ["احفظ أول درس تعلمته من صفقة أو اختبار.", "Save the first lesson you took from a trade or a test."],
        }}
        card={(r, q) => (
          <>
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge tone={r.data.kind === "mistake" ? "down" : "gold"}>{L(...MEM[r.data.kind])}</Badge>
              {r.data.symbol && <span className="chip">{r.data.symbol}</span>}
              {r.data.pinned && <Icon name="pin" size={14} className="text-accent" />}
              <button
                className={`chip ms-auto ${r.data.useForAi ? "text-accent-ink" : ""}`}
                aria-pressed={r.data.useForAi}
                onClick={() => void run(() => q.save({ ...r.data, useForAi: !r.data.useForAi }, r))}
              >
                <Icon name={r.data.useForAi ? "eye" : "eye-off"} size={12} />
                {r.data.useForAi ? L("يقرأه المساعد", "Assistant can read") : L("خاص بك وحدك", "Only you")}
              </button>
            </div>
            <h3 className="mt-2 font-semibold">{r.data.title}</h3>
            <p className="mt-1 line-clamp-5 whitespace-pre-wrap text-sm text-ink-2">{r.data.body}</p>
            <div className="mt-2">
              <LinkChips links={r.data.links} />
            </div>
          </>
        )}
      />
    </Private>
  );
}

// ── 35 learning from trades
const LESSON: Record<RecordData<"lesson">["status"], [string, string, Tone]> = {
  practice: ["قيد التدريب", "Practising", "warn"],
  improving: ["يتحسن", "Improving", "gold"],
  reviewed: ["أُتقن", "Mastered", "up"],
};
export function LessonsView() {
  const { L } = useL();
  const { run } = useAction();
  const review = useApi<{ performance: { mistakes: { key: string; n: number }[] } }>(
    useApp((s) => s.token) ? "/performance?mode=real" : null,
  );
  const mistakes = review.data?.performance.mistakes ?? [];
  return (
    <Private>
      <Board
        kind="lesson"
        icon="learn"
        title={["التعلّم من الصفقات", "Learning from trades"]}
        sub={[
          "حوّل كل خطأ إلى قاعدة وتمرين. الدرس لا يُعتمد إلا بقرارك.",
          "Turn each mistake into a rule and an exercise. A lesson counts only once you approve it.",
        ]}
        add={["درس جديد", "New lesson"]}
        defs={[
          { name: "title", label: ["الدرس", "Lesson"], type: "text" },
          { name: "mistake", label: ["ماذا حدث؟", "What happened?"], type: "area" },
          { name: "why", label: ["لماذا حدث؟", "Why did it happen?"], type: "area" },
          { name: "rule", label: ["القاعدة التي كُسرت أو الجديدة", "The rule broken, or the new one"], type: "text" },
          { name: "next", label: ["ماذا سأفعل المرة القادمة؟", "What will I do next time?"], type: "area" },
          { name: "exercise", label: ["تمرين التحسين", "Practice exercise"], type: "area" },
          {
            name: "status",
            label: ["الحالة", "Status"],
            type: "select",
            half: true,
            options: Object.entries(LESSON).map(([k, w]) => [k, w[0], w[1]]),
          },
          { name: "approved", label: ["أعتمد هذا الدرس", "I approve this lesson"], type: "switch", half: true },
          { name: "tags", label: ["الوسوم", "Tags"], type: "tags" },
          linksField,
        ]}
        find={(d) => `${d.title} ${d.mistake} ${d.rule}`}
        before={(_, create) =>
          mistakes.length > 0 && (
            <div className="card mb-4 p-4">
              <p className="mb-2 text-sm font-semibold">{L("أخطاء تكررت في سجلك", "Mistakes repeated in your journal")}</p>
              <div className="flex flex-wrap gap-2">
                {mistakes.slice(0, 8).map((m) => (
                  <button key={m.key} className="btn-ghost" onClick={() => create({ title: m.key, mistake: m.key })}>
                    {m.key} <span className="chip">{m.n}</span>
                    <Icon name="plus" size={13} />
                  </button>
                ))}
              </div>
            </div>
          )
        }
        empty={{
          title: ["لا دروس بعد", "No lessons yet"],
          text: [
            "افتح مراجعة أي صفقة مغلقة وحوّل ملاحظتها إلى درس، أو أضف درسًا بنفسك.",
            "Open the review of a closed trade and turn it into a lesson, or write one yourself.",
          ],
        }}
        card={(r, q) => {
          const [a, e, tone] = LESSON[r.data.status];
          return (
            <>
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge tone={tone}>{L(a, e)}</Badge>
                {!r.data.approved && <Badge>{L("بانتظار اعتمادك", "Awaiting your approval")}</Badge>}
              </div>
              <h3 className="mt-2 font-semibold">{r.data.title}</h3>
              {r.data.rule && <p className="mt-1 text-sm text-accent-ink">{r.data.rule}</p>}
              <p className="mt-1 line-clamp-3 text-sm text-ink-2">{r.data.next || r.data.mistake}</p>
              {r.data.exercise && (
                <p className="mt-2 text-xs text-ink-3">
                  {L("التمرين", "Exercise")}: {r.data.exercise}
                </p>
              )}
              <div className="mt-2">
                <LinkChips links={r.data.links} />
              </div>
              {!r.data.approved && (
                <button
                  className="btn-line mt-3"
                  onClick={() => void run(() => q.save({ ...r.data, approved: true }, r), L("اعتُمد الدرس", "Lesson approved"))}
                >
                  {L("اعتماد الدرس", "Approve lesson")}
                </button>
              )}
            </>
          );
        }}
      />
    </Private>
  );
}

// ── 36 goals
const METRIC: Record<RecordData<"goal">["metric"], Words> = {
  steps: ["خطوات أحددها", "Steps I list"],
  lessons: ["دروس مكتملة", "Lessons completed"],
  reviews: ["مراجعات صفقات", "Trade reviews"],
  backtests: ["اختبارات تاريخية", "Backtests"],
  replays: ["جلسات إعادة السوق", "Replay sessions"],
  plan_days: ["أيام بخطة يومية", "Days with a plan"],
  routine: ["مهام روتين منجزة", "Routine tasks done"],
  journal: ["صفقات مسجلة", "Trades recorded"],
};
const PERIOD: Record<RecordData<"goal">["period"], Words> = {
  daily: ["يومي", "Daily"],
  weekly: ["أسبوعي", "Weekly"],
  monthly: ["شهري", "Monthly"],
  yearly: ["سنوي", "Yearly"],
};
const GSTATUS: Record<RecordData<"goal">["status"], [string, string, Tone | undefined]> = {
  active: ["جارٍ", "Active", "gold"],
  done: ["تحقق", "Done", "up"],
  paused: ["متوقف", "Paused", undefined],
  missed: ["لم يتحقق", "Missed", "down"],
};
export function GoalsView() {
  const { L } = useL();
  const d = useDates();
  const { run } = useAction();
  const tz = zoneOf(useApp());
  const token = useApp((s) => s.token);
  const p = useApi<{ goals: { id: string; progress: number }[] }>(token ? "/progress" : null);
  const [period, setPeriod] = useState("all");
  const today = dateKey(Date.now(), tz);
  const uid = () => crypto.randomUUID().slice(0, 12);
  return (
    <Private>
      <Board
        kind="goal"
        icon="target"
        title={["الأهداف", "Goals"]}
        sub={[
          "أهداف تُقاس بما تفعله: دروس ومراجعات والتزام. لا أهداف ربح، لأن النتيجة ليست بيدك.",
          "Goals measured by what you do: lessons, reviews, discipline. No profit goals; the result is not in your hands.",
        ]}
        add={["هدف جديد", "New goal"]}
        initial={{ period: "weekly", metric: "steps", from: today, dueAt: dateKey(Date.now() + 7 * 864e5, tz), target: 1 }}
        beforeSave={(g) => (g.metric === "steps" && g.steps.length ? { ...g, target: g.steps.length } : g)}
        defs={[
          { name: "title", label: ["الهدف", "Goal"], type: "text" },
          { name: "reason", label: ["لماذا يهمني؟", "Why does it matter to me?"], type: "area" },
          {
            name: "period",
            label: ["الفترة", "Period"],
            type: "select",
            half: true,
            options: Object.entries(PERIOD).map(([k, w]) => [k, ...w]),
          },
          {
            name: "metric",
            label: ["كيف يُقاس؟", "How is it measured?"],
            type: "select",
            half: true,
            options: Object.entries(METRIC).map(([k, w]) => [k, ...w]),
          },
          {
            name: "target",
            label: ["العدد المطلوب", "Number to reach"],
            type: "number",
            half: true,
            min: 1,
            max: 10000,
            when: (x) => x.metric !== "steps",
          },
          { name: "from", label: ["من", "From"], type: "date", half: true },
          { name: "dueAt", label: ["إلى", "To"], type: "date", half: true },
          {
            name: "steps",
            label: ["الخطوات", "Steps"],
            type: "custom",
            when: (x) => x.metric === "steps",
            render: (v, set) => {
              const steps = (v as RecordData<"goal">["steps"]) ?? [];
              return <Steps value={steps} set={set} uid={uid} />;
            },
          },
          {
            name: "status",
            label: ["الحالة", "Status"],
            type: "select",
            half: true,
            options: Object.entries(GSTATUS).map(([k, w]) => [k, w[0], w[1]]),
          },
          { name: "review", label: ["مراجعة الهدف", "Review"], type: "area" },
        ]}
        find={(x) => `${x.title} ${x.reason}`}
        filter={(r) => period === "all" || r.data.period === period}
        toolbar={
          <Segments
            label={L("الفترة", "Period")}
            value={period}
            onChange={setPeriod}
            items={[{ id: "all", label: L("الكل", "All") }, ...Object.entries(PERIOD).map(([id, w]) => ({ id, label: L(...w) }))]}
          />
        }
        empty={{
          title: ["لا أهداف بعد", "No goals yet"],
          text: ["ابدأ بهدف أسبوعي صغير، مثل: مراجعة ثلاث صفقات.", "Start with one small weekly goal, such as reviewing three trades."],
        }}
        card={(r, q) => {
          const g = r.data;
          const done =
            g.metric === "steps" ? g.steps.filter((s) => s.done).length : (p.data?.goals.find((x) => x.id === r.id)?.progress ?? 0);
          const target = g.metric === "steps" ? Math.max(1, g.steps.length || g.target) : g.target;
          const [a, e, tone] = GSTATUS[g.status];
          return (
            <>
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge tone={tone}>{L(a, e)}</Badge>
                <span className="chip">{L(...PERIOD[g.period])}</span>
                <span className="ms-auto text-xs text-ink-3">{d.plain(g.dueAt)}</span>
              </div>
              <h3 className="mt-2 font-semibold">{g.title}</h3>
              {g.reason && <p className="mt-1 line-clamp-2 text-sm text-ink-2">{g.reason}</p>}
              <div className="mt-3 flex items-center justify-between text-xs text-ink-2">
                <span>{L(...METRIC[g.metric])}</span>
                <span className="num font-semibold">
                  {done}/{target}
                </span>
              </div>
              <div className="mt-1.5">
                <Bar value={(done / target) * 100} label={g.title} />
              </div>
              {g.metric === "steps" && (
                <ul className="mt-3 space-y-1">
                  {g.steps.map((s) => (
                    <li key={s.id}>
                      <label className="flex min-h-[32px] cursor-pointer items-center gap-2 text-sm">
                        <input
                          type="checkbox"
                          className="h-4 w-4"
                          checked={s.done}
                          onChange={() =>
                            void run(() => q.save({ ...g, steps: g.steps.map((x) => (x.id === s.id ? { ...x, done: !x.done } : x)) }, r))
                          }
                        />
                        <span className={s.done ? "text-ink-3 line-through" : ""}>{s.text}</span>
                      </label>
                    </li>
                  ))}
                </ul>
              )}
              {g.status === "active" && done >= target && (
                <button
                  className="btn-line mt-3"
                  onClick={() => void run(() => q.save({ ...g, status: "done" }, r), L("أحسنت، تحقق الهدف", "Well done, goal reached"))}
                >
                  <Icon name="check" size={15} />
                  {L("إنهاء الهدف", "Finish goal")}
                </button>
              )}
            </>
          );
        }}
      />
    </Private>
  );
}
function Steps({
  value,
  set,
  uid,
}: {
  value: { id: string; text: string; done: boolean }[];
  set: (v: unknown) => void;
  uid: () => string;
}) {
  const { L } = useL();
  const [t, setT] = useState("");
  const add = () => {
    if (t.trim()) set([...value, { id: uid(), text: t.trim(), done: false }]);
    setT("");
  };
  return (
    <div className="space-y-1.5">
      {value.map((s) => (
        <div key={s.id} className="flex gap-1.5">
          <input
            className="input"
            value={s.text}
            aria-label={L("خطوة", "Step")}
            onChange={(e) => set(value.map((x) => (x.id === s.id ? { ...x, text: e.target.value } : x)))}
          />
          <button
            type="button"
            className="btn-icon"
            aria-label={L("إزالة", "Remove")}
            onClick={() => set(value.filter((x) => x.id !== s.id))}
          >
            <Icon name="close" size={14} />
          </button>
        </div>
      ))}
      <input
        className="input"
        value={t}
        placeholder={L("أضف خطوة ثم Enter", "Add a step, then Enter")}
        aria-label={L("خطوة جديدة", "New step")}
        onChange={(e) => setT(e.target.value)}
        onBlur={add}
        onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), add())}
      />
    </div>
  );
}
