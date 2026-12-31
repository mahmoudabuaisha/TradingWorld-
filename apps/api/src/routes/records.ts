import type { FastifyInstance } from "fastify";
import { z } from "zod";
import {
  isRecordKind,
  planOf,
  RECORD_KINDS,
  RECORD_META,
  recordSchemas,
  type RecordKind,
  type WorkspaceRecord,
} from "@tradingworld/shared";
import type { AppContext } from "../context.js";
import { KeyTakenError, type Doc } from "../repositories/memory.js";

const COLLECTION = (k: RecordKind) => `rec:${k}`;
export const recordCollections = RECORD_KINDS.map(COLLECTION);
export const toRecord = (d: Doc): WorkspaceRecord => ({
  id: d.id,
  kind: d.collection.slice(4) as RecordKind,
  version: d.version,
  data: d.data,
  createdAt: d.createdAt,
  updatedAt: d.updatedAt,
});
const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/**
 * The workspace: every personal item of every section goes through these five calls. A write names the version it was
 * based on; if another device saved in between, nothing is overwritten and the answer carries both sides (409 CONFLICT).
 */
export default async function recordRoutes(app: FastifyInstance, ctx: AppContext) {
  const { docs } = ctx.repos;
  const auth = { preHandler: app.authenticate };
  const kindOf = (req: { params: unknown }) => {
    const k = (req.params as { kind: string }).kind;
    return isRecordKind(k) ? k : undefined;
  };
  /** a file named in a record must be the author's own */
  const filesOk = async (data: Record<string, unknown>, userId: string) => {
    const ids = [data.fileId, ...((data.files as unknown[]) ?? [])].filter((x): x is string => typeof x === "string");
    for (const id of ids) if ((await ctx.repos.files.info(id))?.ownerId !== userId) return false;
    return true;
  };

  app.get("/records", auth, async (req) => {
    const list = await Promise.all(
      RECORD_KINDS.map(async (k) => [k, await docs.count({ collection: COLLECTION(k), ownerId: req.user.id })] as const),
    );
    return { counts: Object.fromEntries(list), limit: planOf(req.user.plan).limits.records };
  });

  /** what changed since a moment, over every kind: how another device catches up. Deleted items come as marks. */
  app.get("/sync", auth, async (req, reply) => {
    const q = z.object({ since: z.coerce.number().int().min(0).default(0) }).safeParse(req.query);
    if (!q.success) return reply.code(400).send({ error: "VALIDATION" });
    const now = Date.now();
    const rows = await docs.list({ collection: recordCollections, ownerId: req.user.id, since: q.data.since, limit: 2000 });
    return {
      now,
      more: rows.length === 2000,
      changed: rows.filter((d) => !d.deletedAt).map(toRecord),
      removed: rows.filter((d) => d.deletedAt).map((d) => ({ id: d.id, kind: d.collection.slice(4) })),
    };
  });

  app.get("/records/:kind", auth, async (req, reply) => {
    const kind = kindOf(req);
    if (!kind) return reply.code(404).send({ error: "UNKNOWN_KIND" });
    const q = z
      .object({ limit: z.coerce.number().int().min(1).max(2000).default(500), q: z.string().trim().max(100).optional() })
      .safeParse(req.query);
    if (!q.success) return reply.code(400).send({ error: "VALIDATION" });
    const rows = await docs.list({ collection: COLLECTION(kind), ownerId: req.user.id, limit: q.data.limit, text: q.data.q || undefined });
    return { records: rows.map(toRecord) };
  });

  app.get("/records/:kind/:id", auth, async (req, reply) => {
    const kind = kindOf(req);
    const d = kind && (await docs.get(COLLECTION(kind), (req.params as { id: string }).id));
    // someone else's record answers exactly like one that does not exist
    if (!d || d.ownerId !== req.user.id) return reply.code(404).send({ error: "NOT_FOUND" });
    return { record: toRecord(d) };
  });

  app.get("/records/:kind/:id/versions", auth, async (req, reply) => {
    const kind = kindOf(req);
    const d = kind && (await docs.get(COLLECTION(kind), (req.params as { id: string }).id));
    if (!d || d.ownerId !== req.user.id) return reply.code(404).send({ error: "NOT_FOUND" });
    return { versions: (await docs.versions(d.id)).map(({ actorId: _a, ...v }) => v) };
  });

  app.post("/records/:kind", auth, async (req, reply) => {
    const kind = kindOf(req);
    if (!kind) return reply.code(404).send({ error: "UNKNOWN_KIND" });
    const meta = RECORD_META[kind];
    if (meta.serverOnly) return reply.code(403).send({ error: "SERVER_ONLY" });
    const body = recordSchemas[kind].safeParse((req.body as { data?: unknown } | undefined)?.data);
    if (!body.success) return reply.code(400).send({ error: "VALIDATION", issues: body.error.issues });
    const data = body.data as Record<string, unknown>;
    if (!(await filesOk(data, req.user.id))) return reply.code(400).send({ error: "FILE_NOT_FOUND" });
    const limit = planOf(req.user.plan).limits.records;
    if ((await docs.count({ collection: COLLECTION(kind), ownerId: req.user.id })) >= limit)
      return reply.code(403).send({ error: "PLAN_LIMIT", limit });
    const key = meta.key ? `${req.user.id}:${meta.key(data)}` : undefined;
    try {
      const d = await docs.create({ collection: COLLECTION(kind), ownerId: req.user.id, key, data, keep: meta.versioned });
      return reply.code(201).send({ record: toRecord(d) });
    } catch (e) {
      if (!(e instanceof KeyTakenError)) throw e;
      const existing = await docs.byKey(COLLECTION(kind), key!);
      return reply.code(409).send({ error: "EXISTS", record: existing && toRecord(existing) });
    }
  });

  app.put("/records/:kind/:id", auth, async (req, reply) => {
    const kind = kindOf(req);
    if (!kind) return reply.code(404).send({ error: "UNKNOWN_KIND" });
    const meta = RECORD_META[kind];
    if (meta.serverOnly) return reply.code(403).send({ error: "SERVER_ONLY" });
    const { version, data: raw } = (req.body ?? {}) as { version?: unknown; data?: unknown };
    const body = recordSchemas[kind].safeParse(raw);
    if (!body.success || !Number.isInteger(version)) return reply.code(400).send({ error: "VALIDATION", issues: body.error?.issues });
    const cur = await docs.get(COLLECTION(kind), (req.params as { id: string }).id);
    if (!cur || cur.ownerId !== req.user.id) return reply.code(404).send({ error: "NOT_FOUND" });
    const data = body.data as Record<string, unknown>;
    const frozen = (meta.frozen ?? []).filter((f) => !same(cur.data[f], data[f]));
    if (frozen.length) return reply.code(409).send({ error: "FROZEN_FIELDS", fields: frozen });
    if (meta.key && meta.key(cur.data) !== meta.key(data)) return reply.code(409).send({ error: "FROZEN_FIELDS", fields: ["key"] });
    if (!(await filesOk(data, req.user.id))) return reply.code(400).send({ error: "FILE_NOT_FOUND" });
    const r = await docs.update(cur.id, { data }, { expect: version as number, keep: meta.versioned, actorId: req.user.id });
    if (!r) return reply.code(404).send({ error: "NOT_FOUND" });
    if (r.conflict) return reply.code(409).send({ error: "CONFLICT", current: toRecord(r.conflict) });
    return { record: toRecord(r.doc) };
  });

  app.delete("/records/:kind/:id", auth, async (req, reply) => {
    const kind = kindOf(req);
    const d = kind && (await docs.get(COLLECTION(kind), (req.params as { id: string }).id));
    if (!d || d.ownerId !== req.user.id) return reply.code(404).send({ error: "NOT_FOUND" });
    await docs.remove(d.id);
    return { ok: true };
  });
}
