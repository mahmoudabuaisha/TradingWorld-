import { z } from "zod";

/** Community, rooms and teams share one membership and content model: a space is public (the community) or private. */
export const CHANNELS = [
  { id: "qa", ar: "أسئلة وأجوبة", en: "Questions" },
  { id: "analysis", ar: "تحليلات", en: "Analyses" },
  { id: "learning", ar: "التعلّم", en: "Learning" },
  { id: "lab", ar: "المختبر", en: "Lab" },
  { id: "risk", ar: "المخاطر والنفسية", en: "Risk and mind" },
  { id: "news", ar: "أخبار ونقاشات", en: "News and talk" },
] as const;
export type ChannelId = (typeof CHANNELS)[number]["id"];
export const SPACE_ROLES = ["member", "student", "coach", "moderator", "manager", "owner"] as const;
export type SpaceRole = (typeof SPACE_ROLES)[number];
export const SPACE_ROLE_LABELS: Record<SpaceRole, { ar: string; en: string }> = {
  member: { ar: "عضو", en: "Member" },
  student: { ar: "طالب", en: "Student" },
  coach: { ar: "مدرب", en: "Coach" },
  moderator: { ar: "مشرف", en: "Moderator" },
  manager: { ar: "مدير", en: "Manager" },
  owner: { ar: "مالك", en: "Owner" },
};
const R: Record<SpaceRole, number> = { member: 0, student: 0, coach: 2, moderator: 3, manager: 4, owner: 5 };
export const spaceRank = (r: SpaceRole) => R[r];

const text = (n: number) => z.string().trim().max(n);
export const postSchema = z.object({
  channel: z.enum(["qa", "analysis", "learning", "lab", "risk", "news"]).optional(),
  title: text(200).default(""),
  body: z.string().trim().min(1).max(10_000),
  tags: z.array(z.string().trim().min(1).max(40)).max(10).default([]),
  symbol: z.string().max(20).optional(),
  timeframe: z.string().max(5).optional(),
  /** an example for learning, or a look at the market as it is now */
  context: z.enum(["example", "live"]).optional(),
  files: z.array(z.string().max(80)).max(4).default([]),
  /** a snapshot or analysis the author chose to share; nothing private is attached by itself */
  shared: z.object({ kind: z.enum(["snapshot", "analysis"]), id: z.string().max(80) }).optional(),
});
export const commentSchema = z.object({ body: z.string().trim().min(1).max(3000), replyTo: z.string().max(80).optional() });
export const reportSchema = z.object({
  target: z.enum(["post", "comment", "user", "message"]),
  id: z.string().max(80),
  reason: z.enum(["fraud", "profit_promise", "impersonation", "bad_link", "abuse", "spam", "privacy", "other"]),
  detail: text(1000).default(""),
});
export const spaceSchema = z.object({
  kind: z.enum(["room", "team"]),
  name: z.string().trim().min(2).max(80),
  description: text(1000).default(""),
  rules: text(2000).default(""),
  cover: z.string().max(80).optional(),
});
export const inviteSchema = z.object({
  role: z.enum(["member", "student", "coach", "moderator", "manager"]).default("member"),
  /** hours */
  expiresIn: z
    .number()
    .int()
    .min(1)
    .max(24 * 30)
    .default(72),
  maxUses: z.number().int().min(1).max(500).default(1),
});
export const meetingSchema = z.object({
  title: z.string().trim().min(2).max(160),
  topic: text(1000).default(""),
  /** ms */
  at: z.number().int(),
  minutes: z.number().int().min(5).max(480).default(60),
  /** where it takes place: the platform has no audio/video provider yet, so the host gives a link */
  link: z.string().url().startsWith("https://").max(500).optional(),
  recording: z.boolean().default(false),
  summary: text(5000).default(""),
  status: z.enum(["scheduled", "live", "ended", "cancelled"]).default("scheduled"),
});
export const teamTaskSchema = z.object({
  title: z.string().trim().min(1).max(200),
  detail: text(3000).default(""),
  assignee: z.string().max(80).optional(),
  due: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  status: z.enum(["todo", "doing", "review", "done"]).default("todo"),
  feedback: text(2000).default(""),
  /** the work is seen by its assignee and the coaches only */
  private: z.boolean().default(false),
});
export const REPORT_REASONS: Record<z.infer<typeof reportSchema>["reason"], { ar: string; en: string }> = {
  fraud: { ar: "احتيال", en: "Fraud" },
  profit_promise: { ar: "وعد بربح", en: "Promises profit" },
  impersonation: { ar: "انتحال هوية", en: "Impersonation" },
  bad_link: { ar: "رابط مضلل", en: "Misleading link" },
  abuse: { ar: "إساءة", en: "Abuse" },
  spam: { ar: "إزعاج", en: "Spam" },
  privacy: { ar: "كشف خصوصية", en: "Privacy" },
  other: { ar: "سبب آخر", en: "Other" },
};
