import { randomBytes } from "node:crypto";
import type { FastifyInstance, FastifyReply } from "fastify";
import { z } from "zod";
import {
  can,
  commentSchema,
  inviteSchema,
  meetingSchema,
  memberNumber,
  planOf,
  postSchema,
  reportSchema,
  spaceRank,
  spaceSchema,
  SPACE_ROLES,
  teamTaskSchema,
  type SpaceRole,
} from "@tradingworld/shared";
import type { AppContext } from "../context.js";
import { KeyTakenError, type Doc } from "../repositories/memory.js";
import { sha256 } from "../services/secrets.js";
import { memberKey, membership, spaceAccess, type MemberData } from "../services/spaces.js";
import { isBlocked, profileDoc, visibilityOf, type ProfileData } from "../services/profile.js";
import type { JwtUser } from "../plugins/auth.js";

/**
 * Community, rooms and teams over one content model. A post with no space is public; one with a space is visible to its
 * members only, by the server's check on every call. Nothing from a user's journal, balance or notes is ever attached
 * unless they chose that very item.
 */
export default async function communityRoutes(app: FastifyInstance, ctx: AppContext) {
  const { docs, users, files, audit } = ctx.repos;
  const auth = { preHandler: app.authenticate };
  const write = { preHandler: app.authenticate, config: { rateLimit: { max: 30, timeWindow: "1 minute" } } };
  const id = (req: { params: unknown }, k = "id") => (req.params as Record<string, string>)[k]!;
  const gone = (r: FastifyReply) => r.code(404).send({ error: "NOT_FOUND" });
  const bad = (r: FastifyReply, issues?: unknown) => r.code(400).send({ error: "VALIDATION", issues });
  const mayWrite = (u: JwtUser) => u.status === "active" || u.status === undefined;

  const author = async (userId: string | undefined, seen: Map<string, unknown>) => {
    if (!userId) return { displayName: "—" };
    if (!seen.has(userId)) {
      const u = await users.byId(userId);
      const p = u && ((await profileDoc(ctx.repos, u.id)).data as ProfileData);
      seen.set(
        userId,
        u
          ? {
              username: u.username,
              displayName: u.displayName,
              member: memberNumber(u.memberNo),
              role: u.role,
              verified: !!p?.verified,
              avatar: p && visibilityOf(p).avatar === "public" ? p.avatar : undefined,
            }
          : { displayName: "—" },
      );
    }
    return seen.get(userId);
  };
  const outPost = async (d: Doc, me: JwtUser | undefined, seen: Map<string, unknown>) => {
    const [likes, comments, liked, saved] = await Promise.all([
      docs.count({ collection: "like", scopeId: d.id }),
      docs.count({ collection: "comment", scopeId: d.id, status: "visible" }),
      me ? docs.byKey("like", `${d.id}:${me.id}`) : undefined,
      me ? docs.byKey("rec:bookmark", `${me.id}:post:${d.id}`) : undefined,
    ]);
    return {
      id: d.id,
      ...d.data,
      space: d.scopeId,
      version: d.version,
      edited: d.version > 1 && !!d.data.editedAt,
      createdAt: d.createdAt,
      author: await author(d.ownerId, seen),
      mine: me?.id === d.ownerId,
      likes,
      comments,
      liked: !!liked,
      saved: !!saved,
    };
  };
  /** can this viewer see the thing the post is in? */
  const visible = async (d: Doc | undefined, me: JwtUser | undefined): Promise<Doc | undefined> => {
    if (!d) return undefined;
    if (d.scopeId) return me && (await spaceAccess(ctx.repos, d.scopeId, me)) ? d : undefined;
    if (d.status !== "visible" && d.ownerId !== me?.id && !(me && can(me.role, "community.moderate"))) return undefined;
    if (me && d.ownerId && (await isBlocked(ctx.repos, d.ownerId, me.id))) return undefined;
    return d;
  };

  // ── posts
  app.get("/posts", async (req, reply) => {
    const q = z
      .object({
        channel: z.string().max(20).optional(),
        space: z.string().max(80).optional(),
        q: z.string().trim().max(100).optional(),
        tag: z.string().max(40).optional(),
        before: z.coerce.number().int().optional(),
        mine: z.string().optional(),
      })
      .safeParse(req.query);
    if (!q.success) return bad(reply);
    const me = await app.identify(req);
    if (q.data.space && !(me && (await spaceAccess(ctx.repos, q.data.space, me)))) return gone(reply);
    const rows = await docs.list({
      collection: "post",
      scopeId: q.data.space,
      status: "visible",
      before: q.data.before,
      text: q.data.q || undefined,
      ownerId: q.data.mine && me ? me.id : undefined,
      order: "created",
      limit: 200,
    });
    const blocked = me ? new Set((await docs.list({ collection: "block", ownerId: me.id })).map((b) => b.scopeId)) : new Set();
    const seen = new Map<string, unknown>();
    const list = rows.filter(
      (d) =>
        (q.data.space ? true : !d.scopeId) &&
        !blocked.has(d.ownerId) &&
        (!q.data.channel || d.data.channel === q.data.channel) &&
        (!q.data.tag || (d.data.tags as string[]).includes(q.data.tag)),
    );
    const page = list.slice(0, 30);
    return { posts: await Promise.all(page.map((d) => outPost(d, me, seen))), more: list.length > 30 || rows.length === 200 };
  });
  app.post("/posts", write, async (req, reply) => {
    if (!mayWrite(req.user)) return reply.code(403).send({ error: "MUTED" });
    const b = postSchema.safeParse(req.body);
    if (!b.success) return bad(reply, b.error.issues);
    const space = (req.body as { space?: unknown }).space;
    if (space !== undefined && (typeof space !== "string" || !(await membership(ctx.repos, space, req.user.id)))) return gone(reply);
    if (!space && !b.data.channel) return bad(reply);
    for (const f of b.data.files) {
      const info = await files.info(f);
      if (info?.ownerId !== req.user.id) return reply.code(400).send({ error: "FILE_NOT_FOUND" });
    }
    let shared: object | undefined;
    if (b.data.shared) {
      const s = await docs.get(`rec:${b.data.shared.kind}`, b.data.shared.id);
      if (s?.ownerId !== req.user.id) return reply.code(400).send({ error: "LINK_NOT_FOUND" });
      const { symbol, timeframe, caption, title, summary, bias, fileId, barTime, levels, zones } = s.data as Record<string, unknown>;
      // a copy of the chosen item's public facts, so later private edits are not published by accident
      shared = { kind: b.data.shared.kind, symbol, timeframe, caption, title, summary, bias, fileId, barTime, levels, zones };
      if (typeof fileId === "string") b.data.files.push(fileId);
    }
    for (const f of b.data.files) if (!space) await files.setVisibility(f, "public");
    const d = await docs.create({
      collection: "post",
      ownerId: req.user.id,
      scopeId: space as string | undefined,
      status: "visible",
      data: { ...b.data, shared },
    });
    return reply.code(201).send({ post: await outPost(d, req.user, new Map()) });
  });
  app.get("/posts/:id", async (req, reply) => {
    const me = await app.identify(req);
    const d = await visible(await docs.get("post", id(req)), me);
    if (!d) return gone(reply);
    const seen = new Map<string, unknown>();
    const comments = (await docs.list({ collection: "comment", scopeId: d.id, status: "visible", order: "created", limit: 500 })).reverse();
    return {
      post: await outPost(d, me, seen),
      comments: await Promise.all(
        comments.map(async (c) => ({
          id: c.id,
          ...c.data,
          createdAt: c.createdAt,
          mine: c.ownerId === me?.id,
          author: await author(c.ownerId, seen),
        })),
      ),
    };
  });
  app.patch("/posts/:id", write, async (req, reply) => {
    const d = await docs.get("post", id(req));
    const b = postSchema.pick({ title: true, body: true, tags: true }).partial().safeParse(req.body);
    if (!b.success) return bad(reply);
    if (d?.ownerId !== req.user.id) return gone(reply);
    if (!mayWrite(req.user)) return reply.code(403).send({ error: "MUTED" });
    const sent = Object.fromEntries(Object.entries(b.data).filter(([k]) => k in (req.body as object)));
    const r = await docs.update(d.id, { data: { ...d.data, ...sent, editedAt: Date.now() } });
    return { post: await outPost(r!.doc!, req.user, new Map()) };
  });
  app.delete("/posts/:id", auth, async (req, reply) => {
    const d = await docs.get("post", id(req));
    const m = d?.scopeId ? await membership(ctx.repos, d.scopeId, req.user.id) : undefined;
    if (!d || !(d.ownerId === req.user.id || (m && spaceRank(m.role) >= spaceRank("moderator")))) return gone(reply);
    await docs.remove(d.id);
    return { ok: true };
  });
  app.post("/posts/:id/like", write, async (req, reply) => {
    const d = await visible(await docs.get("post", id(req)), req.user);
    if (!d) return gone(reply);
    const cur = await docs.byKey("like", `${d.id}:${req.user.id}`);
    if (cur) await docs.remove(cur.id);
    else
      await docs
        .create({ collection: "like", ownerId: req.user.id, scopeId: d.id, key: `${d.id}:${req.user.id}`, data: {} })
        .catch(() => undefined);
    return { liked: !cur, likes: await docs.count({ collection: "like", scopeId: d.id }) };
  });
  app.post("/posts/:id/comments", write, async (req, reply) => {
    if (!mayWrite(req.user)) return reply.code(403).send({ error: "MUTED" });
    const b = commentSchema.safeParse(req.body);
    if (!b.success) return bad(reply);
    const d = await visible(await docs.get("post", id(req)), req.user);
    if (!d || (d.scopeId && !(await membership(ctx.repos, d.scopeId, req.user.id)))) return gone(reply);
    const c = await docs.create({ collection: "comment", ownerId: req.user.id, scopeId: d.id, status: "visible", data: b.data });
    if (d.ownerId && d.ownerId !== req.user.id && !(await isBlocked(ctx.repos, d.ownerId, req.user.id)))
      void ctx.notifications
        .notify(d.ownerId, {
          kind: "social",
          title: { ar: "رد جديد على منشورك", en: "New reply to your post" },
          body: { ar: b.data.body.slice(0, 160), en: b.data.body.slice(0, 160) },
          url: d.scopeId ? `/community/rooms?id=${d.scopeId}` : `/community?post=${d.id}`,
        })
        .catch((e) => req.log.error(e));
    return reply
      .code(201)
      .send({ comment: { id: c.id, ...c.data, createdAt: c.createdAt, mine: true, author: await author(req.user.id, new Map()) } });
  });
  app.delete("/comments/:id", auth, async (req, reply) => {
    const c = await docs.get("comment", id(req));
    if (c?.ownerId !== req.user.id) return gone(reply);
    await docs.remove(c.id);
    return { ok: true };
  });

  // ── reports and moderation
  app.post("/reports", write, async (req, reply) => {
    const b = reportSchema.safeParse(req.body);
    if (!b.success) return bad(reply);
    const t = b.data.target === "user" ? await users.byUsername(b.data.id) : await docs.get(b.data.target, b.data.id);
    if (!t) return gone(reply);
    const scope = "scopeId" in t ? t.scopeId : undefined;
    if (b.data.target !== "user" && !(await visible(b.data.target === "comment" ? await docs.get("post", scope!) : (t as Doc), req.user)))
      return gone(reply);
    try {
      await docs.create({
        collection: "report",
        ownerId: req.user.id,
        scopeId: t.id,
        key: `${t.id}:${req.user.id}`,
        status: "open",
        data: {
          ...b.data,
          targetId: t.id,
          copy: "data" in t ? { title: t.data.title, body: t.data.body, ownerId: t.ownerId } : { displayName: t.displayName },
        },
      });
    } catch (e) {
      if (!(e instanceof KeyTakenError)) throw e;
      return { ok: true, already: true };
    }
    return reply.code(201).send({ ok: true });
  });
  const mod = { preHandler: app.requirePermission("community.moderate") };
  app.get("/admin/reports", mod, async (req) => {
    const status = (req.query as { status?: string }).status ?? "open";
    const list = await docs.list({ collection: "report", status, limit: 200 });
    const seen = new Map<string, unknown>();
    return {
      reports: await Promise.all(
        list.map(async (r) => ({
          ...r.data,
          id: r.id,
          status: r.status,
          createdAt: r.createdAt,
          by: await author(r.ownerId, seen),
          against: await author(
            (r.data.copy as { ownerId?: string }).ownerId ?? (r.data.target === "user" ? String(r.data.targetId) : undefined),
            seen,
          ),
        })),
      ),
    };
  });
  app.post("/admin/reports/:id", mod, async (req, reply) => {
    const b = z
      .object({ action: z.enum(["dismiss", "hide", "restore", "mute", "unmute"]), note: z.string().trim().min(3).max(1000) })
      .safeParse(req.body);
    if (!b.success) return bad(reply);
    const r = await docs.get("report", id(req));
    if (!r) return gone(reply);
    const target = String(r.data.targetId);
    const owner = (r.data.copy as { ownerId?: string }).ownerId ?? (r.data.target === "user" ? target : undefined);
    if (b.data.action === "hide" || b.data.action === "restore")
      await docs.update(target, { status: b.data.action === "hide" ? "hidden" : "visible" });
    if ((b.data.action === "mute" || b.data.action === "unmute") && owner) {
      const u = await users.byId(owner);
      if (!u || can(u.role, "community.moderate")) return reply.code(403).send({ error: "FORBIDDEN" });
      await users.update(owner, { status: b.data.action === "mute" ? "muted" : "active" });
      app.forgetUser(owner);
    }
    await docs.update(r.id, {
      status: b.data.action === "dismiss" ? "dismissed" : "actioned",
      data: { ...r.data, resolution: { action: b.data.action, note: b.data.note, by: req.user.id, at: Date.now() } },
    });
    await audit.append({
      actorId: req.user.id,
      action: `admin.report.${b.data.action}`,
      target: owner ?? target,
      meta: { report: r.id, reason: b.data.note },
    });
    if (owner && b.data.action !== "dismiss")
      void ctx.notifications
        .notify(owner, {
          kind: "social",
          title: { ar: "قرار إشراف", en: "Moderation decision" },
          body: {
            ar: `اتُّخذ إجراء على محتواك: ${b.data.note}. لك أن تعترض من صفحة المجتمع.`,
            en: `Action was taken on your content: ${b.data.note}. You can appeal from the community page.`,
          },
          url: "/community?appeal=1",
        })
        .catch((e) => req.log.error(e));
    return { ok: true };
  });
  app.post("/appeals", write, async (req, reply) => {
    const b = z.object({ text: z.string().trim().min(5).max(2000) }).safeParse(req.body);
    if (!b.success) return bad(reply);
    await docs.create({
      collection: "report",
      ownerId: req.user.id,
      scopeId: req.user.id,
      status: "open",
      data: { target: "user", targetId: req.user.id, reason: "other", detail: b.data.text, appeal: true, copy: {} },
    });
    return reply.code(201).send({ ok: true });
  });

  // ── rooms and teams
  const outSpace = async (s: Doc, role?: SpaceRole) => ({
    id: s.id,
    ...s.data,
    createdAt: s.createdAt,
    role,
    members: await docs.count({ collection: "member", scopeId: s.id }),
  });
  /** `min`: the lowest rank inside the space that may do this */
  const inside = async (req: { user: JwtUser; params: unknown }, min: SpaceRole = "member") => {
    const s = await docs.get("space", id(req));
    const m = s && (await membership(ctx.repos, s.id, req.user.id));
    return s && m && spaceRank(m.role) >= spaceRank(min) ? { space: s, role: m.role } : undefined;
  };
  app.get("/spaces", auth, async (req) => {
    const kind = (req.query as { kind?: string }).kind;
    const mine = await docs.list({ collection: "member", ownerId: req.user.id });
    const out = await Promise.all(
      mine.map(async (m) => {
        const s = m.scopeId && (await docs.get("space", m.scopeId));
        return s && (!kind || s.data.kind === kind) ? outSpace(s, (m.data as unknown as MemberData).role) : undefined;
      }),
    );
    const l = planOf(req.user.plan).limits;
    return { spaces: out.filter(Boolean), limit: { room: l.rooms, team: l.teams } };
  });
  app.post("/spaces", write, async (req, reply) => {
    const b = spaceSchema.safeParse(req.body);
    if (!b.success) return bad(reply, b.error.issues);
    const l = planOf(req.user.plan).limits;
    const owned = await docs.list({ collection: "space", ownerId: req.user.id });
    const limit = b.data.kind === "room" ? l.rooms : l.teams;
    if (owned.filter((s) => s.data.kind === b.data.kind).length >= limit) return reply.code(403).send({ error: "PLAN_LIMIT", limit });
    const s = await docs.create({ collection: "space", ownerId: req.user.id, status: "active", data: b.data });
    await docs.create({
      collection: "member",
      ownerId: req.user.id,
      scopeId: s.id,
      key: memberKey(s.id, req.user.id),
      data: { role: "owner", joinedAt: Date.now() },
    });
    await docs.create({ collection: "spaceLog", ownerId: req.user.id, scopeId: s.id, data: { action: "created" } });
    return reply.code(201).send({ space: await outSpace(s, "owner") });
  });
  const log = (spaceId: string, userId: string, action: string, detail?: string) =>
    docs.create({ collection: "spaceLog", ownerId: userId, scopeId: spaceId, data: { action, detail } });
  app.get("/spaces/:id", auth, async (req, reply) => {
    const a = await inside(req);
    if (!a) return gone(reply);
    const seen = new Map<string, unknown>();
    const people = await docs.list({ collection: "member", scopeId: a.space.id, limit: 1000 });
    const lead = spaceRank(a.role) >= spaceRank("moderator");
    return {
      space: await outSpace(a.space, a.role),
      members: await Promise.all(
        people.map(async (m) => ({
          id: m.ownerId,
          joinedAt: (m.data as unknown as MemberData).joinedAt,
          ...((await author(m.ownerId, seen)) as object),
          spaceRole: (m.data as unknown as MemberData).role,
        })),
      ),
      invites: lead ? (await docs.list({ collection: "invite", scopeId: a.space.id })).map((i) => ({ id: i.id, ...i.data })) : [],
      log: lead
        ? await Promise.all(
            (await docs.list({ collection: "spaceLog", scopeId: a.space.id, order: "created", limit: 100 })).map(async (x) => ({
              at: x.createdAt,
              ...x.data,
              by: ((await author(x.ownerId, seen)) as { displayName: string }).displayName,
            })),
          )
        : [],
    };
  });
  app.patch("/spaces/:id", write, async (req, reply) => {
    const a = await inside(req, "manager");
    const b = spaceSchema.omit({ kind: true }).partial().extend({ archived: z.boolean().optional() }).safeParse(req.body);
    if (!b.success) return bad(reply);
    if (!a) return gone(reply);
    const sent = Object.fromEntries(Object.entries(b.data).filter(([k]) => k in (req.body as object)));
    const r = await docs.update(a.space.id, { data: { ...a.space.data, ...sent } });
    await log(a.space.id, req.user.id, "updated", Object.keys(sent).join(", "));
    return { space: await outSpace(r!.doc!, a.role) };
  });
  app.post("/spaces/:id/invites", write, async (req, reply) => {
    const a = await inside(req, "moderator");
    const b = inviteSchema.safeParse(req.body ?? {});
    if (!b.success) return bad(reply);
    if (!a) return gone(reply);
    // nobody hands out more than they have
    if (spaceRank(b.data.role) >= spaceRank(a.role)) return reply.code(403).send({ error: "FORBIDDEN" });
    const code = randomBytes(12).toString("base64url");
    const d = await docs.create({
      collection: "invite",
      ownerId: req.user.id,
      scopeId: a.space.id,
      key: sha256(code),
      data: {
        role: b.data.role,
        expiresAt: Date.now() + b.data.expiresIn * 36e5,
        maxUses: b.data.maxUses,
        uses: 0,
        hint: code.slice(0, 4),
      },
    });
    await log(a.space.id, req.user.id, "invited", b.data.role);
    // the code is shown once; only its fingerprint is stored
    return reply.code(201).send({ code, invite: { id: d.id, ...d.data } });
  });
  app.delete("/spaces/:id/invites/:invite", auth, async (req, reply) => {
    const a = await inside(req, "moderator");
    const i = a && (await docs.get("invite", id(req, "invite")));
    if (!a || i?.scopeId !== a.space.id) return gone(reply);
    await docs.remove(i.id);
    await log(a.space.id, req.user.id, "invite revoked");
    return { ok: true };
  });
  app.post("/invites/:code", { ...auth, config: { rateLimit: { max: 10, timeWindow: "1 minute" } } }, async (req, reply) => {
    for (let n = 0; n < 5; n++) {
      const i = await docs.byKey("invite", sha256(id(req, "code")));
      const v = i?.data as { role: SpaceRole; expiresAt: number; maxUses: number; uses: number } | undefined;
      if (!i || !v || v.expiresAt < Date.now() || v.uses >= v.maxUses) return reply.code(410).send({ error: "INVITE_EXPIRED" });
      const s = await docs.get("space", i.scopeId!);
      if (!s || s.data.archived) return reply.code(410).send({ error: "INVITE_EXPIRED" });
      const already = await membership(ctx.repos, s.id, req.user.id);
      if (already) return { space: await outSpace(s, already.role) };
      const used = await docs.update(i.id, { data: { ...v, uses: v.uses + 1 } }, { expect: i.version });
      if (!used?.doc) continue; // someone else used it at the same moment
      await docs
        .create({
          collection: "member",
          ownerId: req.user.id,
          scopeId: s.id,
          key: memberKey(s.id, req.user.id),
          data: { role: v.role, joinedAt: Date.now() },
        })
        .catch(() => undefined);
      await log(s.id, req.user.id, "joined", v.role);
      return { space: await outSpace(s, v.role) };
    }
    return reply.code(409).send({ error: "TRY_AGAIN" });
  });
  app.patch("/spaces/:id/members/:user", write, async (req, reply) => {
    const role = (req.body as { role?: string } | undefined)?.role as SpaceRole;
    if (!(SPACE_ROLES as readonly string[]).includes(role)) return bad(reply);
    const a = await inside(req, "manager");
    const key = a && memberKey(a.space.id, id(req, "user"));
    const m = key && (await docs.byKey("member", key));
    if (!a || !m || m.deletedAt) return gone(reply);
    const cur = (m.data as unknown as MemberData).role;
    if (role === "owner") {
      // handing over: the owner alone, and they step down to manager in the same move
      if (a.role !== "owner" || m.ownerId === req.user.id) return reply.code(403).send({ error: "FORBIDDEN" });
      const mine = (await docs.byKey("member", memberKey(a.space.id, req.user.id)))!;
      await docs.update(m.id, { data: { ...m.data, role: "owner" } });
      await docs.update(mine.id, { data: { ...mine.data, role: "manager" } });
      await docs.update(a.space.id, { ownerId: m.ownerId });
      await log(a.space.id, req.user.id, "ownership transferred");
      return { ok: true };
    }
    if (spaceRank(cur) >= spaceRank(a.role) || spaceRank(role) >= spaceRank(a.role)) return reply.code(403).send({ error: "FORBIDDEN" });
    await docs.update(m.id, { data: { ...m.data, role } });
    await log(a.space.id, req.user.id, "role changed", `${cur} → ${role}`);
    return { ok: true };
  });
  app.delete("/spaces/:id/members/:user", auth, async (req, reply) => {
    const who = id(req, "user") === "me" ? req.user.id : id(req, "user");
    const a = await inside(req);
    const m = a && (await docs.byKey("member", memberKey(a.space.id, who)));
    if (!a || !m || m.deletedAt) return gone(reply);
    const r = (m.data as unknown as MemberData).role;
    if (who === req.user.id) {
      if (r === "owner") return reply.code(409).send({ error: "TRANSFER_FIRST" });
    } else if (spaceRank(a.role) < spaceRank("moderator") || spaceRank(r) >= spaceRank(a.role))
      return reply.code(403).send({ error: "FORBIDDEN" });
    await docs.remove(m.id);
    await log(a.space.id, req.user.id, who === req.user.id ? "left" : "removed a member");
    return { ok: true };
  });

  // ── chat
  app.get("/spaces/:id/messages", auth, async (req, reply) => {
    const a = await inside(req);
    if (!a) return gone(reply);
    const before = Number((req.query as { before?: string }).before) || undefined;
    const seen = new Map<string, unknown>();
    const list = await docs.list({ collection: "message", scopeId: a.space.id, before, order: "created", limit: 60 });
    return {
      messages: await Promise.all(
        list.reverse().map(async (m) => ({
          id: m.id,
          ...m.data,
          createdAt: m.createdAt,
          mine: m.ownerId === req.user.id,
          author: await author(m.ownerId, seen),
        })),
      ),
    };
  });
  app.post("/spaces/:id/messages", write, async (req, reply) => {
    if (!mayWrite(req.user)) return reply.code(403).send({ error: "MUTED" });
    const a = await inside(req);
    const b = z.object({ body: z.string().trim().min(1).max(3000) }).safeParse(req.body);
    if (!b.success) return bad(reply);
    if (!a || a.space.data.archived) return gone(reply);
    const m = await docs.create({ collection: "message", ownerId: req.user.id, scopeId: a.space.id, status: "visible", data: b.data });
    return reply
      .code(201)
      .send({ message: { id: m.id, ...m.data, createdAt: m.createdAt, mine: true, author: await author(req.user.id, new Map()) } });
  });
  app.delete("/spaces/:id/messages/:message", auth, async (req, reply) => {
    const a = await inside(req);
    const m = a && (await docs.get("message", id(req, "message")));
    if (!a || m?.scopeId !== a.space.id || !(m.ownerId === req.user.id || spaceRank(a.role) >= spaceRank("moderator"))) return gone(reply);
    await docs.remove(m.id);
    return { ok: true };
  });

  // ── shared files
  app.get("/spaces/:id/files", auth, async (req, reply) => {
    const a = await inside(req);
    if (!a) return gone(reply);
    const seen = new Map<string, unknown>();
    return {
      files: await Promise.all(
        (await docs.list({ collection: "spaceFile", scopeId: a.space.id })).map(async (f) => ({
          id: f.id,
          ...f.data,
          createdAt: f.createdAt,
          author: await author(f.ownerId, seen),
          mine: f.ownerId === req.user.id,
        })),
      ),
    };
  });
  app.post("/spaces/:id/files", write, async (req, reply) => {
    const a = await inside(req);
    const src = await files.get(String((req.body as { file?: unknown } | undefined)?.file ?? ""));
    if (!a) return gone(reply);
    if (src?.ownerId !== req.user.id) return reply.code(400).send({ error: "FILE_NOT_FOUND" });
    // a copy that belongs to the space: the original stays private, and leaving the space later closes this one
    const f = await files.put({
      ownerId: req.user.id,
      scopeId: a.space.id,
      visibility: "private",
      mime: src.mime,
      name: src.name,
      data: src.data,
    });
    const d = await docs.create({
      collection: "spaceFile",
      ownerId: req.user.id,
      scopeId: a.space.id,
      data: { file: f.id, name: f.name, size: f.size, mime: f.mime },
    });
    return reply.code(201).send({ file: { id: d.id, ...d.data } });
  });
  app.delete("/spaces/:id/files/:file", auth, async (req, reply) => {
    const a = await inside(req);
    const f = a && (await docs.get("spaceFile", id(req, "file")));
    if (!a || f?.scopeId !== a.space.id || !(f.ownerId === req.user.id || spaceRank(a.role) >= spaceRank("moderator"))) return gone(reply);
    if (f.ownerId) await files.remove(String(f.data.file), f.ownerId);
    await docs.remove(f.id);
    return { ok: true };
  });

  // ── meetings: scheduled here, held on the link the host gives (no audio/video provider is chosen yet)
  app.get("/spaces/:id/meetings", auth, async (req, reply) => {
    const a = await inside(req);
    if (!a) return gone(reply);
    const seen = new Map<string, unknown>();
    const list = await docs.list({ collection: "meeting", scopeId: a.space.id });
    return {
      meetings: await Promise.all(
        list.map(async (m) => {
          const people = await docs.list({ collection: "attendance", scopeId: m.id });
          const mine = people.find((p) => p.ownerId === req.user.id);
          const { link, ...rest } = m.data;
          // the way in is given on joining, and only after the recording question is answered
          return {
            id: m.id,
            ...rest,
            hasLink: !!link,
            createdAt: m.createdAt,
            host: await author(m.ownerId, seen),
            mine: m.ownerId === req.user.id,
            joined: !!mine,
            attendance: people.length,
            consents: people.filter((p) => p.data.recording).length,
          };
        }),
      ),
    };
  });
  const meetingOf = async (req: { user: JwtUser; params: unknown }) => {
    const a = await inside(req);
    const m = a && (await docs.get("meeting", id(req, "meeting")));
    return a && m?.scopeId === a.space.id ? { ...a, meeting: m } : undefined;
  };
  app.post("/spaces/:id/meetings", write, async (req, reply) => {
    const a = await inside(req, "coach");
    const b = meetingSchema.safeParse(req.body);
    if (!b.success) return bad(reply, b.error.issues);
    if (!a) return gone(reply);
    const m = await docs.create({
      collection: "meeting",
      ownerId: req.user.id,
      scopeId: a.space.id,
      data: { ...b.data, status: "scheduled", summary: "" },
    });
    for (const p of await docs.list({ collection: "member", scopeId: a.space.id, limit: 500 }))
      if (p.ownerId && p.ownerId !== req.user.id)
        void ctx.notifications
          .notify(p.ownerId, {
            kind: "meeting",
            title: { ar: `اجتماع في ${String(a.space.data.name)}`, en: `Meeting in ${String(a.space.data.name)}` },
            body: { ar: b.data.title, en: b.data.title },
            url: `/community/${a.space.data.kind === "team" ? "teams" : "rooms"}?id=${a.space.id}`,
          })
          .catch((e) => req.log.error(e));
    return reply.code(201).send({ meeting: { id: m.id, ...m.data } });
  });
  app.patch("/spaces/:id/meetings/:meeting", write, async (req, reply) => {
    const x = await meetingOf(req);
    const b = meetingSchema.partial().safeParse(req.body);
    if (!b.success) return bad(reply);
    if (!x || !(x.meeting.ownerId === req.user.id || spaceRank(x.role) >= spaceRank("manager"))) return gone(reply);
    const sent = Object.fromEntries(Object.entries(b.data).filter(([k]) => k in (req.body as object)));
    const r = await docs.update(x.meeting.id, { data: { ...x.meeting.data, ...sent } });
    return { meeting: { id: x.meeting.id, ...r!.doc!.data } };
  });
  app.post("/spaces/:id/meetings/:meeting/join", write, async (req, reply) => {
    const x = await meetingOf(req);
    if (!x || x.meeting.data.status === "cancelled" || x.meeting.data.status === "ended") return gone(reply);
    const consent = (req.body as { recording?: boolean } | undefined)?.recording;
    if (x.meeting.data.recording && consent !== true) return reply.code(409).send({ error: "RECORDING_CONSENT" });
    const key = `${x.meeting.id}:${req.user.id}`;
    if (!(await docs.byKey("attendance", key)))
      await docs.create({
        collection: "attendance",
        ownerId: req.user.id,
        scopeId: x.meeting.id,
        key,
        data: { at: Date.now(), recording: consent === true },
      });
    return { link: x.meeting.data.link ?? null };
  });

  // ── team tasks
  app.get("/spaces/:id/tasks", auth, async (req, reply) => {
    const a = await inside(req);
    if (!a) return gone(reply);
    const lead = spaceRank(a.role) >= spaceRank("coach");
    const seen = new Map<string, unknown>();
    const list = (await docs.list({ collection: "teamTask", scopeId: a.space.id })).filter(
      (t) => lead || !t.data.private || t.data.assignee === req.user.id,
    );
    return {
      tasks: await Promise.all(
        list.map(async (t) => ({
          id: t.id,
          version: t.version,
          ...t.data,
          createdAt: t.createdAt,
          assigneeName: t.data.assignee
            ? ((await author(String(t.data.assignee), seen)) as { displayName: string }).displayName
            : undefined,
          mine: t.data.assignee === req.user.id,
        })),
      ),
    };
  });
  app.post("/spaces/:id/tasks", write, async (req, reply) => {
    const a = await inside(req, "coach");
    const b = teamTaskSchema.safeParse(req.body);
    if (!b.success) return bad(reply, b.error.issues);
    if (!a) return gone(reply);
    if (b.data.assignee && !(await membership(ctx.repos, a.space.id, b.data.assignee)))
      return reply.code(400).send({ error: "NOT_A_MEMBER" });
    const t = await docs.create({ collection: "teamTask", ownerId: req.user.id, scopeId: a.space.id, data: b.data });
    if (b.data.assignee && b.data.assignee !== req.user.id)
      void ctx.notifications
        .notify(b.data.assignee, {
          kind: "task",
          title: { ar: "مهمة جديدة من فريقك", en: "A new task from your team" },
          body: { ar: b.data.title, en: b.data.title },
          url: `/community/teams?id=${a.space.id}`,
        })
        .catch((e) => req.log.error(e));
    return reply.code(201).send({ task: { id: t.id, version: t.version, ...t.data } });
  });
  app.patch("/spaces/:id/tasks/:task", write, async (req, reply) => {
    const a = await inside(req);
    const t = a && (await docs.get("teamTask", id(req, "task")));
    const b = teamTaskSchema.partial().safeParse(req.body);
    if (!b.success) return bad(reply);
    if (!a || t?.scopeId !== a.space.id) return gone(reply);
    const lead = spaceRank(a.role) >= spaceRank("coach");
    const sent = Object.fromEntries(Object.entries(b.data).filter(([k]) => k in (req.body as object)));
    // the person doing the work moves its state; everything else is the coach's
    if (!lead && !(t.data.assignee === req.user.id && Object.keys(sent).every((k) => k === "status")))
      return reply.code(403).send({ error: "FORBIDDEN" });
    const r = await docs.update(t.id, { data: { ...t.data, ...sent } });
    return { task: { id: t.id, version: r!.doc!.version, ...r!.doc!.data } };
  });
  app.delete("/spaces/:id/tasks/:task", auth, async (req, reply) => {
    const a = await inside(req, "coach");
    const t = a && (await docs.get("teamTask", id(req, "task")));
    if (!a || t?.scopeId !== a.space.id) return gone(reply);
    await docs.remove(t.id);
    return { ok: true };
  });
}
