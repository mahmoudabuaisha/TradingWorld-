import { randomBytes } from "node:crypto";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import { registerSchema, loginSchema, memberNumber, permissionsOf, planOf } from "@tradingworld/shared";
import { hashPassword, verifyPassword } from "../services/password.js";
import { sha256, unseal, verifyTotp } from "../services/secrets.js";
import type { AppContext } from "../context.js";
import type { User } from "../repositories/memory.js";

const DAY = 864e5;
/** "7d", "12h", "30m", or seconds → ms */
export function durationMs(s: string): number {
  const m = /^(\d+)\s*([smhd]?)$/.exec(s.trim());
  return m ? Number(m[1]) * { "": 1000, s: 1000, m: 6e4, h: 36e5, d: DAY }[m[2] as "" | "s" | "m" | "h" | "d"] : 7 * DAY;
}
/** "Chrome · Windows": enough to recognise a device, nothing that identifies the person. */
export function deviceName(ua: string | undefined): string {
  const u = ua ?? "";
  const browser = /Edg\//.test(u)
    ? "Edge"
    : /OPR\//.test(u)
      ? "Opera"
      : /SamsungBrowser/.test(u)
        ? "Samsung Internet"
        : /Firefox\//.test(u)
          ? "Firefox"
          : /Chrome\//.test(u)
            ? "Chrome"
            : /Safari\//.test(u)
              ? "Safari"
              : "Browser";
  const os = /iPhone|iPad/.test(u)
    ? "iOS"
    : /Android/.test(u)
      ? "Android"
      : /Windows/.test(u)
        ? "Windows"
        : /Mac OS X/.test(u)
          ? "macOS"
          : /Linux/.test(u)
            ? "Linux"
            : "";
  return os ? `${browser} · ${os}` : browser;
}
const strict = { config: { rateLimit: { max: 10, timeWindow: "1 minute" } } };

export default async function authRoutes(app: FastifyInstance, ctx: AppContext) {
  const { users, sessions, audit, docs } = ctx.repos;

  const openSession = async (req: FastifyRequest, user: User) => {
    const s = await sessions.create({
      userId: user.id,
      device: deviceName(req.headers["user-agent"]),
      ip: req.ip,
      expiresAt: Date.now() + durationMs(ctx.config.JWT_EXPIRES_IN),
    });
    return { token: app.jwt.sign({ id: user.id, email: user.email, role: user.role, sid: s.id }), user: publicUser(user) };
  };

  /** what the sign-in screen can offer on this server */
  app.get("/auth/methods", async () => ({ password: true, reset: ctx.notifications.emailConfigured, google: false }));

  app.post("/auth/register", strict, async (req, reply) => {
    const body = registerSchema.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: "VALIDATION", issues: body.error.issues });
    const email = body.data.email.toLowerCase();
    if (await users.byEmail(email)) return reply.code(409).send({ error: "EMAIL_TAKEN" });
    // production: the owner comes from ADMIN_EMAIL; elsewhere the first account is the owner (local development)
    const firstIsOwner = ctx.config.FIRST_USER_ADMIN ?? ctx.config.NODE_ENV !== "production";
    const isFirst = firstIsOwner && (await users.list()).length === 0;
    const user = await users.create({
      email,
      displayName: body.data.displayName,
      passwordHash: await hashPassword(body.data.password),
      role: isFirst ? "owner" : "user",
      settings: { locale: "ar", theme: "night" },
    });
    await audit.append({ actorId: user.id, action: "user.register" });
    return openSession(req, user);
  });

  app.post("/auth/login", { config: { rateLimit: { max: 20, timeWindow: "1 minute" } } }, async (req, reply) => {
    const body = loginSchema.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: "VALIDATION" });
    const user = await users.byEmail(body.data.email.toLowerCase());
    if (!user || !(await verifyPassword(body.data.password, user.passwordHash))) {
      if (user)
        await audit.append({ actorId: user.id, action: "user.login.failed", meta: { device: deviceName(req.headers["user-agent"]) } });
      return reply.code(401).send({ error: "INVALID_CREDENTIALS" });
    }
    if (user.status === "suspended") return reply.code(403).send({ error: "ACCOUNT_SUSPENDED" });
    if (user.security.twoFactor && user.twoFactorSecret)
      return {
        twoFactor: true,
        ticket: app.jwt.sign({ id: user.id, email: user.email, role: user.role, stage: "2fa" }, { expiresIn: "5m" }),
      };
    await audit.append({ actorId: user.id, action: "user.login", meta: { device: deviceName(req.headers["user-agent"]) } });
    return openSession(req, user);
  });

  app.post("/auth/2fa", strict, async (req, reply) => {
    const body = z.object({ ticket: z.string().max(4000), code: z.string().trim().min(6).max(20) }).safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: "VALIDATION" });
    let id: string;
    try {
      const t = app.jwt.verify<{ id: string; stage?: string }>(body.data.ticket);
      if (t.stage !== "2fa") throw new Error("not a ticket");
      id = t.id;
    } catch {
      return reply.code(401).send({ error: "TICKET_EXPIRED" });
    }
    const user = await users.byId(id);
    const secret = user?.twoFactorSecret && unseal(user.twoFactorSecret, ctx.config.JWT_SECRET);
    if (!user || !secret || user.status === "suspended") return reply.code(401).send({ error: "INVALID_CODE" });
    const step = verifyTotp(secret, body.data.code, Date.now(), user.security.lastTotp);
    const recovery = sha256(body.data.code.toLowerCase());
    if (step !== undefined) await users.update(id, { security: { ...user.security, lastTotp: step } });
    else if (user.security.recovery?.includes(recovery)) {
      await users.update(id, { security: { ...user.security, recovery: user.security.recovery.filter((r) => r !== recovery) } });
      await audit.append({ actorId: id, action: "user.2fa.recovery" });
    } else {
      await audit.append({ actorId: id, action: "user.login.failed", meta: { stage: "2fa" } });
      return reply.code(401).send({ error: "INVALID_CODE" });
    }
    await audit.append({ actorId: id, action: "user.login", meta: { device: deviceName(req.headers["user-agent"]), twoFactor: true } });
    return openSession(req, user);
  });

  /** Always the same answer, whether or not the address has an account. */
  app.post("/auth/forgot", { config: { rateLimit: { max: 5, timeWindow: "10 minutes" } } }, async (req, reply) => {
    const body = z.object({ email: z.string().email() }).safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: "VALIDATION" });
    if (!ctx.notifications.emailConfigured) return reply.code(503).send({ error: "EMAIL_NOT_CONFIGURED" });
    const user = await users.byEmail(body.data.email);
    if (user && user.status !== "suspended") {
      const token = randomBytes(32).toString("base64url");
      await docs.create({ collection: "passwordReset", ownerId: user.id, key: sha256(token), data: { expiresAt: Date.now() + 36e5 } });
      const link = `${(ctx.config.APP_URL ?? ctx.config.CORS_ORIGIN.split(",")[0]!).replace(/\/$/, "")}/login?reset=${token}`;
      const en = user.settings.locale === "en";
      await ctx.notifications
        .sendMail({
          to: user.email,
          subject: en ? "Reset your TraderWorld password" : "إعادة تعيين كلمة المرور في TraderWorld",
          text: en
            ? `Open this link within one hour to choose a new password:\n${link}\n\nIf you did not ask for it, ignore this message: nothing changes.`
            : `افتح هذا الرابط خلال ساعة لاختيار كلمة مرور جديدة:\n${link}\n\nإن لم تطلب ذلك فتجاهل الرسالة: لن يتغير شيء.`,
        })
        .catch((e: unknown) => req.log.error(e));
      await audit.append({ actorId: user.id, action: "user.password.forgot" });
    }
    return { ok: true };
  });

  app.post("/auth/reset", strict, async (req, reply) => {
    const body = z.object({ token: z.string().min(20).max(200), password: z.string().min(8).max(128) }).safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: "VALIDATION" });
    const d = await docs.byKey("passwordReset", sha256(body.data.token));
    if (!d?.ownerId || (d.data as { expiresAt: number }).expiresAt < Date.now()) return reply.code(400).send({ error: "LINK_EXPIRED" });
    await docs.remove(d.id);
    const user = await users.byId(d.ownerId);
    if (!user) return reply.code(400).send({ error: "LINK_EXPIRED" });
    const now = Date.now();
    await users.update(user.id, {
      passwordHash: await hashPassword(body.data.password),
      security: { ...user.security, passwordAt: now, tokensFrom: now },
    });
    await sessions.removeAll(user.id);
    app.forgetUser(user.id);
    await audit.append({ actorId: user.id, action: "user.password.reset" });
    return { ok: true };
  });

  app.post("/auth/logout", { preHandler: app.authenticate }, async (req) => {
    if (req.user.sid) await sessions.remove(req.user.sid, req.user.id);
    app.forgetUser(req.user.id);
    return { ok: true };
  });

  app.get("/auth/me", { preHandler: app.authenticate }, async (req, reply) => {
    const user = await users.byId(req.user.id);
    if (!user) return reply.code(404).send({ error: "NOT_FOUND" });
    return { user: publicUser(user), permissions: permissionsOf(user.role), plan: planOf(user.plan) };
  });
}

/** The user as they may see themselves (and the administration may see them): never the password or second-factor data. */
export function publicUser(u: User) {
  return {
    id: u.id,
    email: u.email,
    displayName: u.displayName,
    role: u.role,
    createdAt: u.createdAt,
    settings: u.settings,
    username: u.username,
    member: memberNumber(u.memberNo),
    status: u.status,
    plan: u.plan,
    twoFactor: !!u.security.twoFactor,
  };
}
