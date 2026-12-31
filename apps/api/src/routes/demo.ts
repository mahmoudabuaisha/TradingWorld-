import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { findInstrument, orderResult, planOf, TIMEFRAMES } from "@tradingworld/shared";
import type { AppContext } from "../context.js";
import type { AccountDoc, OrderDoc } from "../services/demo.js";

const costs = z.object({
  spreadPips: z.number().min(0).max(1000).default(0),
  slippagePips: z.number().min(0).max(1000).default(0),
  commissionPerLot: z.number().min(0).max(1000).default(0),
});
const accountSchema = z.object({
  name: z.string().trim().min(1).max(60),
  currency: z.enum(["USD", "EUR", "GBP", "JPY"]).default("USD"),
  startBalance: z.number().min(10).max(100_000_000),
  leverage: z.number().min(0).max(1000).default(100),
  costs: costs.default({}),
});
const target = z.object({ price: z.number().positive(), share: z.number().gt(0).max(1) });
const orderSchema = z.object({
  symbol: z.string().min(3).max(20),
  timeframe: z.enum(TIMEFRAMES).optional(),
  side: z.enum(["long", "short"]),
  type: z.enum(["market", "limit", "stop"]),
  lots: z.number().positive().max(10_000),
  price: z.number().positive().optional(),
  stop: z.number().positive().optional(),
  targets: z.array(target).max(5).default([]),
  expiresAt: z.number().int().optional(),
  note: z.string().trim().max(1000).optional(),
  links: z
    .object({
      strategyId: z.string().max(80),
      strategyVersion: z.number().int(),
      setupId: z.string().max(80),
      scenarioId: z.string().max(80),
      snapshotId: z.string().max(80),
      analysisId: z.string().max(80),
    })
    .partial()
    .optional(),
});
const outOrder = (o: OrderDoc) => ({ id: o.id, ...o.data, result: orderResult(o.data) });
const outAccount = (a: AccountDoc) => ({ id: a.id, createdAt: a.createdAt, ...a.data });

export default async function demoRoutes(app: FastifyInstance, ctx: AppContext) {
  const auth = { preHandler: app.authenticate };
  const P = (req: { params: unknown }) => (req.params as { id: string }).id;

  app.get("/demo/accounts", auth, async (req) => {
    const list = await ctx.demo.accounts(req.user.id);
    return {
      accounts: await Promise.all(list.map(async (a) => ({ ...outAccount(a), summary: await ctx.demo.summary(a) }))),
      limit: planOf(req.user.plan).limits.demoAccounts,
    };
  });
  app.post("/demo/accounts", auth, async (req, reply) => {
    const b = accountSchema.safeParse(req.body);
    if (!b.success) return reply.code(400).send({ error: "VALIDATION", issues: b.error.issues });
    const limit = planOf(req.user.plan).limits.demoAccounts;
    if ((await ctx.demo.accounts(req.user.id)).length >= limit) return reply.code(403).send({ error: "PLAN_LIMIT", limit });
    return reply.code(201).send({ account: outAccount(await ctx.demo.createAccount(req.user.id, b.data)) });
  });
  app.patch("/demo/accounts/:id", auth, async (req, reply) => {
    const b = accountSchema.pick({ name: true, leverage: true, costs: true }).partial().safeParse(req.body);
    const a = await ctx.demo.account(req.user.id, P(req));
    if (!b.success) return reply.code(400).send({ error: "VALIDATION" });
    if (!a) return reply.code(404).send({ error: "NOT_FOUND" });
    const r = await ctx.repos.docs.update(a.id, { data: { ...a.data, ...b.data } }, { expect: a.version });
    if (!r?.doc) return reply.code(409).send({ error: "CONFLICT" });
    return { account: outAccount(r.doc as unknown as AccountDoc) };
  });
  // both need the words typed back: a click alone cannot erase a history
  const confirmed = (req: { body: unknown }) => (req.body as { confirm?: string } | undefined)?.confirm === "yes";
  app.post("/demo/accounts/:id/reset", auth, async (req, reply) => {
    if (!confirmed(req)) return reply.code(400).send({ error: "CONFIRM_REQUIRED" });
    const a = await ctx.demo.reset(req.user.id, P(req));
    return a ? { account: outAccount(a) } : reply.code(404).send({ error: "NOT_FOUND" });
  });
  app.post("/demo/accounts/:id/delete", auth, async (req, reply) => {
    if (!confirmed(req)) return reply.code(400).send({ error: "CONFIRM_REQUIRED" });
    return (await ctx.demo.removeAccount(req.user.id, P(req))) ? { ok: true } : reply.code(404).send({ error: "NOT_FOUND" });
  });
  app.get("/demo/accounts/:id", auth, async (req, reply) => {
    const a = await ctx.demo.account(req.user.id, P(req));
    if (!a) return reply.code(404).send({ error: "NOT_FOUND" });
    const orders = (await ctx.demo.orders(a.id)).filter((o) => o.status !== "archived");
    return { account: outAccount(a), summary: await ctx.demo.summary(a, orders), orders: orders.map(outOrder) };
  });
  app.post("/demo/accounts/:id/orders", { ...auth, config: { rateLimit: { max: 60, timeWindow: "1 minute" } } }, async (req, reply) => {
    const b = orderSchema.safeParse(req.body);
    if (!b.success) return reply.code(400).send({ error: "VALIDATION", issues: b.error.issues });
    if (!findInstrument(b.data.symbol)) return reply.code(404).send({ error: "UNKNOWN_INSTRUMENT" });
    const r = await ctx.demo.place(req.user.id, P(req), b.data);
    if (!r) return reply.code(404).send({ error: "NOT_FOUND" });
    if (r.rejected) return reply.code(422).send({ error: "REJECTED", reason: r.rejected, order: outOrder(r.order) });
    return reply.code(201).send({ order: outOrder(r.order), account: outAccount(r.account) });
  });
  app.post("/demo/orders/:id/close", auth, async (req, reply) => {
    const b = z.object({ lots: z.number().positive().optional() }).safeParse(req.body ?? {});
    if (!b.success) return reply.code(400).send({ error: "VALIDATION" });
    const r = await ctx.demo.close(req.user.id, P(req), b.data.lots);
    if ("error" in r) return reply.code(r.error === "NOT_FOUND" ? 404 : 422).send({ error: r.error });
    return { order: outOrder(r.order), account: outAccount(r.account) };
  });
  app.patch("/demo/orders/:id", auth, async (req, reply) => {
    const b = z
      .object({
        stop: z.number().positive().nullable().optional(),
        targets: z.array(target).max(5).optional(),
        price: z.number().positive().optional(),
        note: z.string().trim().max(300).optional(),
      })
      .safeParse(req.body);
    if (!b.success) return reply.code(400).send({ error: "VALIDATION" });
    const { note, ...patch } = b.data;
    const r = await ctx.demo.modify(req.user.id, P(req), patch, note);
    if ("error" in r) return reply.code(r.error === "NOT_FOUND" ? 404 : 422).send({ error: r.error });
    return { order: outOrder(r.order), account: outAccount(r.account) };
  });
}
