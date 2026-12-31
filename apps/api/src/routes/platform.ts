import type { FastifyInstance } from "fastify";
import { z } from "zod";
import {
  ACCOUNT_STATUSES,
  can,
  canAssignRole,
  DEFAULT_INSTRUMENTS,
  isStaff,
  PLAN_IDS,
  PLATFORM_MODULES,
  RECORD_META,
  ROLES,
  type RecordKind,
  type Role,
} from "@tradingworld/shared";
import type { AppContext } from "../context.js";
import { publicUser } from "./auth.js";
import { recordCollections } from "./records.js";
import { flags } from "../services/flags.js";
import { profileDoc } from "../services/profile.js";
import type { ContentData } from "@tradingworld/shared";

/** 50 global search, 58 administration of accounts. */
export default async function platformRoutes(app: FastifyInstance, ctx: AppContext) {
  const { docs, users, audit } = ctx.repos;

  /**
   * One search box. Each source is asked only for what this person may see, so a hidden item cannot show even its name:
   * own records by owner, content by its published copy, posts by visibility, rooms by membership. The vault is not a
   * source here at all; the owner searches it inside the vault.
   */
  app.get("/search", { config: { rateLimit: { max: 60, timeWindow: "1 minute" } } }, async (req, reply) => {
    const q = z.object({ q: z.string().trim().min(1).max(100) }).safeParse(req.query);
    if (!q.success) return reply.code(400).send({ error: "VALIDATION" });
    const me = await app.identify(req);
    const n = q.data.q.toLowerCase();
    const has = (...s: (string | undefined)[]) => s.some((x) => x?.toLowerCase().includes(n));
    const groups: { type: string; items: { id: string; title: string; sub?: string; url: string }[] }[] = [];
    const add = (type: string, items: { id: string; title: string; sub?: string; url: string }[]) =>
      items.length && groups.push({ type, items: items.slice(0, 8) });
    add(
      "symbol",
      DEFAULT_INSTRUMENTS.filter((i) => has(i.symbol, i.name, i.nameAr, i.base)).map((i) => ({
        id: i.symbol,
        title: i.symbol,
        sub: i.nameAr,
        url: `/chart?symbol=${i.symbol}`,
      })),
    );
    add(
      "section",
      PLATFORM_MODULES.filter((m) => has(m.nameAr, m.nameEn) && (m.minRole === "user" || (me && isStaff(me.role)))).map((m) => ({
        id: m.id,
        title: m.nameAr,
        sub: m.nameEn,
        url: m.route,
      })),
    );
    const content = (await docs.list({ collection: "content", limit: 5000 }))
      .filter((d) => d.data.published && d.status !== "suspended")
      .map((d) => ({ id: d.id, c: (d.data.published as { data: ContentData }).data }));
    const hit = content.filter(({ c }) => has(c.title.ar, c.title.en, c.abbr, ...c.aliases));
    const url = (k: ContentData["kind"], id: string) =>
      `/academy/${{ lesson: "from-zero", guide: "guide", economy: "fundamentals", term: "dictionary", article: "articles", sharia: "islamic", shariaRef: "shariah" }[k]}?id=${id}`;
    const toItem = ({ id, c }: (typeof content)[number]) => ({
      id,
      title: c.title.ar || c.title.en,
      sub: c.abbr || c.title.en,
      url: url(c.kind, id),
    });
    add("term", hit.filter((x) => x.c.kind === "term").map(toItem));
    add("lesson", hit.filter((x) => x.c.kind !== "term").map(toItem));
    if (me) {
      const own = await docs.list({
        collection: recordCollections.filter((c) => !["rec:taskLog", "rec:bookmark", "rec:contentProgress"].includes(c)),
        ownerId: me.id,
        text: q.data.q,
        limit: 200,
      });
      const ROUTE: Partial<Record<RecordKind, string>> = {
        strategy: "/strategies",
        setup: "/setups",
        scenario: "/scenarios",
        playbook: "/playbook",
        memory: "/memory",
        note: "/notes",
        snapshot: "/snapshots",
        analysis: "/snapshots?tab=analysis",
        goal: "/goals",
        task: "/routine",
        alarm: "/tools/alarms",
        lesson: "/journal/lessons",
        review: "/journal/review",
        scan: "/scanner",
        backtest: "/lab/strategy",
        replay: "/lab/replay",
        pattern: "/lab/patterns",
        dayPlan: "/",
        psychology: "/journal/psychology",
        timer: "/tools/timer",
        calculation: "/tools/risk",
      };
      const by = new Map<RecordKind, typeof own>();
      for (const d of own) {
        const k = d.collection.slice(4) as RecordKind;
        by.set(k, [...(by.get(k) ?? []), d]);
      }
      for (const [k, list] of by)
        if (ROUTE[k])
          add(
            k,
            list.map((d) => ({
              id: d.id,
              title: String(d.data[RECORD_META[k].label ?? "title"] ?? "") || RECORD_META[k].title.ar,
              sub: RECORD_META[k].title.ar,
              url: `${ROUTE[k]}${ROUTE[k]!.includes("?") ? "&" : "?"}id=${d.id}`,
            })),
          );
      add(
        "trade",
        (await ctx.repos.journal.list(me.id))
          .filter((t) => has(t.symbol, t.setup, t.strategy, t.notes, t.reason))
          .map((t) => ({
            id: t.id,
            title: `${t.symbol} · ${t.direction === "long" ? "شراء" : "بيع"}`,
            sub: new Date(t.openedAt * 1000).toISOString().slice(0, 10),
            url: `/journal?id=${t.id}`,
          })),
      );
      const rooms = await Promise.all(
        (await docs.list({ collection: "member", ownerId: me.id })).map((m) => docs.get("space", m.scopeId!)),
      );
      add(
        "space",
        rooms.flatMap((s) =>
          s && has(String(s.data.name))
            ? [{ id: s.id, title: String(s.data.name), url: `/community/${s.data.kind === "team" ? "teams" : "rooms"}?id=${s.id}` }]
            : [],
        ),
      );
    }
    const posts = (await docs.list({ collection: "post", status: "visible", text: q.data.q, limit: 50 })).filter(
      (d) => !d.scopeId && has(String(d.data.title), String(d.data.body)),
    );
    add(
      "post",
      posts.map((d) => ({ id: d.id, title: String(d.data.title) || String(d.data.body).slice(0, 60), url: `/community?post=${d.id}` })),
    );
    // people are found by their public name only
    if (me)
      add(
        "member",
        (await users.list())
          .filter((u) => u.username && u.status === "active" && has(u.username, u.displayName))
          .map((u) => ({ id: u.username!, title: u.displayName, sub: `@${u.username}`, url: `/u/${u.username}` })),
      );
    return { groups };
  });

  // ── accounts
  const read = { preHandler: app.requirePermission("users.read") };
  const manage = { preHandler: app.requirePermission("users.manage") };
  const id = (r: { params: unknown }) => (r.params as { id: string }).id;
  const reason = z.string().trim().min(3).max(500);
  app.get("/admin/users", read, async (req) => {
    const q = req.query as { q?: string; status?: string; role?: string };
    const n = q.q?.trim().toLowerCase();
    const list = (await users.list()).filter(
      (u) =>
        (!n ||
          [u.email, u.displayName, u.username ?? "", `tw-${String(u.memberNo).padStart(5, "0")}`].some((s) =>
            s.toLowerCase().includes(n),
          )) &&
        (!q.status || u.status === q.status) &&
        (!q.role || u.role === q.role),
    );
    return {
      users: list.slice(0, 500).map(({ ...u }) => {
        const { settings: _s, ...p } = publicUser(u);
        return p;
      }),
      total: list.length,
    };
  });
  /** what support needs to see: account, plan, learning, actions taken. Not trades, balances, notes or state of mind. */
  app.get("/admin/users/:id", read, async (req, reply) => {
    const u = await users.byId(id(req));
    if (!u) return reply.code(404).send({ error: "NOT_FOUND" });
    const { settings: _s, ...pub } = publicUser(u);
    const level = ((await docs.byKey("rec:tradingIdentity", `${u.id}:me`))?.data as { level?: string } | undefined)?.level ?? null;
    return {
      user: pub,
      verified: !!(await profileDoc(ctx.repos, u.id)).data.verified,
      level,
      lessonsCompleted: await docs.count({ collection: "rec:contentProgress", ownerId: u.id, status: "completed" }),
      sessions: (await ctx.repos.sessions.list(u.id)).length,
      filesBytes: await ctx.repos.files.usage(u.id),
      support: (await docs.list({ collection: "supportNote", scopeId: u.id, order: "created" })).map((d) => ({
        id: d.id,
        ...d.data,
        at: d.createdAt,
      })),
      actions: (await audit.recent(5000)).filter((e) => e.target === u.id && e.action.startsWith("admin.")).slice(0, 50),
    };
  });
  app.post("/admin/users/:id/action", manage, async (req, reply) => {
    const b = z
      .discriminatedUnion("action", [
        z.object({ action: z.literal("status"), status: z.enum(ACCOUNT_STATUSES), reason }),
        z.object({ action: z.literal("role"), role: z.enum(ROLES), reason }),
        z.object({ action: z.literal("plan"), plan: z.enum(PLAN_IDS), until: z.number().int().optional(), reason }),
        z.object({ action: z.literal("verify"), verified: z.boolean(), reason }),
        z.object({ action: z.literal("signout"), reason }),
        z.object({ action: z.literal("note"), text: z.string().trim().min(1).max(2000), reason: reason.optional() }),
      ])
      .safeParse(req.body);
    if (!b.success) return reply.code(400).send({ error: "VALIDATION", issues: b.error.issues });
    const t = await users.byId(id(req));
    if (!t) return reply.code(404).send({ error: "NOT_FOUND" });
    const a = b.data;
    // nobody acts on themselves, and only the owner acts on administrators
    if (a.action !== "note" && t.id === req.user.id) return reply.code(409).send({ error: "SELF" });
    if (a.action !== "note" && (t.role === "owner" || (t.role === "admin" && req.user.role !== "owner")))
      return reply.code(403).send({ error: "FORBIDDEN" });
    let from: unknown;
    if (a.action === "status") {
      from = t.status;
      await users.update(t.id, { status: a.status });
      if (a.status === "suspended") await ctx.repos.sessions.removeAll(t.id);
    } else if (a.action === "role") {
      if (!canAssignRole(req.user.role, t.role, a.role as Role)) return reply.code(403).send({ error: "FORBIDDEN" });
      from = t.role;
      await users.update(t.id, { role: a.role });
    } else if (a.action === "plan") {
      if (!can(req.user.role, "plans.manage")) return reply.code(403).send({ error: "FORBIDDEN" });
      from = t.plan;
      await users.update(t.id, { plan: a.plan });
      await docs.create({
        collection: "planEvent",
        ownerId: t.id,
        data: { from: t.plan, to: a.plan, until: a.until, by: "administration" },
      });
    } else if (a.action === "verify") {
      const p = await profileDoc(ctx.repos, t.id);
      await docs.update(p.id, { data: { ...p.data, verified: a.verified } });
    } else if (a.action === "signout") {
      await ctx.repos.sessions.removeAll(t.id);
      await users.update(t.id, { security: { ...t.security, tokensFrom: Date.now() } });
    } else
      await docs.create({ collection: "supportNote", ownerId: req.user.id, scopeId: t.id, data: { text: a.text, by: req.user.email } });
    app.forgetUser(t.id);
    await audit.append({
      actorId: req.user.id,
      action: `admin.user.${a.action}`,
      target: t.id,
      meta: { from, to: "status" in a ? a.status : "role" in a ? a.role : "plan" in a ? a.plan : undefined, reason: a.reason },
    });
    const { settings: _s, ...pub } = publicUser((await users.byId(t.id))!);
    return { user: pub };
  });
  app.get("/account/plan-history", { preHandler: app.authenticate }, async (req) => ({
    events: (await docs.list({ collection: "planEvent", ownerId: req.user.id, order: "created" })).map((d) => ({
      at: d.createdAt,
      ...d.data,
    })),
    invoices: [],
  }));

  // ── flags
  app.get("/flags", async () => ({ flags: await flags(ctx.repos) }));
  app.put("/admin/flags/:key", { preHandler: app.requirePermission("flags.manage") }, async (req, reply) => {
    const key = (req.params as { key: string }).key;
    const b = z.object({ enabled: z.boolean(), reason }).safeParse(req.body);
    if (!b.success || !/^section\.[a-z-]{2,40}$/.test(key)) return reply.code(400).send({ error: "VALIDATION" });
    await flags.set(ctx.repos, key, b.data.enabled);
    await audit.append({
      actorId: req.user.id,
      action: b.data.enabled ? "flag.on" : "flag.off",
      target: key,
      meta: { reason: b.data.reason },
    });
    return { flags: await flags(ctx.repos) };
  });
  /** usage in totals: how many, never who */
  app.get("/admin/usage", { preHandler: app.requirePermission("ops.read") }, async () => {
    const list = await users.list();
    const count = (c: string | string[]) => docs.count({ collection: c });
    const tally = <T extends string>(xs: T[]) => xs.reduce<Record<string, number>>((m, x) => ({ ...m, [x]: (m[x] ?? 0) + 1 }), {});
    return {
      users: list.length,
      last7: list.filter((u) => u.createdAt > Date.now() - 7 * 864e5).length,
      byRole: tally(list.map((u) => u.role)),
      byPlan: tally(list.map((u) => u.plan)),
      byStatus: tally(list.map((u) => u.status)),
      demoAccounts: await count("demoAccount"),
      demoOrders: await count("demoOrder"),
      records: Object.fromEntries(await Promise.all(recordCollections.map(async (c) => [c.slice(4), await count(c)]))),
      posts: await count("post"),
      spaces: await count("space"),
      openReports: await docs.count({ collection: "report", status: "open" }),
    };
  });
}
