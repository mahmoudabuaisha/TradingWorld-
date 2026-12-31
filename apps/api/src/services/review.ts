import type { JournalTrade } from "../repositories/memory.js";
import type { RecordData } from "@tradingworld/shared";

type Check = { key: string; state: "ok" | "bad" | "unknown"; text: string };
/**
 * The trade review: was the decision a good one, judged only on what was recorded and before looking at the money. A
 * losing trade that kept its rules scores high; a winner without a stop or a reason does not. What was not recorded is
 * listed as a limit and never guessed.
 */
export function reviewTrade(
  t: JournalTrade,
  ctx: {
    locale: "ar" | "en";
    rules?: { perTradePercent?: number };
    playbook?: { version: number; data: RecordData<"playbook"> };
    hasBefore: boolean;
    hasAfter: boolean;
    scenario?: boolean;
    analysis?: boolean;
    balance?: number;
  },
): Omit<RecordData<"review">, "tradeId" | "mode"> {
  const L = (ar: string, en: string) => (ctx.locale === "ar" ? ar : en);
  const checks: Check[] = [];
  const add = (key: string, state: Check["state"], text: string) => checks.push({ key, state, text });
  const dir = t.direction === "long" ? 1 : -1;
  add(
    "stop",
    (t.entry - t.stopLoss) * dir > 0 ? "ok" : "bad",
    (t.entry - t.stopLoss) * dir > 0
      ? L("وقف الخسارة محدد في الجهة الصحيحة.", "The stop was set on the right side.")
      : L("لم يكن هناك وقف خسارة صالح.", "There was no valid stop."),
  );
  add(
    "reason",
    t.reason ? "ok" : "bad",
    t.reason
      ? L("سبب الدخول مكتوب قبل النتيجة.", "The reason for entering is written down.")
      : L("سبب الدخول غير مسجل.", "No reason for entering was recorded."),
  );
  const planned = t.takeProfit !== undefined ? Math.abs(t.takeProfit - t.entry) / (Math.abs(t.entry - t.stopLoss) || 1) : undefined;
  add(
    "target",
    planned === undefined ? "unknown" : planned >= 1 ? "ok" : "bad",
    planned === undefined
      ? L("لا هدف مسجل.", "No target was recorded.")
      : L(`العائد المخطط ${planned.toFixed(2)}R.`, `Planned reward ${planned.toFixed(2)}R.`),
  );
  const limit = ctx.rules?.perTradePercent;
  if (limit !== undefined && t.riskAmount !== undefined && ctx.balance) {
    const pct = (t.riskAmount / ctx.balance) * 100;
    add(
      "risk",
      pct <= limit * 1.02 ? "ok" : "bad",
      L(`المخاطرة ${pct.toFixed(2)}% وحدك ${limit}%.`, `Risk ${pct.toFixed(2)}% against your limit of ${limit}%.`),
    );
  } else
    add(
      "risk",
      "unknown",
      L(
        "لا يمكن مقارنة المخاطرة بحدك: المبلغ أو الحد أو الرصيد غير مسجل.",
        "Risk cannot be compared with your limit: the amount, the limit or the balance is not recorded.",
      ),
    );
  // a loss far beyond the planned risk means the stop was moved or not respected
  if (t.rMultiple !== undefined) {
    const kept = t.rMultiple >= -1.15;
    add(
      "exit",
      kept ? "ok" : "bad",
      kept
        ? L("الخروج احترم الخسارة المخططة.", "The exit kept to the planned loss.")
        : L(
            `الخسارة ${t.rMultiple}R تجاوزت المخطط: وقف محرّك أو فجوة سعرية.`,
            `The loss of ${t.rMultiple}R went past the plan: a moved stop or a gap.`,
          ),
    );
  }
  const held = Object.values(t.meta.checks ?? {});
  if (held.length)
    add(
      "rules",
      held.every(Boolean) ? "ok" : "bad",
      L(
        `تحقق ${held.filter(Boolean).length} من ${held.length} قواعد${t.meta.playbookVersion ? ` في الإصدار ${t.meta.playbookVersion} من دفترك` : ""}.`,
        `${held.filter(Boolean).length} of ${held.length} rules held${t.meta.playbookVersion ? ` (playbook version ${t.meta.playbookVersion})` : ""}.`,
      ),
    );
  else if (t.meta.followedPlan !== undefined)
    add(
      "rules",
      t.meta.followedPlan ? "ok" : "bad",
      t.meta.followedPlan
        ? L("سجلت أنك التزمت بالخطة.", "You marked the plan as followed.")
        : L("سجلت أنك خرجت عن الخطة.", "You marked the plan as not followed."),
    );
  else add("rules", "unknown", L("لم تسجل هل التزمت بالخطة.", "Whether you followed the plan is not recorded."));
  const mistakes = t.meta.mistakes ?? [];
  if (mistakes.length) add("mistakes", "bad", L(`أخطاء سجلتها: ${mistakes.join("، ")}.`, `Mistakes you recorded: ${mistakes.join(", ")}.`));
  const judged = checks.filter((c) => c.state !== "unknown");
  const process = judged.length >= 3 ? Math.round((judged.filter((c) => c.state === "ok").length / judged.length) * 100) : null;
  const o = t.net ?? t.rMultiple;
  const result = o === undefined ? "unknown" : o > 0 ? "win" : o < 0 ? "loss" : "breakeven";
  const limits = checks.filter((c) => c.state === "unknown").map((c) => c.text);
  if (!ctx.hasBefore) limits.push(L("لا توجد لقطة قبل الدخول.", "There is no snapshot from before the entry."));
  if (!ctx.hasAfter) limits.push(L("لا توجد لقطة بعد الخروج.", "There is no snapshot from after the exit."));
  if (!ctx.analysis && !ctx.scenario)
    limits.push(
      L(
        "الصفقة غير مربوطة بتحليل أو سيناريو، فلا تُقارن الخطة بما حدث.",
        "The trade is not linked to an analysis or scenario, so the plan cannot be compared with what happened.",
      ),
    );
  const good = process !== null && process >= 75;
  const summary =
    process === null
      ? L(
          "المسجَّل لا يكفي للحكم على القرار. أكمل السبب والهدف والالتزام ثم أعد المراجعة.",
          "Too little is recorded to judge the decision. Fill in the reason, the target and the plan, then review again.",
        )
      : result === "loss" && good
        ? L(
            "خسارة بقرار ملتزم: النتيجة لا تعني أن القرار خاطئ. لا تغيّر قاعدة بسبب صفقة واحدة.",
            "A loss on a disciplined decision: the result does not make the decision wrong. Do not change a rule over one trade.",
          )
        : result === "win" && !good
          ? L(
              "ربح بقرار ضعيف: النتيجة لا تجعل القرار صحيحًا. ما نقص هنا قد يكلّف في المرة القادمة.",
              "A win on a weak decision: the result does not make it right. What was missing here may cost you next time.",
            )
          : good
            ? L("قرار ملتزم بما سجلته من خطة.", "A decision that kept to the plan you recorded.")
            : L("القرار خرج عن الخطة في نقاط واضحة أدناه.", "The decision left the plan at the points below.");
  const first = checks.find((c) => c.state === "bad");
  const STEP: Record<string, [string, string]> = {
    stop: [
      "قبل الصفقات الثلاث القادمة: لا تفتح نافذة التنفيذ قبل كتابة الوقف.",
      "Before your next three trades, do not open the ticket until the stop is written.",
    ],
    reason: [
      "اكتب سبب الدخول في سطر واحد قبل التنفيذ في صفقاتك الخمس القادمة.",
      "Write the reason in one line before entering, for your next five trades.",
    ],
    target: ["أعد ثلاث صفقات تجريبية بهدف لا يقل عن 1R.", "Take three demo trades with a target of at least 1R."],
    risk: ["احسب الحجم في الحاسبة قبل كل دخول هذا الأسبوع.", "Size every entry with the calculator this week."],
    exit: ["تدرّب في إعادة السوق على خمس حالات دون تحريك الوقف.", "Practise five cases in the market replay without moving the stop."],
    rules: ["استخدم قائمة الفحص من دفترك قبل كل دخول هذا الأسبوع.", "Use your playbook's checklist before every entry this week."],
    mistakes: ["حوّل هذا الخطأ إلى درس شخصي بتمرين واحد.", "Turn this mistake into a personal lesson with one exercise."],
  };
  return {
    process,
    result,
    checks,
    strengths: checks.filter((c) => c.state === "ok").map((c) => c.text),
    errors: checks.filter((c) => c.state === "bad").map((c) => c.text),
    limits,
    step: first ? L(...(STEP[first.key] ?? STEP.rules!)) : L("واصل التسجيل بنفس الدقة.", "Keep recording with the same care."),
    summary,
    provider: "rules-1",
  };
}
