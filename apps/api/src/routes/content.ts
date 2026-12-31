import type { FastifyInstance } from "fastify";
import { z } from "zod";
import {
  calendarEventSchema,
  can,
  CONTENT_KINDS,
  CONTENT_STATUSES,
  contentSchema,
  newsSchema,
  publishProblems,
  type ContentData,
  type ContentKind,
} from "@tradingworld/shared";
import type { AppContext } from "../context.js";
import type { Doc } from "../repositories/memory.js";
import { toRecord } from "./records.js";

/**
 * The library. A document holds the working copy; `published` inside it is the copy readers get, set only by someone who
 * may publish. So editing a published lesson changes nothing for its readers until it is published again.
 */
interface Stored extends Record<string, unknown> {
  draft: ContentData;
  published?: { data: ContentData; at: number; version: number; by: string };
}
export default async function contentRoutes(app: FastifyInstance, ctx: AppContext) {
  const { docs, audit, users } = ctx.repos;
  const edit = { preHandler: app.requirePermission("content.edit") };
  const S = (d: Doc) => d.data as unknown as Stored;
  const strip = (c: ContentData) => ({ ...c, questions: c.questions.map(({ answer: _a, why: _w, ...q }) => q) });
  const reader = (d: Doc) => {
    const p = S(d).published!;
    return { id: d.id, ...strip(p.data), version: p.version, updatedAt: p.at };
  };
  const live = (d: Doc) => !!S(d).published && d.status !== "suspended";

  app.get("/content", async (req, reply) => {
    const q = z
      .object({ kind: z.enum(CONTENT_KINDS).optional(), q: z.string().trim().max(100).optional(), track: z.string().max(20).optional() })
      .safeParse(req.query);
    if (!q.success) return reply.code(400).send({ error: "VALIDATION" });
    const me = await app.identify(req);
    const list = (await docs.list({ collection: "content", limit: 5000 }))
      .filter(live)
      .map(reader)
      .filter((c) => (!q.data.kind || c.kind === q.data.kind) && (!q.data.track || c.track === q.data.track));
    const needle = q.data.q?.toLowerCase();
    const items = needle
      ? list.filter((c) =>
          [c.title.ar, c.title.en, c.abbr, ...c.aliases, c.summary.ar, c.summary.en, ...c.tags].some((s) =>
            s.toLowerCase().includes(needle),
          ),
        )
      : list;
    const progress = me ? await docs.list({ collection: "rec:contentProgress", ownerId: me.id, limit: 5000 }) : [];
    return {
      // lists carry no bodies: a page asks for the one it opens
      items: items
        .sort((a, b) => a.order - b.order || a.title.en.localeCompare(b.title.en))
        .map(({ body: _b, example: _e, exercise: _x, questions, ...c }) => ({ ...c, questions: questions.length })),
      progress: Object.fromEntries(
        progress.map((p) => [
          String(p.data.contentId),
          {
            status: p.data.status,
            position: p.data.position,
            best: Math.max(0, ...((p.data.attempts as { score: number }[]) ?? []).map((a) => a.score)),
            attempts: ((p.data.attempts as unknown[]) ?? []).length,
          },
        ]),
      ),
    };
  });
  app.get("/content/:id", async (req, reply) => {
    const d = await docs.get("content", (req.params as { id: string }).id);
    if (!d || !live(d)) return reply.code(404).send({ error: "NOT_FOUND" });
    const me = await app.identify(req);
    const p = me ? await docs.byKey("rec:contentProgress", `${me.id}:${d.id}`) : undefined;
    return { item: reader(d), progress: p ? toRecord(p) : null };
  });

  // ── the student's side
  const mine = async (userId: string, d: Doc) => {
    const key = `${userId}:${d.id}`;
    return (
      (await docs.byKey("rec:contentProgress", key)) ??
      (await docs.create({
        collection: "rec:contentProgress",
        ownerId: userId,
        key,
        status: "started",
        data: { contentId: d.id, contentVersion: S(d).published!.version, status: "started", position: 0, attempts: [], note: "" },
      }))
    );
  };
  app.put("/content/:id/progress", { preHandler: app.authenticate }, async (req, reply) => {
    const b = z.object({ position: z.number().min(0).max(1).optional(), note: z.string().max(5000).optional() }).safeParse(req.body);
    const d = await docs.get("content", (req.params as { id: string }).id);
    if (!b.success) return reply.code(400).send({ error: "VALIDATION" });
    if (!d || !live(d)) return reply.code(404).send({ error: "NOT_FOUND" });
    const p = await mine(req.user.id, d);
    // a page without a test is complete once read to its end; reading never completes a lesson that has one
    const done = !S(d).published!.data.questions.length && (b.data.position ?? 0) >= 0.98;
    const status = p.data.status === "completed" || done ? "completed" : "started";
    const r = await docs.update(p.id, {
      status,
      data: {
        ...p.data,
        ...(b.data.position !== undefined ? { position: Math.max(Number(p.data.position), b.data.position) } : {}),
        ...(b.data.note !== undefined ? { note: b.data.note } : {}),
        status,
      },
    });
    return { progress: toRecord(r!.doc!) };
  });
  app.post(
    "/content/:id/attempt",
    { preHandler: app.authenticate, config: { rateLimit: { max: 20, timeWindow: "1 minute" } } },
    async (req, reply) => {
      const b = z.object({ answers: z.record(z.number().int()) }).safeParse(req.body);
      const d = await docs.get("content", (req.params as { id: string }).id);
      if (!b.success) return reply.code(400).send({ error: "VALIDATION" });
      if (!d || !live(d)) return reply.code(404).send({ error: "NOT_FOUND" });
      const pub = S(d).published!;
      const qs = pub.data.questions;
      if (!qs.length || qs.some((q) => b.data.answers[q.id] === undefined)) return reply.code(422).send({ error: "ANSWER_ALL" });
      const wrong = qs.filter((q) => b.data.answers[q.id] !== q.answer).map((q) => q.id);
      const score = Math.round(((qs.length - wrong.length) / qs.length) * 100);
      const p = await mine(req.user.id, d);
      const passed = score >= 70;
      const status = passed || p.data.status === "completed" ? "completed" : "started";
      const attempts = [...((p.data.attempts as object[]) ?? []), { at: Date.now(), score, wrong }].slice(-50);
      await docs.update(p.id, { status, data: { ...p.data, status, attempts, contentVersion: pub.version } });
      // the answers and their reasons come after the attempt, never before
      return { score, passed, wrong, review: qs.map((q) => ({ id: q.id, answer: q.answer, why: q.why })) };
    },
  );
  /** The in-platform coach: explains from published content only, and from the student's own results. */
  app.get("/coach", { preHandler: app.authenticate }, async (req) => {
    const all = (await docs.list({ collection: "content", limit: 5000 })).filter(live);
    const lessons = all
      .filter((d) => S(d).published!.data.kind === "lesson")
      .sort((a, b) => S(a).published!.data.order - S(b).published!.data.order);
    const progress = new Map(
      (await docs.list({ collection: "rec:contentProgress", ownerId: req.user.id, limit: 5000 })).map((p) => [String(p.data.contentId), p]),
    );
    const identity = (await docs.byKey("rec:tradingIdentity", `${req.user.id}:me`))?.data as { level?: string } | undefined;
    const weak: { id: string; title: ContentData["title"]; topic: string; score: number; question: ContentData["title"] | null }[] = [];
    for (const l of lessons) {
      const last = ((progress.get(l.id)?.data.attempts as { score: number; wrong: string[] }[]) ?? []).at(-1);
      if (last && last.score < 70) {
        const c = S(l).published!.data;
        weak.push({
          id: l.id,
          title: c.title,
          topic: c.topic,
          score: last.score,
          question: c.questions.find((q) => q.id === last.wrong[0])?.text ?? null,
        });
      }
    }
    const tracks = { beginner: ["zero", "beginner"], intermediate: ["intermediate"], professional: ["professional"] }[
      identity?.level ?? "beginner"
    ] ?? ["zero"];
    const open = lessons.filter((l) => progress.get(l.id)?.data.status !== "completed");
    const next = open.find((l) => tracks.includes(S(l).published!.data.track)) ?? open[0];
    const brief = (d?: Doc) =>
      d && {
        id: d.id,
        title: S(d).published!.data.title,
        summary: S(d).published!.data.summary,
        exercise: S(d).published!.data.exercise,
        minutes: S(d).published!.data.minutes,
        track: S(d).published!.data.track,
      };
    return {
      level: identity?.level ?? null,
      total: lessons.length,
      completed: lessons.length - open.length,
      next: brief(next) ?? null,
      weak: weak.slice(0, 5),
    };
  });
  app.post(
    "/coach/ask",
    { preHandler: app.authenticate, config: { rateLimit: { max: 20, timeWindow: "1 minute" } } },
    async (req, reply) => {
      const b = z.object({ question: z.string().trim().min(2).max(500), locale: z.enum(["ar", "en"]).default("ar") }).safeParse(req.body);
      if (!b.success) return reply.code(400).send({ error: "VALIDATION" });
      const norm = (s: string) =>
        s
          .toLowerCase()
          .replace(/[\u064b-\u0652]/g, "")
          .replace(/[أإآ]/g, "ا")
          .replace(/ة/g, "ه")
          .replace(/ى/g, "ي");
      const words = norm(b.data.question)
        .split(/[^\p{L}\p{N}]+/u)
        .filter((w) => w.length > 2)
        .map((w) => w.replace(/^ال/, ""));
      const scored = (await docs.list({ collection: "content", limit: 5000 }))
        .filter(live)
        .map((d) => {
          const c = S(d).published!.data;
          const head = norm([c.title.ar, c.title.en, c.abbr, ...c.aliases].join(" "));
          const rest = norm([c.summary.ar, c.summary.en, c.body.ar, c.body.en].join(" "));
          // "what is X" is a question for the dictionary before a lesson that mentions X
          const defines = c.kind === "term" && words.some((w) => head.includes(w)) ? 3 : 0;
          return { d, c, n: defines + words.reduce((s, w) => s + (head.includes(w) ? 4 : 0) + (rest.includes(w) ? 1 : 0), 0) };
        })
        .filter((x) => x.n >= 4)
        .sort((a, z) => z.n - a.n)
        .slice(0, 3);
      if (!scored.length) return { answer: null, sources: [] };
      const top = scored[0]!.c;
      const L = (v: { ar: string; en: string }) => v[b.data.locale] || v.ar || v.en;
      const answer = [L(top.summary) || L(top.body).slice(0, 700), L(top.example)].filter(Boolean).join("\n\n");
      return { answer, sources: scored.map(({ d, c }) => ({ id: d.id, kind: c.kind, title: c.title })) };
    },
  );

  // ── the editor's side
  const outEdit = async (d: Doc) => ({
    id: d.id,
    version: d.version,
    status: d.status,
    draft: S(d).draft,
    publishedAt: S(d).published?.at,
    publishedVersion: S(d).published?.version,
    changed: !S(d).published || JSON.stringify(S(d).published!.data) !== JSON.stringify(S(d).draft),
    problems: publishProblems(S(d).draft),
    author: d.ownerId ? (await users.byId(d.ownerId))?.displayName : undefined,
    updatedAt: d.updatedAt,
  });
  app.get("/admin/content", edit, async (req) => {
    const kind = (req.query as { kind?: ContentKind }).kind;
    const list = (await docs.list({ collection: "content", limit: 5000 })).filter((d) => !kind || S(d).draft.kind === kind);
    return { items: await Promise.all(list.map(outEdit)) };
  });
  app.post("/admin/content", edit, async (req, reply) => {
    const b = contentSchema.safeParse(req.body);
    if (!b.success) return reply.code(400).send({ error: "VALIDATION", issues: b.error.issues });
    const d = await docs.create({ collection: "content", ownerId: req.user.id, status: "draft", data: { draft: b.data }, keep: true });
    return reply.code(201).send({ item: await outEdit(d) });
  });
  app.put("/admin/content/:id", edit, async (req, reply) => {
    const { version, data } = (req.body ?? {}) as { version?: number; data?: unknown };
    const b = contentSchema.safeParse(data);
    if (!b.success || !Number.isInteger(version)) return reply.code(400).send({ error: "VALIDATION", issues: b.error?.issues });
    const d = await docs.get("content", (req.params as { id: string }).id);
    if (!d) return reply.code(404).send({ error: "NOT_FOUND" });
    const r = await docs.update(d.id, { data: { ...d.data, draft: b.data } }, { expect: version, keep: true, actorId: req.user.id });
    if (r?.conflict) return reply.code(409).send({ error: "CONFLICT", current: await outEdit(r.conflict) });
    return { item: await outEdit(r!.doc!) };
  });
  app.post("/admin/content/:id/status", edit, async (req, reply) => {
    const to = (req.body as { status?: string } | undefined)?.status as (typeof CONTENT_STATUSES)[number];
    if (!CONTENT_STATUSES.includes(to)) return reply.code(400).send({ error: "VALIDATION" });
    const d = await docs.get("content", (req.params as { id: string }).id);
    if (!d) return reply.code(404).send({ error: "NOT_FOUND" });
    // a coach sends to review; publishing, suspending and taking back are the publisher's
    if (to !== "review" && !(to === "draft" && d.status === "review") && !can(req.user.role, "content.publish"))
      return reply.code(403).send({ error: "FORBIDDEN" });
    const s = S(d);
    if (to === "published") {
      const problems = publishProblems(s.draft);
      if (problems.length) return reply.code(422).send({ error: "NOT_READY", problems });
    }
    const data =
      to === "published"
        ? { ...s, published: { data: s.draft, at: Date.now(), version: (s.published?.version ?? 0) + 1, by: req.user.id } }
        : s;
    const r = await docs.update(d.id, { status: to, data }, { expect: d.version, keep: true, actorId: req.user.id });
    if (!r?.doc) return reply.code(409).send({ error: "CONFLICT" });
    await audit.append({
      actorId: req.user.id,
      action: `content.${to}`,
      target: d.id,
      meta: { title: s.draft.title.en || s.draft.title.ar },
    });
    return { item: await outEdit(r.doc) };
  });
  /** the owner approves a whole selection at once; items that are not ready are named, not skipped in silence */
  app.post("/admin/content-publish", { preHandler: app.requirePermission("content.publish") }, async (req, reply) => {
    const b = z.object({ ids: z.array(z.string().max(80)).min(1).max(500) }).safeParse(req.body);
    if (!b.success) return reply.code(400).send({ error: "VALIDATION" });
    const refused: { id: string; title: string; problems: string[] }[] = [];
    let published = 0;
    for (const one of b.data.ids) {
      const d = await docs.get("content", one);
      if (!d) continue;
      const s = S(d);
      const problems = publishProblems(s.draft);
      if (problems.length) {
        refused.push({ id: d.id, title: s.draft.title.ar || s.draft.title.en, problems });
        continue;
      }
      const r = await docs.update(
        d.id,
        {
          status: "published",
          data: { ...s, published: { data: s.draft, at: Date.now(), version: (s.published?.version ?? 0) + 1, by: req.user.id } },
        },
        { expect: d.version, keep: true, actorId: req.user.id },
      );
      if (r?.doc) published++;
    }
    await audit.append({ actorId: req.user.id, action: "content.publish.many", meta: { published, refused: refused.length } });
    return { published, refused };
  });
  app.get("/admin/content/:id/versions", edit, async (req) => ({
    versions: (await docs.versions((req.params as { id: string }).id)).map((v) => ({
      version: v.version,
      at: v.at,
      draft: (v.data as unknown as Stored).draft,
    })),
  }));
  app.delete("/admin/content/:id", { preHandler: app.requirePermission("content.publish") }, async (req, reply) => {
    const d = await docs.get("content", (req.params as { id: string }).id);
    if (!d) return reply.code(404).send({ error: "NOT_FOUND" });
    await docs.remove(d.id);
    await audit.append({ actorId: req.user.id, action: "content.delete", target: d.id });
    return { ok: true };
  });

  // ── economic calendar and news: entered with a source, never invented
  const manage = { preHandler: app.requirePermission("calendar.manage") };
  app.get("/calendar", async (req, reply) => {
    const q = z
      .object({
        from: z.coerce.number().int(),
        to: z.coerce.number().int(),
        currency: z.string().max(60).optional(),
        importance: z.string().max(30).optional(),
      })
      .safeParse(req.query);
    if (!q.success || q.data.to - q.data.from > 100 * 864e5) return reply.code(400).send({ error: "VALIDATION" });
    const [cur, imp] = [q.data.currency?.split(","), q.data.importance?.split(",")];
    const now = Date.now();
    const events = (await docs.list({ collection: "event", limit: 10_000 }))
      .map((d) => ({ id: d.id, updatedAt: d.updatedAt, ...(d.data as z.infer<typeof calendarEventSchema>) }))
      .filter((e) => e.at >= q.data.from && e.at < q.data.to && (!cur || cur.includes(e.currency)) && (!imp || imp.includes(e.importance)))
      .sort((a, b) => a.at - b.at)
      // a figure entered ahead of time is not a published figure
      .map((e) => (e.at > now ? { ...e, actual: "", revised: "" } : e));
    return { events, source: events.length ? "manual" : null, provider: null };
  });
  app.get("/calendar/reminders", { preHandler: app.authenticate }, async (req) => ({
    reminders: Object.fromEntries(
      (await docs.list({ collection: "eventReminder", ownerId: req.user.id })).map((d) => [d.scopeId, d.data.minutes]),
    ),
  }));
  app.put("/calendar/:id/reminder", { preHandler: app.authenticate }, async (req, reply) => {
    const b = z.object({ minutes: z.number().int().min(0).max(10_080).nullable() }).safeParse(req.body);
    const e = await docs.get("event", (req.params as { id: string }).id);
    if (!b.success) return reply.code(400).send({ error: "VALIDATION" });
    if (!e) return reply.code(404).send({ error: "NOT_FOUND" });
    const cur = await docs.byKey("eventReminder", `${req.user.id}:${e.id}`);
    if (cur) await docs.remove(cur.id);
    if (b.data.minutes !== null)
      await docs.create({
        collection: "eventReminder",
        ownerId: req.user.id,
        scopeId: e.id,
        key: `${req.user.id}:${e.id}`,
        data: { minutes: b.data.minutes },
      });
    return { minutes: b.data.minutes };
  });
  app.get("/reminders/log", { preHandler: app.authenticate }, async (req) => {
    const sent = new Map((await ctx.repos.notifications.list(req.user.id, 200)).map((n) => [n.id, n]));
    return {
      log: (await docs.list({ collection: "reminderLog", ownerId: req.user.id, order: "created", limit: 100 })).map((d) => {
        const n = sent.get(String(d.data.notification));
        return { id: d.id, scope: d.scopeId, at: d.data.at, sentAt: d.data.sentAt, title: n?.body, deliveries: n?.deliveries ?? [] };
      }),
    };
  });
  app.get("/news", async (req, reply) => {
    const q = z
      .object({
        q: z.string().trim().max(100).optional(),
        symbol: z.string().max(20).optional(),
        currency: z.string().max(5).optional(),
        importance: z.string().max(10).optional(),
      })
      .safeParse(req.query);
    if (!q.success) return reply.code(400).send({ error: "VALIDATION" });
    const items = (await docs.list({ collection: "news", limit: 500, text: q.data.q || undefined }))
      .map((d) => ({ id: d.id, updatedAt: d.updatedAt, ...(d.data as z.infer<typeof newsSchema>) }))
      .filter(
        (n) =>
          (!q.data.symbol || n.symbols.includes(q.data.symbol)) &&
          (!q.data.currency || n.currencies.includes(q.data.currency)) &&
          (!q.data.importance || n.importance === q.data.importance),
      )
      .sort((a, b) => b.publishedAt - a.publishedAt);
    return { items, provider: null };
  });
  for (const [path, collection, schema] of [
    ["event", "event", calendarEventSchema],
    ["news", "news", newsSchema],
  ] as const) {
    app.post(`/admin/${path}`, manage, async (req, reply) => {
      const b = schema.safeParse(req.body);
      if (!b.success) return reply.code(400).send({ error: "VALIDATION", issues: b.error.issues });
      const d = await docs.create({ collection, ownerId: undefined, data: b.data, keep: true });
      await audit.append({ actorId: req.user.id, action: `${collection}.create`, target: d.id });
      return reply.code(201).send({ id: d.id });
    });
    app.put(`/admin/${path}/:id`, manage, async (req, reply) => {
      const b = schema.safeParse(req.body);
      if (!b.success) return reply.code(400).send({ error: "VALIDATION", issues: b.error.issues });
      const d = await docs.get(collection, (req.params as { id: string }).id);
      if (!d) return reply.code(404).send({ error: "NOT_FOUND" });
      await docs.update(d.id, { data: b.data }, { keep: true, actorId: req.user.id });
      await audit.append({ actorId: req.user.id, action: `${collection}.update`, target: d.id });
      return { ok: true };
    });
    app.delete(`/admin/${path}/:id`, manage, async (req, reply) => {
      const d = await docs.get(collection, (req.params as { id: string }).id);
      if (!d) return reply.code(404).send({ error: "NOT_FOUND" });
      await docs.remove(d.id);
      return { ok: true };
    });
  }
}
