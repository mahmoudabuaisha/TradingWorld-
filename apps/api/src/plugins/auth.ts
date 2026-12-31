import fp from "fastify-plugin";
import jwt from "@fastify/jwt";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { can, roleAtLeast, type AccountStatus, type Permission, type PlanId, type Role } from "@tradingworld/shared";
import type { Config } from "../config.js";
import type { Repositories, User } from "../repositories/memory.js";

export interface JwtUser {
  id: string;
  email: string;
  role: Role;
  /** the device session this token belongs to; tokens issued before sessions existed have none */
  sid?: string;
  /** a half-finished sign-in waiting for its second factor: opens nothing else */
  stage?: "2fa";
  plan?: PlanId;
  status?: AccountStatus;
  iat?: number;
}

declare module "@fastify/jwt" {
  interface FastifyJWT {
    payload: JwtUser;
    user: JwtUser;
  }
}
declare module "fastify" {
  interface FastifyInstance {
    authenticate: (req: FastifyRequest, reply: FastifyReply) => Promise<void>;
    /** like authenticate, but a visitor passes with no user */
    identify: (req: FastifyRequest) => Promise<JwtUser | undefined>;
    requireRole: (min: Role) => (req: FastifyRequest, reply: FastifyReply) => Promise<void>;
    requirePermission: (p: Permission) => (req: FastifyRequest, reply: FastifyReply) => Promise<void>;
    /** a token's user, or undefined: used by the WebSocket */
    verifyToken: (token: string) => Promise<JwtUser | undefined>;
    /** forget what is cached about a user: after a role, status or session change */
    forgetUser: (userId: string) => void;
  }
}

const TTL = 15_000;

/**
 * A valid signature is not enough: the session must still exist and the account must still be allowed in, and the role
 * is the one in the database now, not the one written into the token when it was issued. Looked up at most every 15 s.
 */
export default fp(async function authPlugin(app: FastifyInstance, opts: { config: Config; repos: Repositories }) {
  await app.register(jwt, { secret: opts.config.JWT_SECRET, sign: { expiresIn: opts.config.JWT_EXPIRES_IN } });
  const cache = new Map<string, { at: number; user?: User; session: boolean }>();

  const resolve = async (t: JwtUser): Promise<JwtUser | undefined> => {
    if (t.stage) return undefined;
    const key = `${t.id}|${t.sid ?? ""}`;
    let c = cache.get(key);
    if (!c || Date.now() - c.at > TTL) {
      const [user, session] = await Promise.all([opts.repos.users.byId(t.id), t.sid ? opts.repos.sessions.get(t.sid) : undefined]);
      c = { at: Date.now(), user, session: t.sid ? session?.userId === t.id : true };
      if (cache.size > 5000) cache.clear();
      cache.set(key, c);
      if (session && Date.now() - session.lastSeenAt > 60_000)
        void opts.repos.sessions.touch(session.id, Date.now()).catch(() => undefined);
    }
    const u = c.user;
    if (!u || !c.session || u.status === "suspended") return undefined;
    // "sign out everywhere" also ends tokens that carry no session
    if (!t.sid && u.security.tokensFrom && (t.iat ?? 0) * 1000 < u.security.tokensFrom) return undefined;
    return { id: u.id, email: u.email, role: u.role, sid: t.sid, plan: u.plan, status: u.status };
  };
  const enter = async (req: FastifyRequest): Promise<JwtUser | undefined> => {
    try {
      await req.jwtVerify();
    } catch {
      return undefined;
    }
    const u = await resolve(req.user);
    if (u) req.user = u;
    return u;
  };

  app.decorate("authenticate", async (req: FastifyRequest, reply: FastifyReply) => {
    if (!(await enter(req))) return reply.code(401).send({ error: "UNAUTHORIZED" });
  });
  app.decorate("identify", async (req: FastifyRequest) => (req.headers.authorization ? enter(req) : undefined));
  app.decorate("requireRole", (min: Role) => async (req: FastifyRequest, reply: FastifyReply) => {
    if (!(await enter(req))) return reply.code(401).send({ error: "UNAUTHORIZED" });
    if (!roleAtLeast(req.user.role, min)) return reply.code(403).send({ error: "FORBIDDEN" });
  });
  app.decorate("requirePermission", (p: Permission) => async (req: FastifyRequest, reply: FastifyReply) => {
    if (!(await enter(req))) return reply.code(401).send({ error: "UNAUTHORIZED" });
    if (!can(req.user.role, p)) return reply.code(403).send({ error: "FORBIDDEN" });
  });
  app.decorate("verifyToken", async (token: string) => {
    try {
      return await resolve(app.jwt.verify<JwtUser>(token));
    } catch {
      return undefined;
    }
  });
  app.decorate("forgetUser", (userId: string) => {
    for (const k of cache.keys()) if (k.startsWith(`${userId}|`)) cache.delete(k);
  });
});
