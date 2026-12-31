import type { FastifyInstance } from "fastify";
import { z } from "zod";
import {
  ENGINE_VERSION,
  SCORING_VERSION,
  analyze,
  backtestRules,
  evaluateRules,
  computeFeatures,
  generateSyntheticCandles,
} from "@tradingworld/analysis-engine";
import { strategyRulesSchema } from "@tradingworld/shared";
import type { AppContext } from "../context.js";
import { flags } from "../services/flags.js";

const vaultSchema = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(1000).default(""),
  type: z.enum(["text", "rule", "strategy", "image", "file", "note"]).default("text"),
  category: z.string().trim().max(60).default(""),
  body: z.string().max(100_000).default(""),
  source: z.string().trim().max(300).default(""),
  concepts: z.array(z.string().trim().min(1).max(60)).max(30).default([]),
  markets: z.array(z.string().max(20)).max(20).default([]),
  timeframes: z.array(z.string().max(5)).max(12).default([]),
  files: z.array(z.string().max(80)).max(20).default([]),
  /** people the owner lets read this one item */
  readers: z.array(z.string().max(80)).max(50).default([]),
  /** the assistant may use this item for the owner's own questions */
  useForAi: z.boolean().default(false),
});

/** The engines of the platform and their contract. Never their weights, code or thresholds. */
export const ENGINES = [
  { id: "structure", ar: "هيكل السوق", en: "Market structure", input: "candles", output: "BOS / CHoCH events, bias" },
  { id: "liquidity", ar: "السيولة", en: "Liquidity", input: "candles, swings", output: "pools, sweeps" },
  { id: "zones", ar: "المناطق", en: "Zones", input: "candles, higher timeframes", output: "zones with evidence and invalidation" },
  {
    id: "confluence",
    ar: "التوافق",
    en: "Confluence",
    input: "candles, rule set",
    output: "met / unmet / conflict / no data per condition",
  },
  { id: "scanner", ar: "الفاحص", en: "Scanner", input: "instruments, rule set", output: "matches with their reason" },
  { id: "backtest", ar: "الاختبار التاريخي", en: "Backtest", input: "candles, rule set, costs", output: "trades and statistics" },
  { id: "assistant", ar: "مساعد التحليل", en: "Assistant", input: "analysis result", output: "explanations, drawing steps" },
] as const;

/**
 * 03 — the owner's vault: its own collection and its own permission, held by the owner alone. It appears in no list,
 * search, export or assistant answer of anyone else, and an administrator or developer gets the same 403/404 as a member.
 * 07 — the engines: state, version, a run on synthetic data, stop and start.
 */
export default async function vaultRoutes(app: FastifyInstance, ctx: AppContext) {
  const { docs, audit, users } = ctx.repos;
  const owner = { preHandler: app.requirePermission("vault.manage") };
  const id = (r: { params: unknown }) => (r.params as { id: string }).id;
  const out = (d: {
    id: string;
    version: number;
    status?: string;
    data: Record<string, unknown>;
    createdAt: number;
    updatedAt: number;
  }) => ({ id: d.id, version: d.version, status: d.status, ...d.data, createdAt: d.createdAt, updatedAt: d.updatedAt });

  app.get("/vault", owner, async (req) => ({
    items: (await docs.list({ collection: "vault", limit: 5000, text: (req.query as { q?: string }).q?.trim() || undefined })).map(out),
  }));
  app.post("/vault", owner, async (req, reply) => {
    const b = vaultSchema.safeParse(req.body);
    if (!b.success) return reply.code(400).send({ error: "VALIDATION", issues: b.error.issues });
    const d = await docs.create({ collection: "vault", ownerId: req.user.id, status: "draft", data: b.data, keep: true });
    await audit.append({ actorId: req.user.id, action: "vault.create", target: d.id });
    return reply.code(201).send({ item: out(d) });
  });
  app.put("/vault/:id", owner, async (req, reply) => {
    const { version, data } = (req.body ?? {}) as { version?: number; data?: unknown };
    const b = vaultSchema.safeParse(data);
    if (!b.success || !Number.isInteger(version)) return reply.code(400).send({ error: "VALIDATION" });
    const d = await docs.get("vault", id(req));
    if (!d) return reply.code(404).send({ error: "NOT_FOUND" });
    const r = await docs.update(d.id, { data: b.data }, { expect: version, keep: true, actorId: req.user.id });
    if (r?.conflict) return reply.code(409).send({ error: "CONFLICT", current: out(r.conflict) });
    await audit.append({ actorId: req.user.id, action: "vault.update", target: d.id, meta: { version: r!.doc!.version } });
    return { item: out(r!.doc!) };
  });
  app.post("/vault/:id/status", owner, async (req, reply) => {
    const b = z.object({ status: z.enum(["draft", "approved", "stopped"]) }).safeParse(req.body);
    const d = await docs.get("vault", id(req));
    if (!b.success) return reply.code(400).send({ error: "VALIDATION" });
    if (!d) return reply.code(404).send({ error: "NOT_FOUND" });
    const r = await docs.update(d.id, { status: b.data.status });
    await audit.append({ actorId: req.user.id, action: `vault.${b.data.status}`, target: d.id });
    return { item: out(r!.doc!) };
  });
  app.get("/vault/:id/versions", owner, async (req) => ({ versions: await docs.versions(id(req)) }));
  app.delete("/vault/:id", owner, async (req, reply) => {
    const d = await docs.get("vault", id(req));
    if (!d) return reply.code(404).send({ error: "NOT_FOUND" });
    await docs.remove(d.id);
    await audit.append({ actorId: req.user.id, action: "vault.delete", target: d.id });
    return { ok: true };
  });
  app.get("/vault/people", owner, async () => ({
    people: (await users.list()).filter((u) => u.role !== "user").map((u) => ({ id: u.id, displayName: u.displayName, role: u.role })),
  }));
  /** what the owner opened to this person: approved items only, one by one */
  app.get("/shared-knowledge", { preHandler: app.authenticate }, async (req) => ({
    items: (await docs.list({ collection: "vault", status: "approved", limit: 5000 }))
      .filter((d) => (d.data.readers as string[]).includes(req.user.id))
      .map((d) => ({ id: d.id, title: d.data.title, description: d.data.description, body: d.data.body, updatedAt: d.updatedAt })),
  }));

  // ── engines
  const see = { preHandler: app.requirePermission("engines.read") };
  const run = { preHandler: app.requirePermission("engines.manage") };
  app.get("/admin/engines", see, async () => {
    const f = await flags(ctx.repos);
    const runs = await docs.list({ collection: "engineRun", order: "created", limit: 200 });
    return {
      version: ENGINE_VERSION,
      scoring: SCORING_VERSION,
      engines: ENGINES.map((e) => ({
        ...e,
        enabled: f[`engine.${e.id}`] !== false,
        lastRun: runs.find((r) => r.scopeId === e.id) && {
          at: runs.find((r) => r.scopeId === e.id)!.createdAt,
          ...runs.find((r) => r.scopeId === e.id)!.data,
        },
      })),
      errors: runs
        .filter((r) => r.data.ok === false)
        .slice(0, 20)
        .map((r) => ({ at: r.createdAt, engine: r.scopeId, ...r.data })),
    };
  });
  app.post("/admin/engines/:id/test", see, async (req, reply) => {
    const e = ENGINES.find((x) => x.id === id(req));
    if (!e) return reply.code(404).send({ error: "NOT_FOUND" });
    // synthetic candles, the same every time: a result that changes means the engine changed
    const candles = generateSyntheticCandles({
      symbol: "XAUUSD",
      timeframe: "15m",
      bars: 1200,
      startPrice: 2400,
      vol: 0.0012,
      endTime: 1_767_571_200,
    });
    const rules = strategyRulesSchema.parse({
      direction: "both",
      all: [
        { kind: "ema", period: 50, side: "with" },
        { kind: "structure", event: "any", side: "with", within: 5 },
      ],
      exit: { stop: { type: "atr", value: 1.5 }, targetR: 2 },
    });
    const t0 = performance.now();
    let data: Record<string, unknown>;
    try {
      const r = analyze({ symbol: "XAUUSD", timeframe: "15m", candles });
      const what: Record<string, () => string> = {
        structure: () => `${r.base.structure.events.length} events`,
        liquidity: () => `${r.base.liquidity.length} pools, ${r.base.sweeps.length} sweeps`,
        zones: () => `${r.zones.length} zones`,
        confluence: () => `${evaluateRules(computeFeatures(candles, "15m"), candles.length - 1, rules, 1).met} of 2 met`,
        scanner: () => `${evaluateRules(computeFeatures(candles, "15m"), candles.length - 1, rules, -1).met} of 2 met`,
        backtest: () => `${backtestRules(candles, "15m", rules, { spread: 0.2, slippage: 0, commission: 0 }).trades.length} trades`,
        assistant: () => `${r.narrative.en.length} characters`,
      };
      data = { ok: true, output: what[e.id]!(), ms: Math.round(performance.now() - t0), version: ENGINE_VERSION };
    } catch (err) {
      data = { ok: false, error: (err as Error).message.slice(0, 300), ms: Math.round(performance.now() - t0), version: ENGINE_VERSION };
    }
    await docs.create({ collection: "engineRun", ownerId: undefined, scopeId: e.id, data });
    return data;
  });
  app.post("/admin/engines/:id/enabled", run, async (req, reply) => {
    const b = z.object({ enabled: z.boolean(), reason: z.string().trim().min(3).max(300) }).safeParse(req.body);
    if (!b.success) return reply.code(400).send({ error: "VALIDATION" });
    if (!ENGINES.some((x) => x.id === id(req))) return reply.code(404).send({ error: "NOT_FOUND" });
    await flags.set(ctx.repos, `engine.${id(req)}`, b.data.enabled);
    await audit.append({
      actorId: req.user.id,
      action: b.data.enabled ? "engine.start" : "engine.stop",
      target: id(req),
      meta: { reason: b.data.reason },
    });
    return { ok: true };
  });
}
