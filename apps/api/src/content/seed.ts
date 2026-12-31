import { contentSchema, type ContentData } from "@tradingworld/shared";
import type { Repositories } from "../repositories/memory.js";
import { TERMS } from "./terms.js";
import { DRAFTS } from "./lessons.js";

const bi = (v?: readonly [string, string] | [string | undefined, string | undefined]) => ({ ar: v?.[0] ?? "", en: v?.[1] ?? "" });

export function starterContent(): { slug: string; data: ContentData }[] {
  const terms = TERMS.map(([abbr, ar, en, aliases, topic, sar, sen, ear, een, schools], i) => ({
    slug: `term:${abbr}`,
    data: contentSchema.parse({
      kind: "term",
      abbr,
      title: { ar, en },
      aliases,
      topic,
      order: i,
      summary: { ar: sar, en: sen },
      example: bi([ear, een]),
      schools: (schools ?? []).map(([school, a, e]) => ({ school, text: { ar: a, en: e } })),
      level: ["basics", "chart"].includes(topic) ? "beginner" : "intermediate",
    }),
  }));
  const pages = DRAFTS.map((d, i) => ({
    slug: `${d.kind}:${d.slug}`,
    data: contentSchema.parse({
      kind: d.kind,
      title: bi(d.title),
      summary: bi(d.summary),
      body: bi(d.body),
      topic: d.topic,
      minutes: d.minutes,
      order: i,
      track: d.kind === "lesson" ? "zero" : "",
      example: bi(d.example),
      exercise: bi(d.exercise),
      related: d.related ?? [],
      questions: (d.questions ?? []).map(([q, options, answer, why], k) => ({
        id: `q${k + 1}`,
        text: bi(q),
        options: options.map(bi),
        answer,
        why: bi(why),
      })),
    }),
  }));
  return [...terms, ...pages];
}

/**
 * Puts the starter library in once, waiting for approval: nothing is published by the platform itself. The owner reads,
 * edits and publishes it from the administration (all at once if they like). A mark remembers it was done, so what the
 * owner deletes does not come back at the next start.
 */
export async function seedContent(repos: Repositories): Promise<number> {
  if (await repos.docs.byKey("flags", "seeded:content:1")) return 0;
  await repos.docs.create({ collection: "flags", key: "seeded:content:1", data: {} });
  const list = starterContent();
  for (const { slug, data } of list)
    await repos.docs
      .create({ collection: "content", key: `seed:${slug}`, status: "review", data: { draft: data }, keep: true })
      .catch(() => undefined);
  return list.length;
}
