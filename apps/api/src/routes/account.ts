import type { FastifyInstance } from "fastify";
import { z } from "zod";
import {
  DEFAULT_INSTRUMENTS,
  gradePlacement,
  memberNumber,
  passwordSchema,
  planOf,
  PLANS,
  profilePatchSchema,
  usernameSchema,
} from "@tradingworld/shared";
import type { AppContext } from "../context.js";
import { KeyTakenError } from "../repositories/memory.js";
import { hashPassword, verifyPassword } from "../services/password.js";
import { newRecoveryCodes, newTotpSecret, seal, sha256, unseal, verifyTotp } from "../services/secrets.js";
import { edge, isBlocked, isFollowing, profileDoc, publicProfile, visibilityOf, type ProfileData } from "../services/profile.js";
import { achievementsOf, goalProgress, routineRate } from "../services/progress.js";
import { recordCollections, toRecord } from "./records.js";
import { publicUser } from "./auth.js";

const strict = { rateLimit: { max: 10, timeWindow: "1 minute" } };
/** settings the user may write; anything else in the body is dropped */
const settingsSchema = z
  .object({
    locale: z.enum(["ar", "en"]),
    theme: z.string().max(20),
    palette: z.string().max(20),
    fontScale: z.number().min(0.8).max(1.4),
    reduceMotion: z.boolean(),
    tz: z.string().max(60),
    clock24: z.boolean(),
    currency: z.string().length(3),
    symbol: z.string().max(20),
    timeframe: z.string().max(5),
    favoriteTimeframes: z.array(z.string().max(5)).max(12),
    /** the order and visibility of the daily sheet's cards, one per screen size */
    dailyLayout: z.record(
      z.enum(["phone", "desktop"]),
      z.object({ order: z.array(z.string().max(40)).max(40), hidden: z.array(z.string().max(40)).max(40) }),
    ),
    dailyFocus: z.boolean(),
    chart: z.record(z.unknown()),
    ai: z.object({ memory: z.boolean(), personal: z.boolean(), history: z.boolean() }).partial(),
    nyPeriod: z.object({ split: z.number().min(9).max(16) }),
    searchHistory: z.boolean(),
    community: z.record(z.unknown()),
  })
  .partial();

export default async function accountRoutes(app: FastifyInstance, ctx: AppContext) {
  const { users, sessions, audit, docs, files } = ctx.repos;
  const auth = { preHandler: app.authenticate };

  // ── profile
  app.get("/profile", auth, async (req) => {
    const u = (await users.byId(req.user.id))!;
    const p = (await profileDoc(ctx.repos, u.id)).data as ProfileData;
    return {
      user: publicUser(u),
      profile: { ...p, visibility: visibilityOf(p) },
      plan: planOf(u.plan),
      public: await publicProfile(ctx.repos, u, undefined),
    };
  });
  app.patch("/profile", auth, async (req, reply) => {
    const b = profilePatchSchema.safeParse(req.body);
    if (!b.success) return reply.code(400).send({ error: "VALIDATION", issues: b.error.issues });
    const { displayName, locale, ...rest } = b.data;
    const d = await profileDoc(ctx.repos, req.user.id);
    const old = d.data as ProfileData;
    for (const f of ["avatar", "cover"] as const) {
      const next = rest[f];
      if (!next || next === old[f]) continue;
      const info = await files.info(next);
      if (info?.ownerId !== req.user.id || !info.mime.startsWith("image/")) return reply.code(400).send({ error: "FILE_NOT_FOUND" });
    }
    const data: ProfileData = {
      ...old,
      ...rest,
      avatar: rest.avatar === null ? undefined : (rest.avatar ?? old.avatar),
      cover: rest.cover === null ? undefined : (rest.cover ?? old.cover),
    };
    data.visibility = { ...old.visibility, ...rest.visibility };
    // the image itself follows the field's audience: a private avatar's address opens for nobody else
    const v = visibilityOf(data);
    for (const f of ["avatar", "cover"] as const) {
      if (data[f]) await files.setVisibility(data[f], v[f] === "public" ? "public" : "private");
      if (old[f] && old[f] !== data[f]) await files.remove(old[f], req.user.id);
    }
    await docs.update(d.id, { data });
    if (displayName || locale) {
      const u = (await users.byId(req.user.id))!;
      await users.update(u.id, { displayName: displayName ?? u.displayName, settings: locale ? { ...u.settings, locale } : u.settings });
      app.forgetUser(u.id);
    }
    return { profile: { ...data, visibility: v } };
  });
  app.put("/profile/username", { ...auth, config: strict }, async (req, reply) => {
    const b = usernameSchema.safeParse((req.body as { username?: unknown } | undefined)?.username);
    if (!b.success) return reply.code(400).send({ error: "INVALID_USERNAME" });
    try {
      await users.update(req.user.id, { username: b.data });
    } catch (e) {
      if (e instanceof KeyTakenError) return reply.code(409).send({ error: "USERNAME_TAKEN" });
      throw e;
    }
    return { username: b.data };
  });
  app.get("/u/:name", async (req, reply) => {
    const me = await app.identify(req);
    const u = await users.byUsername((req.params as { name: string }).name);
    if (!u || u.status === "suspended" || (me && (await isBlocked(ctx.repos, u.id, me.id))))
      return reply.code(404).send({ error: "NOT_FOUND" });
    return {
      profile: await publicProfile(ctx.repos, u, me),
      relation:
        me && me.id !== u.id
          ? { following: (await isFollowing(ctx.repos, me.id, u.id)) ?? null, blocked: await isBlocked(ctx.repos, me.id, u.id) }
          : null,
    };
  });
  app.post("/u/:name/follow", auth, async (req, reply) => {
    const u = await users.byUsername((req.params as { name: string }).name);
    if (!u || u.id === req.user.id || (await isBlocked(ctx.repos, u.id, req.user.id))) return reply.code(404).send({ error: "NOT_FOUND" });
    const rule = ((await profileDoc(ctx.repos, u.id)).data as ProfileData).follow ?? "everyone";
    if (rule === "nobody") return reply.code(403).send({ error: "NOT_ACCEPTING" });
    const status = rule === "approve" ? "pending" : "accepted";
    try {
      await docs.create({ collection: "follow", ownerId: req.user.id, scopeId: u.id, key: edge(req.user.id, u.id), status, data: {} });
    } catch (e) {
      if (!(e instanceof KeyTakenError)) throw e;
    }
    return { following: await isFollowing(ctx.repos, req.user.id, u.id) };
  });
  app.delete("/u/:name/follow", auth, async (req) => {
    const u = await users.byUsername((req.params as { name: string }).name);
    const d = u && (await docs.byKey("follow", edge(req.user.id, u.id)));
    if (d) await docs.remove(d.id);
    return { following: null };
  });
  app.post("/u/:name/block", auth, async (req, reply) => {
    const u = await users.byUsername((req.params as { name: string }).name);
    if (!u || u.id === req.user.id) return reply.code(404).send({ error: "NOT_FOUND" });
    for (const k of [edge(req.user.id, u.id), edge(u.id, req.user.id)]) {
      const f = await docs.byKey("follow", k);
      if (f) await docs.remove(f.id);
    }
    await docs
      .create({ collection: "block", ownerId: req.user.id, scopeId: u.id, key: edge(req.user.id, u.id), data: {} })
      .catch(() => undefined);
    return { blocked: true };
  });
  app.delete("/u/:name/block", auth, async (req) => {
    const u = await users.byUsername((req.params as { name: string }).name);
    const d = u && (await docs.byKey("block", edge(req.user.id, u.id)));
    if (d) await docs.remove(d.id);
    return { blocked: false };
  });
  const names = async (ids: (string | undefined)[]) =>
    (await Promise.all(ids.map((id) => (id ? users.byId(id) : Promise.resolve(undefined))))).flatMap((u) =>
      u ? [{ username: u.username, displayName: u.displayName, member: memberNumber(u.memberNo) }] : [],
    );
  app.get("/social", auth, async (req) => {
    const [following, followers, requests, blocked] = await Promise.all([
      docs.list({ collection: "follow", ownerId: req.user.id, status: "accepted" }),
      docs.list({ collection: "follow", scopeId: req.user.id, status: "accepted" }),
      docs.list({ collection: "follow", scopeId: req.user.id, status: "pending" }),
      docs.list({ collection: "block", ownerId: req.user.id }),
    ]);
    return {
      following: await names(following.map((d) => d.scopeId)),
      followers: await names(followers.map((d) => d.ownerId)),
      requests: await names(requests.map((d) => d.ownerId)),
      blocked: await names(blocked.map((d) => d.scopeId)),
    };
  });
  app.post("/social/requests/:name", auth, async (req, reply) => {
    const u = await users.byUsername((req.params as { name: string }).name);
    const d = u && (await docs.byKey("follow", edge(u.id, req.user.id)));
    if (d?.status !== "pending") return reply.code(404).send({ error: "NOT_FOUND" });
    if ((req.body as { accept?: boolean } | undefined)?.accept) await docs.update(d.id, { status: "accepted" });
    else await docs.remove(d.id);
    return { ok: true };
  });

  // ── level, progress
  app.post("/profile/placement", auth, async (req, reply) => {
    const b = z.object({ answers: z.record(z.number().int()) }).safeParse(req.body);
    if (!b.success) return reply.code(400).send({ error: "VALIDATION" });
    const g = gradePlacement(b.data.answers);
    const key = `${req.user.id}:me`;
    const cur = await docs.byKey("rec:tradingIdentity", key);
    const old = (cur?.data ?? {}) as { level?: string; test?: { attempts: number } };
    const test = { score: g.score, at: Date.now(), suggested: g.suggested, attempts: (old.test?.attempts ?? 0) + 1 };
    // a suggestion: a level the user already chose stays theirs to change
    const data = { ...old, level: old.level ?? g.suggested, test };
    const r = cur
      ? (await docs.update(cur.id, { data }))!.doc!
      : await docs.create({ collection: "rec:tradingIdentity", ownerId: req.user.id, key, data });
    return { ...g, record: toRecord(r) };
  });
  app.get("/progress", auth, async (req) => {
    const today = new Date();
    const from = new Date(today.getTime() - 6 * 864e5).toISOString().slice(0, 10);
    const goals = await docs.list({ collection: "rec:goal", ownerId: req.user.id });
    return {
      achievements: await achievementsOf(ctx.repos, req.user.id),
      hidden: ((await profileDoc(ctx.repos, req.user.id)).data as ProfileData).hiddenAchievements ?? [],
      routine: await routineRate(ctx.repos, req.user.id, from, today.toISOString().slice(0, 10)),
      goals: await Promise.all(goals.map(async (g) => ({ id: g.id, progress: await goalProgress(ctx.repos, req.user.id, g.data) }))),
    };
  });
  app.put("/progress/hidden", auth, async (req, reply) => {
    const b = z.object({ hidden: z.array(z.string().max(60)).max(100) }).safeParse(req.body);
    if (!b.success) return reply.code(400).send({ error: "VALIDATION" });
    const d = await profileDoc(ctx.repos, req.user.id);
    await docs.update(d.id, { data: { ...d.data, hiddenAchievements: b.data.hidden } });
    return { hidden: b.data.hidden };
  });

  // ── settings
  app.get("/settings", auth, async (req) => ({ settings: (await users.byId(req.user.id))?.settings ?? {} }));
  app.patch("/settings", auth, async (req, reply) => {
    const b = settingsSchema.safeParse(req.body);
    if (!b.success) return reply.code(400).send({ error: "VALIDATION", issues: b.error.issues });
    const user = await users.byId(req.user.id);
    const settings = { ...(user?.settings ?? {}), ...b.data };
    await users.update(req.user.id, { settings });
    return { settings };
  });

  // ── security
  app.put("/account/password", { ...auth, config: strict }, async (req, reply) => {
    const b = z.object({ current: z.string().max(200), next: passwordSchema }).safeParse(req.body);
    if (!b.success) return reply.code(400).send({ error: "VALIDATION" });
    const u = (await users.byId(req.user.id))!;
    if (!(await verifyPassword(b.data.current, u.passwordHash))) return reply.code(403).send({ error: "WRONG_PASSWORD" });
    const now = Date.now();
    await users.update(u.id, {
      passwordHash: await hashPassword(b.data.next),
      security: { ...u.security, passwordAt: now, tokensFrom: req.user.sid ? now : u.security.tokensFrom },
    });
    const ended = await sessions.removeAll(u.id, req.user.sid);
    app.forgetUser(u.id);
    await audit.append({ actorId: u.id, action: "user.password.change", meta: { otherSessionsEnded: ended } });
    return { ok: true, ended };
  });
  app.post("/account/2fa/setup", { ...auth, config: strict }, async (req, reply) => {
    const u = (await users.byId(req.user.id))!;
    if (u.security.twoFactor) return reply.code(409).send({ error: "ALREADY_ON" });
    const secret = newTotpSecret();
    await users.update(u.id, { twoFactorSecret: seal(secret, ctx.config.JWT_SECRET) });
    return { secret, uri: `otpauth://totp/TraderWorld:${encodeURIComponent(u.email)}?secret=${secret}&issuer=TraderWorld` };
  });
  app.post("/account/2fa/enable", { ...auth, config: strict }, async (req, reply) => {
    const code = String((req.body as { code?: unknown } | undefined)?.code ?? "");
    const u = (await users.byId(req.user.id))!;
    const secret = u.twoFactorSecret && unseal(u.twoFactorSecret, ctx.config.JWT_SECRET);
    const step = secret ? verifyTotp(secret, code) : undefined;
    if (u.security.twoFactor || step === undefined) return reply.code(400).send({ error: "INVALID_CODE" });
    const codes = newRecoveryCodes();
    await users.update(u.id, { security: { ...u.security, twoFactor: true, lastTotp: step, recovery: codes.map(sha256) } });
    await audit.append({ actorId: u.id, action: "user.2fa.on" });
    return { recovery: codes };
  });
  app.post("/account/2fa/disable", { ...auth, config: strict }, async (req, reply) => {
    const u = (await users.byId(req.user.id))!;
    if (!(await verifyPassword(String((req.body as { password?: unknown } | undefined)?.password ?? ""), u.passwordHash)))
      return reply.code(403).send({ error: "WRONG_PASSWORD" });
    const { recovery: _r, lastTotp: _l, ...rest } = u.security;
    await users.update(u.id, { twoFactorSecret: undefined, security: { ...rest, twoFactor: false } });
    await audit.append({ actorId: u.id, action: "user.2fa.off" });
    return { ok: true };
  });
  app.get("/account/sessions", auth, async (req) => ({
    sessions: (await sessions.list(req.user.id)).map((s) => ({
      id: s.id,
      device: s.device,
      ip: s.ip,
      createdAt: s.createdAt,
      lastSeenAt: s.lastSeenAt,
      current: s.id === req.user.sid,
    })),
  }));
  app.delete("/account/sessions/:id", auth, async (req, reply) => {
    const id = (req.params as { id: string }).id;
    const n = id === "others" ? await sessions.removeAll(req.user.id, req.user.sid) : Number(await sessions.remove(id, req.user.id));
    if (id !== "others" && !n) return reply.code(404).send({ error: "NOT_FOUND" });
    if (id === "others") {
      const u = (await users.byId(req.user.id))!;
      if (req.user.sid) await users.update(u.id, { security: { ...u.security, tokensFrom: Date.now() } });
    }
    app.forgetUser(req.user.id);
    await audit.append({ actorId: req.user.id, action: "user.session.end", meta: { ended: n } });
    return { ended: n };
  });
  app.get("/account/security-log", auth, async (req) => ({
    entries: (await audit.recent(5000))
      .filter(
        (e) =>
          (e.actorId === req.user.id && /^user\.(login|password|2fa|session)/.test(e.action)) ||
          (e.target === req.user.id && e.action.startsWith("admin.")),
      )
      .slice(0, 50)
      .map((e) => ({ at: e.at, action: e.action, meta: e.meta })),
  }));

  // ── the user's own data
  app.get("/account/export", { ...auth, config: { rateLimit: { max: 5, timeWindow: "1 hour" } } }, async (req, reply) => {
    const u = (await users.byId(req.user.id))!;
    const own = await docs.list({
      collection: [...recordCollections, "profile", "demoAccount", "demoOrder", "post", "comment"],
      ownerId: u.id,
      limit: 100_000,
    });
    const by: Record<string, unknown[]> = {};
    for (const d of own)
      (by[d.collection.replace("rec:", "")] ??= []).push({
        id: d.id,
        version: d.version,
        createdAt: d.createdAt,
        updatedAt: d.updatedAt,
        data: d.data,
      });
    await audit.append({ actorId: u.id, action: "user.export" });
    const drawings = (await Promise.all(DEFAULT_INSTRUMENTS.map((i) => ctx.repos.drawings.list(u.id, i.symbol)))).flat();
    const body = {
      format: "traderworld-export-1",
      exportedAt: new Date().toISOString(),
      account: publicUser(u),
      watchlist: await ctx.repos.watchlists.get(u.id),
      alerts: await ctx.repos.alerts.list(u.id),
      journal: await ctx.repos.journal.list(u.id),
      drawings,
      files: await files.list(u.id),
      ...by,
      counts: Object.fromEntries(Object.entries(by).map(([k, v]) => [k, v.length])),
    };
    return reply.header("content-disposition", `attachment; filename="traderworld-${u.id.slice(0, 8)}.json"`).send(body);
  });
  app.post("/account/delete", { ...auth, config: strict }, async (req, reply) => {
    const u = (await users.byId(req.user.id))!;
    if (!(await verifyPassword(String((req.body as { password?: unknown } | undefined)?.password ?? ""), u.passwordHash)))
      return reply.code(403).send({ error: "WRONG_PASSWORD" });
    if (u.role === "owner") return reply.code(409).send({ error: "OWNER_ACCOUNT" });
    await users.remove(u.id);
    app.forgetUser(u.id);
    await audit.append({ action: "user.delete", target: u.id });
    return { ok: true };
  });

  app.get("/plans", async (req) => {
    const me = await app.identify(req);
    return { plans: Object.values(PLANS), current: me?.plan ?? null, payments: false };
  });
}
