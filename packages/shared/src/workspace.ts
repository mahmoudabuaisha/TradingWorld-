import { z } from "zod";
import { chartFrame, TIMEFRAMES } from "./timeframes.js";
import { strategyRulesSchema, costsSchema } from "./strategy.js";
import { isTimeZone } from "./zones.js";

/**
 * Everything a user keeps on the platform is a workspace record: one store, one API, one sync and conflict rule, one
 * export, one search. Each section of the platform is a schema here and a page over it.
 *
 * `versioned` kinds keep every past version (strategies, playbook, scenarios: a trade stays tied to the version it was
 * made under). `frozen` fields can never change after creation (a snapshot's image, a scenario's original).
 */
const text = (max: number) => z.string().trim().max(max);
const need = (max: number) => z.string().trim().min(1).max(max);
const id = z.string().min(1).max(80);
const tf = z.enum(TIMEFRAMES);
/** any timeframe a chart can show, custom ones included */
const frame = z
  .string()
  .max(8)
  .refine((v) => chartFrame(v) !== undefined, "unknown timeframe");
const symbol = z.string().min(3).max(20);
const list = (max: number, n = 40) => z.array(text(max)).max(n).default([]);
const score = z.number().int().min(1).max(5);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const tz = z.string().max(60).refine(isTimeZone, "unknown time zone");
const tick = z.object({ id, text: need(300), done: z.boolean().default(false) });
export const linkSchema = z.object({
  type: z.enum([
    "trade",
    "strategy",
    "setup",
    "scenario",
    "snapshot",
    "analysis",
    "note",
    "lesson",
    "goal",
    "task",
    "backtest",
    "symbol",
    "content",
    "room",
    "demo",
    "replay",
  ]),
  id,
  label: text(160).optional(),
});
export type RecordLink = z.infer<typeof linkSchema>;
const links = z.array(linkSchema).max(30).default([]);
const tags = z.array(need(40)).max(20).default([]);

const caseSchema = z.object({
  hypothesis: text(1500).default(""),
  trigger: text(800).default(""),
  level: z.number().positive().optional(),
  zoneTop: z.number().positive().optional(),
  zoneBottom: z.number().positive().optional(),
  evidence: text(800).default(""),
  cancel: text(800).default(""),
  stop: z.number().positive().optional(),
  targets: z.array(z.number().positive()).max(5).default([]),
  riskPercent: z.number().min(0).max(100).optional(),
});

export const recordSchemas = {
  strategy: z.object({
    name: need(120),
    school: text(60).default(""),
    markets: list(20, 10),
    timeframes: z.array(tf).max(12).default([]),
    level: z.enum(["beginner", "intermediate", "advanced"]).default("intermediate"),
    goal: text(400).default(""),
    idea: text(3000).default(""),
    context: list(300),
    poi: text(600).default(""),
    entry: list(300),
    confirm: list(300),
    cancel: list(300),
    stop: text(600).default(""),
    management: text(1500).default(""),
    targets: text(600).default(""),
    minRR: z.number().min(0).max(50).optional(),
    avoid: list(300),
    goodExample: text(1500).default(""),
    badExample: text(1500).default(""),
    /** the measurable part: what the tester, the scanner and the confluence sheet run */
    rules: strategyRulesSchema.optional(),
    basedOn: z.object({ id, version: z.number().int() }).optional(),
    favorite: z.boolean().default(false),
    archived: z.boolean().default(false),
  }),
  setup: z.object({
    name: need(120),
    strategyId: id.optional(),
    strategyVersion: z.number().int().optional(),
    market: text(20).default(""),
    timeframe: tf.optional(),
    context: text(1500).default(""),
    conditions: z
      .array(z.object({ id, text: need(300), required: z.boolean().default(true) }))
      .max(30)
      .default([]),
    confirm: list(300),
    entryZone: text(400).default(""),
    cancel: text(600).default(""),
    stop: text(300).default(""),
    targets: text(300).default(""),
    risk: text(300).default(""),
    success: z.object({ note: text(1500).default(""), snapshotId: id.optional(), tradeId: id.optional() }).default({}),
    failure: z.object({ note: text(1500).default(""), snapshotId: id.optional(), tradeId: id.optional() }).default({}),
    template: z.boolean().default(false),
    tags,
  }),
  scenario: z.object({
    title: need(160),
    symbol,
    timeframe: tf,
    strategyId: id.optional(),
    strategyVersion: z.number().int().optional(),
    setupId: id.optional(),
    analysisId: id.optional(),
    priceAtCreation: z.number().positive().optional(),
    primary: caseSchema,
    alternative: caseSchema.default({}),
    /** the third case is a decision too: what makes today a day without a trade */
    noTrade: text(1500).default(""),
    validUntil: z.number().int().optional(),
    status: z.enum(["planned", "primary", "alternative", "cancelled", "expired"]).default("planned"),
    review: text(3000).default(""),
    links,
  }),
  playbook: z.object({
    title: need(120),
    rules: z
      .array(
        z.object({
          id,
          section: z.enum(["market", "time", "forbidden", "setup", "confirm", "risk", "profit", "loss", "other"]),
          text: need(400),
          active: z.boolean().default(true),
        }),
      )
      .max(100)
      .default([]),
    before: z
      .array(z.object({ id, text: need(300) }))
      .max(30)
      .default([]),
    during: z
      .array(z.object({ id, text: need(300) }))
      .max(30)
      .default([]),
    after: z
      .array(z.object({ id, text: need(300) }))
      .max(30)
      .default([]),
  }),
  memory: z.object({
    title: need(200),
    body: text(5000).default(""),
    kind: z.enum(["lesson", "example", "mistake", "preference"]).default("lesson"),
    symbol: symbol.optional(),
    strategyId: id.optional(),
    issue: text(120).default(""),
    tags,
    pinned: z.boolean().default(false),
    archived: z.boolean().default(false),
    /** the assistant may read this item (only while the memory permission in the settings is on) */
    useForAi: z.boolean().default(false),
    links,
  }),
  note: z.object({
    title: need(200),
    body: text(50_000).default(""),
    folder: text(60).default(""),
    tags,
    pinned: z.boolean().default(false),
    favorite: z.boolean().default(false),
    links,
    files: z.array(id).max(20).default([]),
  }),
  snapshot: z.object({
    symbol,
    timeframe: frame,
    source: text(40),
    /** s: the last candle on the image */
    barTime: z.number().int(),
    price: z.number().positive().optional(),
    fileId: id,
    phase: z.enum(["before", "after", "other"]).default("other"),
    pairId: id.optional(),
    caption: text(2000).default(""),
    tags,
    links,
  }),
  analysis: z.object({
    title: need(200),
    symbol,
    timeframe: frame,
    source: text(40).default(""),
    bias: z.enum(["bullish", "bearish", "neutral"]).default("neutral"),
    summary: text(5000).default(""),
    price: z.number().positive().optional(),
    levels: z
      .array(z.object({ price: z.number(), label: text(80) }))
      .max(40)
      .default([]),
    zones: z
      .array(
        z.object({
          top: z.number(),
          bottom: z.number(),
          direction: z.enum(["bullish", "bearish"]),
          label: text(160),
          score: z.number().optional(),
        }),
      )
      .max(40)
      .default([]),
    drawings: z
      .array(
        z.object({ kind: text(20), points: z.array(z.object({ time: z.number(), price: z.number() })).max(8), text: text(300).optional() }),
      )
      .max(200)
      .default([]),
    primary: text(2000).default(""),
    alternative: text(2000).default(""),
    cancel: text(1000).default(""),
    engineVersion: text(20).optional(),
    strategyId: id.optional(),
    strategyVersion: z.number().int().optional(),
    template: z.boolean().default(false),
    review: text(3000).default(""),
    links,
  }),
  goal: z.object({
    title: need(200),
    reason: text(600).default(""),
    period: z.enum(["daily", "weekly", "monthly", "yearly"]),
    /** measured from what really happened on the platform; `steps` counts the steps below */
    metric: z.enum(["steps", "lessons", "reviews", "backtests", "replays", "plan_days", "routine", "journal"]).default("steps"),
    target: z.number().int().min(1).max(10_000),
    from: day,
    dueAt: day,
    steps: z.array(tick).max(50).default([]),
    status: z.enum(["active", "done", "paused", "missed"]).default("active"),
    review: text(1500).default(""),
  }),
  task: z.object({
    title: need(200),
    phase: z.enum(["pre", "during", "post", "any"]).default("any"),
    date: day,
    time: clock,
    minutes: z.number().int().min(1).max(1440).default(30),
    tz,
    repeat: z.enum(["none", "daily", "weekdays", "weekly", "monthly"]).default("none"),
    days: z.array(z.number().int().min(0).max(6)).max(7).default([]),
    until: day.optional(),
    priority: z.enum(["low", "normal", "high"]).default("normal"),
    goalId: id.optional(),
    remind: z.number().int().min(0).max(1440).optional(),
    note: text(1000).default(""),
    archived: z.boolean().default(false),
  }),
  /** one per task and date (its key), so a repeating task is never counted twice */
  taskLog: z.object({
    taskId: id,
    date: day,
    status: z.enum(["done", "postponed", "skipped"]),
    to: day.optional(),
    reason: text(300).default(""),
  }),
  alarm: z.object({
    title: need(200),
    type: z.enum(["task", "session", "news", "study", "review", "break", "meeting", "other"]).default("other"),
    reason: text(400).default(""),
    date: day,
    time: clock,
    tz,
    repeat: z.enum(["none", "daily", "weekdays", "weekly", "monthly"]).default("none"),
    days: z.array(z.number().int().min(0).max(6)).max(7).default([]),
    until: day.optional(),
    enabled: z.boolean().default(true),
    snoozedUntil: z.number().int().optional(),
    links,
  }),
  psychology: z.object({
    when: z.enum(["before", "after", "day"]),
    scores: z.object({
      focus: score.optional(),
      confidence: score.optional(),
      anxiety: score.optional(),
      rush: score.optional(),
      fatigue: score.optional(),
      fear: score.optional(),
      greed: score.optional(),
      patience: score.optional(),
      sleep: score.optional(),
    }),
    note: text(2000).default(""),
    tradeId: id.optional(),
    at: z.number().int(),
  }),
  lesson: z.object({
    title: need(200),
    mistake: text(1000).default(""),
    rule: text(400).default(""),
    why: text(1500).default(""),
    next: text(1500).default(""),
    exercise: text(1500).default(""),
    status: z.enum(["practice", "improving", "reviewed"]).default("practice"),
    approved: z.boolean().default(false),
    tags,
    links,
  }),
  review: z.object({
    tradeId: id,
    mode: z.enum(["real", "demo", "imported"]),
    process: z.number().min(0).max(100).nullable(),
    result: z.enum(["win", "loss", "breakeven", "unknown"]),
    checks: z
      .array(z.object({ key: text(60), state: z.enum(["ok", "bad", "unknown"]), text: text(400) }))
      .max(30)
      .default([]),
    strengths: list(400),
    errors: list(400),
    limits: list(400),
    step: text(600).default(""),
    summary: text(3000).default(""),
    provider: text(30).default(""),
  }),
  scan: z.object({
    name: need(120),
    symbols: z.array(symbol).max(30).default([]),
    timeframes: z.array(tf).min(1).max(4),
    strategyId: id.optional(),
    strategyVersion: z.number().int().optional(),
    rules: strategyRulesSchema,
    /** how many conditions must hold for a row to be listed */
    minMatch: z.number().int().min(1).max(12).default(1),
    watch: z.boolean().default(false),
  }),
  backtest: z.object({
    name: need(160),
    symbol,
    timeframe: tf,
    source: text(40),
    from: z.number().int(),
    to: z.number().int(),
    bars: z.number().int(),
    /** fingerprint of the candles: the same one means the same data */
    dataHash: text(40),
    engineVersion: text(20),
    strategyId: id.optional(),
    strategyVersion: z.number().int().optional(),
    strategyName: text(120).default(""),
    rules: strategyRulesSchema.optional(),
    kind: z.enum(["trades", "zones"]),
    costs: costsSchema.default({}),
    capital: z.number().positive().optional(),
    riskPercent: z.number().min(0.01).max(100).optional(),
    split: z.number().min(0).max(0.9).optional(),
    result: z.record(z.unknown()),
    group: id.optional(),
    note: text(2000).default(""),
  }),
  replay: z.object({
    symbol,
    timeframe: tf,
    source: text(40),
    start: z.number().int(),
    /** s: how far the session has revealed */
    position: z.number().int(),
    /** how many times the user started this window again */
    repeats: z.number().int().min(0).default(0),
    decisions: z
      .array(
        z.object({
          id,
          at: z.number().int(),
          side: z.enum(["long", "short", "none"]),
          entry: z.number().positive().optional(),
          stop: z.number().positive().optional(),
          target: z.number().positive().optional(),
          reason: text(600).default(""),
          resolvedAt: z.number().int().optional(),
          r: z.number().optional(),
          repeat: z.number().int().default(0),
        }),
      )
      .max(200)
      .default([]),
    note: text(3000).default(""),
    mistakes: list(200),
    done: z.boolean().default(false),
  }),
  pattern: z.object({
    name: need(120),
    symbol,
    timeframe: tf,
    mode: z.enum(["shape", "rules"]),
    shape: z.array(z.number()).max(200).optional(),
    rules: strategyRulesSchema.optional(),
    result: z.record(z.unknown()).default({}),
    note: text(2000).default(""),
  }),
  timer: z.object({
    kind: z.enum(["timer", "stopwatch"]),
    activity: z.enum(["analysis", "learning", "backtest", "review", "break", "other"]),
    label: text(160).default(""),
    plannedSeconds: z.number().min(0).optional(),
    seconds: z.number().min(0).max(864_000),
    laps: z.array(z.number().min(0)).max(500).default([]),
    startedAt: z.number().int(),
    links,
  }),
  calculation: z.object({
    kind: z.enum(["risk", "position", "general"]),
    title: text(160).default(""),
    symbol: symbol.optional(),
    input: z.record(z.unknown()),
    result: z.record(z.unknown()),
    links,
  }),
  dayPlan: z.object({
    date: day,
    assets: z.array(symbol).max(10).default([]),
    timeframes: z.array(tf).max(6).default([]),
    bias: z.enum(["bullish", "bearish", "neutral", "unclear"]).default("unclear"),
    levels: text(1500).default(""),
    news: text(1000).default(""),
    bull: text(1500).default(""),
    bear: text(1500).default(""),
    confirm: text(1000).default(""),
    cancel: text(1000).default(""),
    checks: z.record(z.boolean()).default({}),
    wait: list(60, 10),
    /** decided to stop for the day, and why */
    stopped: z.object({ at: z.number().int(), reason: text(200) }).optional(),
    kept: text(1500).default(""),
    mistakes: text(1500).default(""),
    tomorrow: text(1500).default(""),
    closed: z.boolean().default(false),
  }),
  riskRules: z.object({
    perTradePercent: z.number().min(0.01).max(100).optional(),
    perDayPercent: z.number().min(0.01).max(100).optional(),
    maxDailyLoss: z.number().min(0).optional(),
    maxTrades: z.number().int().min(1).max(500).optional(),
    maxConsecutiveLosses: z.number().int().min(1).max(50).optional(),
    stopRules: list(200, 20),
  }),
  tradingIdentity: z.object({
    level: z.enum(["beginner", "intermediate", "professional"]).optional(),
    test: z
      .object({
        score: z.number().min(0).max(100),
        at: z.number().int(),
        suggested: z.enum(["beginner", "intermediate", "professional"]),
        attempts: z.number().int().min(1),
      })
      .optional(),
    years: z.number().min(0).max(80).optional(),
    markets: list(20, 10),
    assets: z.array(symbol).max(20).default([]),
    schools: list(60, 20),
    style: z.enum(["scalping", "day", "swing", "position", ""]).default(""),
    timeframes: z.array(tf).max(12).default([]),
    sessions: z
      .array(z.enum(["sydney", "tokyo", "london", "newyork"]))
      .max(4)
      .default([]),
    learningGoals: text(1500).default(""),
    strengths: list(200, 20),
    weaknesses: list(200, 20),
  }),
  bookmark: z.object({ type: z.enum(["content", "post", "news", "strategy", "module"]), target: id, title: text(200).default("") }),
  contentProgress: z.object({
    contentId: id,
    contentVersion: z.number().int(),
    status: z.enum(["started", "completed"]),
    /** 0..1, where reading stopped */
    position: z.number().min(0).max(1).default(0),
    attempts: z
      .array(z.object({ at: z.number().int(), score: z.number().min(0).max(100), wrong: z.array(id).max(50) }))
      .max(50)
      .default([]),
    note: text(5000).default(""),
  }),
} as const;

export type RecordKind = keyof typeof recordSchemas;
export type RecordData<K extends RecordKind> = z.infer<(typeof recordSchemas)[K]>;
export const RECORD_KINDS = Object.keys(recordSchemas) as RecordKind[];

export interface RecordMeta {
  versioned?: boolean;
  /** fields that cannot change once saved */
  frozen?: string[];
  /** one record per key: builds the key from the data */
  key?: (d: Record<string, unknown>) => string;
  /** written by the server only */
  serverOnly?: boolean;
  title: { ar: string; en: string };
  /** the field shown in lists and search */
  label?: string;
}
export const RECORD_META: Record<RecordKind, RecordMeta> = {
  strategy: { versioned: true, title: { ar: "استراتيجية", en: "Strategy" }, label: "name" },
  setup: { versioned: true, title: { ar: "نموذج فرصة", en: "Setup" }, label: "name" },
  scenario: {
    versioned: true,
    frozen: ["symbol", "timeframe", "priceAtCreation"],
    title: { ar: "سيناريو", en: "Scenario" },
    label: "title",
  },
  playbook: { versioned: true, title: { ar: "دفتر قواعد", en: "Playbook" }, label: "title" },
  memory: { title: { ar: "ذاكرة", en: "Memory" }, label: "title" },
  note: { versioned: true, title: { ar: "ملاحظة", en: "Note" }, label: "title" },
  snapshot: {
    frozen: ["symbol", "timeframe", "source", "barTime", "price", "fileId"],
    title: { ar: "لقطة شارت", en: "Chart snapshot" },
    label: "caption",
  },
  analysis: { versioned: true, frozen: ["symbol", "timeframe", "price"], title: { ar: "تحليل", en: "Analysis" }, label: "title" },
  goal: { title: { ar: "هدف", en: "Goal" }, label: "title" },
  task: { title: { ar: "مهمة", en: "Task" }, label: "title" },
  taskLog: { key: (d) => `${String(d.taskId)}:${String(d.date)}`, title: { ar: "إنجاز مهمة", en: "Task log" } },
  alarm: { title: { ar: "تذكير", en: "Reminder" }, label: "title" },
  psychology: { title: { ar: "حالة نفسية", en: "State of mind" } },
  lesson: { title: { ar: "درس شخصي", en: "Personal lesson" }, label: "title" },
  review: {
    versioned: true,
    frozen: ["tradeId", "mode"],
    key: (d) => `trade:${String(d.tradeId)}`,
    title: { ar: "مراجعة صفقة", en: "Trade review" },
    label: "summary",
  },
  scan: { title: { ar: "بحث محفوظ", en: "Saved scan" }, label: "name" },
  backtest: {
    frozen: [
      "symbol",
      "timeframe",
      "source",
      "from",
      "to",
      "bars",
      "dataHash",
      "rules",
      "result",
      "costs",
      "kind",
      "strategyId",
      "strategyVersion",
    ],
    title: { ar: "اختبار تاريخي", en: "Backtest" },
    label: "name",
  },
  replay: { frozen: ["symbol", "timeframe", "start"], title: { ar: "جلسة إعادة", en: "Replay session" } },
  pattern: { title: { ar: "بحث نمط", en: "Pattern search" }, label: "name" },
  timer: { title: { ar: "وقت مسجل", en: "Timed session" }, label: "label" },
  calculation: { title: { ar: "حساب محفوظ", en: "Saved calculation" }, label: "title" },
  dayPlan: { versioned: true, key: (d) => String(d.date), title: { ar: "خطة يوم", en: "Day plan" }, label: "date" },
  riskRules: { versioned: true, key: () => "me", title: { ar: "حدود المخاطرة", en: "Risk limits" } },
  tradingIdentity: { key: () => "me", title: { ar: "الهوية التداولية", en: "Trading identity" } },
  bookmark: { key: (d) => `${String(d.type)}:${String(d.target)}`, title: { ar: "محفوظ", en: "Bookmark" }, label: "title" },
  contentProgress: { key: (d) => String(d.contentId), serverOnly: true, title: { ar: "تقدم درس", en: "Lesson progress" } },
};
export const isRecordKind = (k: string): k is RecordKind => k in recordSchemas;

export interface WorkspaceRecord<T = Record<string, unknown>> {
  id: string;
  kind: RecordKind;
  version: number;
  data: T;
  /** ms */
  createdAt: number;
  updatedAt: number;
}
