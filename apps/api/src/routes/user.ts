import type { FastifyInstance } from "fastify";
import { z } from "zod";
import {
  alertCreateSchema,
  findInstrument,
  journalTradeSchema,
  planOf,
  recordSchemas,
  tradeExitSchema,
  watchlistUpdateSchema,
  type RecordData,
} from "@tradingworld/shared";
import type { AppContext } from "../context.js";
import type { JournalTrade } from "../repositories/memory.js";
import { computeTrade, filterTrades, performanceOf, toCsv } from "../services/journal.js";
import { reviewTrade } from "../services/review.js";
import { toRecord } from "./records.js";

const filterSchema = z.object({
  mode: z.enum(["real", "demo", "imported"]).default("real"),
  accountId: z.string().max(80).optional(),
  from: z.coerce.number().int().optional(),
  to: z.coerce.number().int().optional(),
  symbol: z.string().max(20).optional(),
  strategy: z.string().max(120).optional(),
  session: z.string().max(20).optional(),
  timeframe: z.string().max(5).optional(),
  status: z.enum(["open", "closed"]).optional(),
});

export default async function userRoutes(app: FastifyInstance, ctx: AppContext) {
  const auth = { preHandler: app.authenticate };
  const { journal, docs } = ctx.repos;
  const idOf = (req: { params: unknown }) => (req.params as { id: string }).id;

  // ── watchlist
  app.get("/watchlist", auth, async (req) => ({ symbols: await ctx.repos.watchlists.get(req.user.id) }));
  app.put("/watchlist", auth, async (req, reply) => {
    const body = watchlistUpdateSchema.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: "VALIDATION" });
    const valid = [...new Set(body.data.symbols.map((s) => s.toUpperCase()).filter((s) => findInstrument(s)))];
    return { symbols: await ctx.repos.watchlists.set(req.user.id, valid) };
  });

  // ── alerts
  app.get("/alerts", auth, async (req) => ({
    alerts: await ctx.repos.alerts.list(req.user.id),
    limit: planOf(req.user.plan).limits.alerts,
  }));
  app.post("/alerts", auth, async (req, reply) => {
    const body = alertCreateSchema.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: "VALIDATION", issues: body.error.issues });
    if (!findInstrument(body.data.symbol)) return reply.code(404).send({ error: "UNKNOWN_INSTRUMENT" });
    if (body.data.kind !== "zone_enter" && body.data.price === undefined) return reply.code(400).send({ error: "PRICE_REQUIRED" });
    if (body.data.kind === "zone_enter" && (body.data.zoneTop === undefined || body.data.zoneBottom === undefined))
      return reply.code(400).send({ error: "ZONE_REQUIRED" });
    const symbol = body.data.symbol.toUpperCase();
    const mine = (await ctx.repos.alerts.list(req.user.id)).filter((a) => a.active);
    // the same condition twice would only ring twice
    const twin = mine.find(
      (a) =>
        a.symbol === symbol &&
        a.kind === body.data.kind &&
        a.price === body.data.price &&
        a.zoneTop === body.data.zoneTop &&
        a.zoneBottom === body.data.zoneBottom,
    );
    if (twin) return { alert: twin, duplicate: true };
    const limit = planOf(req.user.plan).limits.alerts;
    if (mine.length >= limit) return reply.code(403).send({ error: "PLAN_LIMIT", limit });
    const alert = await ctx.repos.alerts.create({ ...body.data, symbol, userId: req.user.id });
    await ctx.repos.audit.append({ actorId: req.user.id, action: "alert.create", target: alert.id });
    return { alert };
  });
  app.patch("/alerts/:id", auth, async (req, reply) => {
    const b = z
      .object({ active: z.boolean().optional(), note: z.string().max(200).optional(), price: z.number().positive().optional() })
      .safeParse(req.body);
    if (!b.success) return reply.code(400).send({ error: "VALIDATION" });
    const a = (await ctx.repos.alerts.list(req.user.id)).find((x) => x.id === idOf(req));
    if (!a) return reply.code(404).send({ error: "NOT_FOUND" });
    const patch = { ...b.data, ...(b.data.active && a.triggeredAt ? { triggeredAt: undefined } : {}) };
    return { alert: await ctx.repos.alerts.update(a.id, patch) };
  });
  app.delete("/alerts/:id", auth, async (req, reply) =>
    (await ctx.repos.alerts.remove(idOf(req), req.user.id)) ? { ok: true } : reply.code(404).send({ error: "NOT_FOUND" }),
  );

  // ── journal: the one source of trades
  app.get("/journal", auth, async (req, reply) => {
    const all = (req.query as { mode?: string }).mode === "all";
    const q = filterSchema.safeParse(all ? { ...(req.query as object), mode: undefined } : req.query);
    if (!q.success) return reply.code(400).send({ error: "VALIDATION" });
    const list = await journal.list(req.user.id);
    const trades = (all ? list : filterTrades(list, q.data)).filter(
      (t) => !q.data.status || (t.status === "closed") === (q.data.status === "closed"),
    );
    // statistics are always of one kind of trade; "all" is a list, not a sum
    const p = performanceOf(all ? list.filter((t) => t.mode === "real") : trades);
    return {
      trades,
      stats: { total: trades.length, closed: p.n, winRate: p.winRate ?? 0, avgR: p.avgR ?? 0, expectancy: p.expectancyR ?? 0 },
    };
  });
  app.get("/journal/export.csv", auth, async (req, reply) => {
    const q = filterSchema.safeParse(req.query);
    if (!q.success) return reply.code(400).send({ error: "VALIDATION" });
    const trades = filterTrades(await journal.list(req.user.id), q.data);
    return reply
      .header("content-type", "text/csv; charset=utf-8")
      .header("content-disposition", `attachment; filename="traderworld-${q.data.mode}.csv"`)
      .send(toCsv(trades));
  });
  app.get("/performance", auth, async (req, reply) => {
    const q = filterSchema.safeParse(req.query);
    if (!q.success) return reply.code(400).send({ error: "VALIDATION" });
    const list = await journal.list(req.user.id);
    const account = q.data.mode === "demo" && q.data.accountId ? await ctx.demo.account(req.user.id, q.data.accountId) : undefined;
    const filtered = filterTrades(list, q.data).filter((t) => t.status === "closed");
    const keys = (f: (t: JournalTrade) => string | undefined) =>
      [...new Set(list.filter((t) => t.mode === q.data.mode).flatMap((t) => f(t) ?? []))].sort();
    return {
      // a filtered period does not start at the account's first balance, so its curve starts at zero
      performance: performanceOf(filtered, account && q.data.from === undefined ? account.data.startBalance : undefined),
      options: { symbols: keys((t) => t.symbol), strategies: keys((t) => t.strategy), timeframes: keys((t) => t.timeframe) },
    };
  });
  app.get("/journal/:id", auth, async (req, reply) => {
    const t = await journal.get(idOf(req), req.user.id);
    return t ? { trade: t } : reply.code(404).send({ error: "NOT_FOUND" });
  });
  /** every link named by a trade must be the author's own record */
  const linksOk = async (meta: JournalTrade["meta"], userId: string) => {
    const pairs: [string, string | undefined][] = [
      ["rec:strategy", meta.strategyId],
      ["rec:setup", meta.setupId],
      ["rec:scenario", meta.scenarioId],
      ["rec:analysis", meta.analysisId],
      ["rec:playbook", meta.playbookId],
      ["rec:snapshot", meta.snapshotBefore],
      ["rec:snapshot", meta.snapshotAfter],
      ["rec:calculation", meta.calculationId],
    ];
    for (const [c, id] of pairs) if (id && (await docs.get(c, id))?.ownerId !== userId) return false;
    return true;
  };
  /** the version of the plan at the moment of the decision, kept even if the plan changes later */
  const stamp = async (meta: JournalTrade["meta"], userId: string): Promise<JournalTrade["meta"]> => {
    const out = { ...meta };
    const v = async (c: string, id?: string) => (id ? (await docs.get(c, id))?.version : undefined);
    out.strategyVersion ??= await v("rec:strategy", out.strategyId);
    out.scenarioVersion ??= await v("rec:scenario", out.scenarioId);
    out.analysisVersion ??= await v("rec:analysis", out.analysisId);
    if (!out.playbookId) {
      const book = (await docs.list({ collection: "rec:playbook", ownerId: userId, limit: 1 }))[0];
      out.playbookId = book?.id;
    }
    out.playbookVersion ??= await v("rec:playbook", out.playbookId);
    return out;
  };
  /** the breakdown by strategy goes by name: a linked trade takes the name of the strategy it is linked to */
  const strategyName = async (t: { strategy?: string; meta?: JournalTrade["meta"] }) => {
    if (t.strategy?.trim() || !t.meta?.strategyId) return t.strategy;
    const s = await docs.get("rec:strategy", t.meta.strategyId);
    return s ? String((s.data as { name?: string }).name ?? "").slice(0, 120) || undefined : undefined;
  };
  app.post("/journal", auth, async (req, reply) => {
    const body = journalTradeSchema.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: "VALIDATION", issues: body.error.issues });
    const d = body.data;
    if (!findInstrument(d.symbol)) return reply.code(404).send({ error: "UNKNOWN_INSTRUMENT" });
    if (!(await linksOk(d.meta, req.user.id))) return reply.code(400).send({ error: "LINK_NOT_FOUND" });
    const base = {
      ...d,
      symbol: d.symbol.toUpperCase(),
      userId: req.user.id,
      strategy: await strategyName(d),
      meta: await stamp(d.meta, req.user.id),
    };
    const trade = await journal.create({ ...base, ...computeTrade(base) });
    return { trade };
  });
  app.patch("/journal/:id", auth, async (req, reply) => {
    const { why, ...raw } = (req.body ?? {}) as Record<string, unknown> & { why?: unknown };
    const body = journalTradeSchema.partial().safeParse(raw);
    if (!body.success) return reply.code(400).send({ error: "VALIDATION" });
    const cur = await journal.get(idOf(req), req.user.id);
    if (!cur) return reply.code(404).send({ error: "NOT_FOUND" });
    // zod fills defaults: only what was really sent is a change
    const sent = Object.fromEntries(Object.entries(body.data).filter(([k]) => k in raw)) as Partial<JournalTrade>;
    if (cur.mode === "demo") {
      // the simulator owns the numbers; the user owns the story
      const story = ["setup", "strategy", "reason", "emotion", "notes", "meta"];
      if (Object.keys(sent).some((k) => !story.includes(k))) return reply.code(409).send({ error: "DEMO_TRADE" });
    }
    if (sent.meta && !(await linksOk(sent.meta, req.user.id))) return reply.code(400).send({ error: "LINK_NOT_FOUND" });
    if (sent.meta?.strategyId && sent.meta.strategyId !== cur.meta.strategyId && !("strategy" in sent))
      sent.strategy = await strategyName({ meta: sent.meta });
    const meta = { ...cur.meta, ...sent.meta, exits: cur.meta.exits, demoOrderId: cur.meta.demoOrderId };
    const changed = Object.keys(sent).filter(
      (k) => k !== "meta" && JSON.stringify(sent[k as keyof JournalTrade]) !== JSON.stringify(cur[k as keyof JournalTrade]),
    );
    if (changed.length || why)
      meta.history = [
        ...(cur.meta.history ?? []),
        {
          at: Date.now(),
          change:
            changed
              .map((k) => `${k}: ${String(cur[k as keyof JournalTrade] ?? "—")} → ${String(sent[k as keyof JournalTrade] ?? "—")}`)
              .join("; ") || "meta",
          reason: typeof why === "string" ? why.slice(0, 500) : undefined,
        },
      ].slice(-200);
    const next = { ...cur, ...sent, meta };
    const patch =
      cur.mode === "demo"
        ? { ...sent, meta }
        : {
            ...sent,
            meta,
            ...computeTrade({ ...next, gross: "gross" in sent ? sent.gross : cur.mode === "real" && cur.currency ? undefined : cur.gross }),
          };
    return { trade: await journal.update(cur.id, req.user.id, patch) };
  });
  /** a part or the whole of an open trade is closed: recorded, never sent anywhere */
  app.post("/journal/:id/exit", auth, async (req, reply) => {
    const b = tradeExitSchema.safeParse(req.body);
    if (!b.success) return reply.code(400).send({ error: "VALIDATION" });
    const t = await journal.get(idOf(req), req.user.id);
    if (!t) return reply.code(404).send({ error: "NOT_FOUND" });
    if (t.mode === "demo") return reply.code(409).send({ error: "DEMO_TRADE" });
    const done = (t.meta.exits ?? []).reduce((s, e) => s + e.size, 0);
    if (t.status !== "open" || done + b.data.size > t.size + 1e-9) return reply.code(422).send({ error: "SIZE" });
    const exits = [
      ...(t.meta.exits ?? []),
      { at: b.data.at ?? Math.floor(Date.now() / 1000), price: b.data.price, size: b.data.size, reason: b.data.reason },
    ];
    const next = {
      ...t,
      fees: (t.fees ?? 0) + (b.data.fees ?? 0) || undefined,
      gross: b.data.gross !== undefined ? (t.gross ?? 0) + b.data.gross : undefined,
      meta: {
        ...t.meta,
        exits,
        history: [...(t.meta.history ?? []), { at: Date.now(), change: `exit ${b.data.size} @ ${b.data.price}`, reason: b.data.reason }],
      },
    };
    return { trade: await journal.update(t.id, req.user.id, { fees: next.fees, meta: next.meta, ...computeTrade(next) }) };
  });
  app.delete("/journal/:id", auth, async (req, reply) =>
    (await journal.remove(idOf(req), req.user.id)) ? { ok: true } : reply.code(404).send({ error: "NOT_FOUND" }),
  );

  /** both ends of every link: from a trade to its plan, and from a record to the trades made on it */
  app.get("/journal/links/:kind/:id", auth, async (req) => {
    const { kind, id } = req.params as { kind: string; id: string };
    const field = {
      strategy: ["strategyId"],
      setup: ["setupId"],
      scenario: ["scenarioId"],
      analysis: ["analysisId"],
      playbook: ["playbookId"],
      snapshot: ["snapshotBefore", "snapshotAfter"],
    }[kind] as (keyof JournalTrade["meta"])[] | undefined;
    return { trades: field ? (await journal.list(req.user.id)).filter((t) => field.some((f) => t.meta[f] === id)) : [] };
  });

  app.post("/journal/:id/review", auth, async (req, reply) => {
    const t = await journal.get(idOf(req), req.user.id);
    if (!t) return reply.code(404).send({ error: "NOT_FOUND" });
    if (t.status !== "closed") return reply.code(422).send({ error: "NOT_CLOSED" });
    const user = await ctx.repos.users.byId(req.user.id);
    const rules = (await docs.byKey("rec:riskRules", `${req.user.id}:me`))?.data as RecordData<"riskRules"> | undefined;
    const account = t.accountId ? await ctx.demo.account(req.user.id, t.accountId) : undefined;
    const found = async (c: string, id?: string) => !!id && (await docs.get(c, id))?.ownerId === req.user.id;
    const review = reviewTrade(t, {
      locale: user?.settings.locale === "en" ? "en" : "ar",
      rules,
      balance: account?.data.startBalance,
      hasBefore: await found("rec:snapshot", t.meta.snapshotBefore),
      hasAfter: await found("rec:snapshot", t.meta.snapshotAfter),
      scenario: await found("rec:scenario", t.meta.scenarioId),
      analysis: await found("rec:analysis", t.meta.analysisId),
    });
    const data = recordSchemas.review.parse({ ...review, tradeId: t.id, mode: t.mode });
    const key = `${req.user.id}:trade:${t.id}`;
    const old = await docs.byKey("rec:review", key);
    const doc = old
      ? (await docs.update(old.id, { data }, { keep: true, actorId: req.user.id }))!.doc!
      : await docs.create({ collection: "rec:review", ownerId: req.user.id, key, data, keep: true });
    return { record: toRecord(doc) };
  });
}
