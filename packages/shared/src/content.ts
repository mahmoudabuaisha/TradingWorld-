import { z } from "zod";

/**
 * One library for everything that teaches: lessons, guide pages, economics, dictionary, articles, sharia topics and
 * references. A draft is seen by editors only; the public sees the last PUBLISHED version, and the in-platform coach
 * explains from published content only. Sensitive content (sharia) needs a source and a named reviewer to be published.
 */
export const CONTENT_KINDS = ["lesson", "guide", "economy", "term", "article", "sharia", "shariaRef"] as const;
export type ContentKind = (typeof CONTENT_KINDS)[number];
export const CONTENT_STATUSES = ["draft", "review", "published", "suspended"] as const;
export type ContentStatus = (typeof CONTENT_STATUSES)[number];

const bi = (n: number) => z.object({ ar: z.string().trim().max(n).default(""), en: z.string().trim().max(n).default("") });
export const contentSourceSchema = z.object({
  title: z.string().trim().min(1).max(300),
  url: z.string().url().max(500).optional(),
  date: z.string().max(20).optional(),
  author: z.string().max(200).optional(),
});
export const questionSchema = z.object({
  id: z.string().min(1).max(80),
  text: bi(600),
  options: z.array(bi(300)).min(2).max(6),
  answer: z.number().int().min(0).max(5),
  why: bi(1000),
});
export const contentSchema = z.object({
  kind: z.enum(CONTENT_KINDS),
  title: bi(200),
  summary: bi(600).default({}),
  body: bi(40_000).default({}),
  /** lessons: the path and its order */
  track: z.enum(["zero", "beginner", "intermediate", "professional", ""]).default(""),
  order: z.number().int().min(0).max(10_000).default(0),
  level: z.enum(["beginner", "intermediate", "professional"]).default("beginner"),
  topic: z.string().trim().max(60).default(""),
  minutes: z.number().int().min(0).max(600).default(0),
  example: bi(5000).default({}),
  exercise: bi(3000).default({}),
  questions: z.array(questionSchema).max(30).default([]),
  /** dictionary */
  abbr: z.string().trim().max(20).default(""),
  aliases: z.array(z.string().trim().min(1).max(60)).max(20).default([]),
  schools: z
    .array(z.object({ school: z.string().trim().max(60), text: bi(1500) }))
    .max(12)
    .default([]),
  related: z.array(z.string().max(120)).max(30).default([]),
  tags: z.array(z.string().trim().min(1).max(40)).max(20).default([]),
  sources: z.array(contentSourceSchema).max(20).default([]),
  /** sharia: who checked it, and the scope it speaks about */
  reviewer: z.string().trim().max(200).default(""),
  scope: bi(1000).default({}),
  views: z
    .array(z.object({ holder: z.string().trim().max(200), text: bi(3000) }))
    .max(12)
    .default([]),
  files: z.array(z.string().max(80)).max(10).default([]),
});
export type ContentData = z.infer<typeof contentSchema>;

export type PublishProblem = "TITLE" | "BODY" | "SOURCE" | "REVIEWER" | "SCOPE";
export function publishProblems(c: ContentData): PublishProblem[] {
  const p: PublishProblem[] = [];
  if (!c.title.ar && !c.title.en) p.push("TITLE");
  if (!c.body.ar && !c.body.en && !c.summary.ar && !c.summary.en) p.push("BODY");
  if (c.kind === "sharia" || c.kind === "shariaRef") {
    if (!c.sources.length) p.push("SOURCE");
    if (!c.reviewer) p.push("REVIEWER");
    if (!c.scope.ar && !c.scope.en) p.push("SCOPE");
  }
  return p;
}

/** Calendar events and news are entered by the administration or a future provider; a source is always required. */
export const calendarEventSchema = z.object({
  title: bi(200),
  country: z.string().trim().max(60).default(""),
  currency: z.string().trim().length(3).toUpperCase(),
  importance: z.enum(["low", "medium", "high"]),
  /** ms */
  at: z.number().int(),
  previous: z.string().trim().max(40).default(""),
  forecast: z.string().trim().max(40).default(""),
  /** empty until it is really published */
  actual: z.string().trim().max(40).default(""),
  revised: z.string().trim().max(40).default(""),
  source: z.string().trim().min(2).max(200),
  sourceUrl: z.string().url().max(500).optional(),
  concept: z.string().max(120).default(""),
  about: bi(1500).default({}),
});
export const newsSchema = z.object({
  title: bi(300),
  summary: bi(2000).default({}),
  source: z.string().trim().min(2).max(200),
  url: z.string().url().max(500),
  /** ms */
  publishedAt: z.number().int(),
  symbols: z.array(z.string().max(20)).max(10).default([]),
  currencies: z.array(z.string().max(5)).max(10).default([]),
  topic: z.string().trim().max(60).default(""),
  importance: z.enum(["low", "medium", "high"]).default("medium"),
  opinion: z.boolean().default(false),
});
