import { occursOn, type Recurrence } from "@tradingworld/shared";
import type { Repositories } from "../repositories/memory.js";

/**
 * Progress and achievements are derived from what is stored, each with its source and date. Nothing here rewards the
 * number of trades, their size or their profit, and clicking twice earns nothing: the same records give the same answer.
 */
export interface Achievement {
  id: string;
  title: { ar: string; en: string };
  rule: { ar: string; en: string };
  /** ms; undefined = not reached */
  at?: number;
  have: number;
  need: number;
  /** the record that proves it */
  source?: string;
}
const rec = (repos: Repositories, kind: string, ownerId: string) => repos.docs.list({ collection: `rec:${kind}`, ownerId, limit: 10_000 });

export async function activity(repos: Repositories, userId: string) {
  const [analysis, backtest, replay, review, lesson, progress, plans, log, notes, playbook] = await Promise.all(
    ["analysis", "backtest", "replay", "review", "lesson", "contentProgress", "dayPlan", "taskLog", "note", "playbook"].map((k) =>
      rec(repos, k, userId),
    ),
  );
  return {
    analysis: analysis!,
    backtest: backtest!,
    replay: replay!.filter((r) => r.data.done && ((r.data.decisions as unknown[]) ?? []).length),
    review: review!,
    lesson: lesson!.filter((l) => l.data.approved),
    lessons: progress!.filter((p) => p.data.status === "completed"),
    plans: plans!.filter((p) => p.data.closed),
    log: log!.filter((l) => l.data.status === "done"),
    notes: notes!,
    playbook: playbook!,
  };
}

export async function achievementsOf(repos: Repositories, userId: string): Promise<Achievement[]> {
  const a = await activity(repos, userId);
  const nth = (list: { id: string; createdAt: number }[], n: number) => [...list].sort((x, y) => x.createdAt - y.createdAt)[n - 1];
  const make = (
    id: string,
    list: { id: string; createdAt: number }[],
    need: number,
    ar: string,
    en: string,
    rar: string,
    ren: string,
  ): Achievement => {
    const hit = nth(list, need);
    return {
      id,
      title: { ar, en },
      rule: { ar: rar, en: ren },
      have: Math.min(list.length, need),
      need,
      at: hit?.createdAt,
      source: hit?.id,
    };
  };
  // seven different days in a row with a closed day plan
  const days = [...new Set(a.plans.map((p) => String(p.data.date)))].sort();
  let run = 0;
  let best = 0;
  let endAt: string | undefined;
  days.forEach((d, i) => {
    run = i && Date.parse(d) - Date.parse(days[i - 1]!) === 864e5 ? run + 1 : 1;
    best = Math.max(best, run);
    if (run === 7 && !endAt) endAt = d;
  });
  const weekProof = a.plans.find((p) => p.data.date === endAt);
  return [
    make(
      "first-analysis",
      a.analysis,
      1,
      "أول تحليل محفوظ",
      "First saved analysis",
      "احفظ تحليلًا من الشارت",
      "Save an analysis from the chart",
    ),
    make(
      "first-lesson",
      a.lessons,
      1,
      "أول درس مكتمل",
      "First lesson completed",
      "أكمل درسًا واجتز اختباره",
      "Finish a lesson and pass its test",
    ),
    make("ten-lessons", a.lessons, 10, "عشرة دروس", "Ten lessons", "أكمل عشرة دروس مختلفة", "Finish ten different lessons"),
    make(
      "first-backtest",
      a.backtest,
      1,
      "أول اختبار تاريخي موثق",
      "First documented backtest",
      "احفظ اختبارًا بإعداداته وبياناته",
      "Save a test with its settings and data",
    ),
    make(
      "first-replay",
      a.replay,
      1,
      "أول جلسة إعادة",
      "First replay session",
      "أنهِ جلسة فيها قرار قبل كشف الحركة",
      "Finish a session with a decision made before the move",
    ),
    make("first-review", a.review, 1, "أول مراجعة صفقة", "First trade review", "راجع صفقة مغلقة", "Review a closed trade"),
    make("ten-reviews", a.review, 10, "عشر مراجعات", "Ten reviews", "راجع عشر صفقات مختلفة", "Review ten different trades"),
    make("own-rules", a.playbook, 1, "قواعدي مكتوبة", "Rules in writing", "احفظ دفتر قواعدك", "Save your playbook"),
    make(
      "own-lesson",
      a.lesson,
      1,
      "درس من أخطائي",
      "A lesson from my mistakes",
      "اعتمد درسًا كتبته من صفقاتك",
      "Approve a lesson drawn from your trades",
    ),
    {
      id: "plan-week",
      title: { ar: "أسبوع التزام", en: "A week on plan" },
      rule: { ar: "سبعة أيام متتالية بخطة ومراجعة مغلقة", en: "Seven days in a row with a plan and a closed review" },
      have: Math.min(best, 7),
      need: 7,
      at: weekProof?.updatedAt,
      source: weekProof?.id,
    },
  ];
}

/** How far a goal is, counted from the records of its period, or from its own steps. */
export async function goalProgress(repos: Repositories, userId: string, goal: Record<string, unknown>): Promise<number> {
  const from = Date.parse(`${String(goal.from)}T00:00:00Z`);
  const to = Date.parse(`${String(goal.dueAt)}T23:59:59Z`);
  const inside = (list: { createdAt: number }[]) => list.filter((d) => d.createdAt >= from && d.createdAt <= to).length;
  const byDate = (list: { data: Record<string, unknown> }[]) =>
    new Set(list.map((d) => String(d.data.date)).filter((d) => d >= String(goal.from) && d <= String(goal.dueAt))).size;
  if (goal.metric === "steps") return ((goal.steps as { done: boolean }[]) ?? []).filter((s) => s.done).length;
  if (goal.metric === "journal") return (await repos.journal.list(userId)).filter((t) => t.createdAt >= from && t.createdAt <= to).length;
  const a = await activity(repos, userId);
  switch (goal.metric) {
    case "lessons":
      return inside(a.lessons);
    case "reviews":
      return inside(a.review);
    case "backtests":
      return inside(a.backtest);
    case "replays":
      return inside(a.replay);
    case "plan_days":
      return byDate(a.plans);
    case "routine":
      return a.log.filter((l) => String(l.data.date) >= String(goal.from) && String(l.data.date) <= String(goal.dueAt)).length;
    default:
      return 0;
  }
}

/** Share of the routine's due tasks that were done between two dates (YYYY-MM-DD). */
export async function routineRate(
  repos: Repositories,
  userId: string,
  from: string,
  to: string,
): Promise<{ due: number; done: number; postponed: number; skipped: number }> {
  const tasks = (await rec(repos, "task", userId)).filter((t) => !t.data.archived);
  const log = new Map(
    (await rec(repos, "taskLog", userId)).map((l) => [`${String(l.data.taskId)}:${String(l.data.date)}`, String(l.data.status)]),
  );
  const out = { due: 0, done: 0, postponed: 0, skipped: 0 };
  for (let t = Date.parse(from); t <= Date.parse(to); t += 864e5) {
    const d = new Date(t).toISOString().slice(0, 10);
    for (const x of tasks) {
      if (!occursOn(x.data as unknown as Recurrence, d)) continue;
      out.due++;
      const s = log.get(`${x.id}:${d}`);
      if (s === "done") out.done++;
      else if (s === "postponed") out.postponed++;
      else if (s === "skipped") out.skipped++;
    }
  }
  return out;
}
