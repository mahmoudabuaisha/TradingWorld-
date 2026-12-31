import type { FastifyInstance } from "fastify";
import { planOf } from "@tradingworld/shared";
import type { AppContext } from "../context.js";
import { spaceAccess } from "../services/spaces.js";

export const MAX_FILE = 4 * 1024 * 1024;
/** What a file really is, from its first bytes. The name and the declared type are not believed. SVG and HTML are not accepted. */
export function sniff(b: Uint8Array): string | undefined {
  const h = (...x: number[]) => x.every((v, i) => b[i] === v);
  if (h(0x89, 0x50, 0x4e, 0x47)) return "image/png";
  if (h(0xff, 0xd8, 0xff)) return "image/jpeg";
  if (h(0x47, 0x49, 0x46, 0x38)) return "image/gif";
  if (h(0x52, 0x49, 0x46, 0x46) && String.fromCharCode(...b.subarray(8, 12)) === "WEBP") return "image/webp";
  if (h(0x25, 0x50, 0x44, 0x46)) return "application/pdf";
  return undefined;
}

/** Images and PDFs of the workspace, kept in the database with everything else (and so in its encrypted backups). */
export default async function fileRoutes(app: FastifyInstance, ctx: AppContext) {
  app.addContentTypeParser("application/octet-stream", { parseAs: "buffer", bodyLimit: MAX_FILE }, (_req, body, done) => done(null, body));

  app.post(
    "/files",
    { preHandler: app.authenticate, bodyLimit: MAX_FILE, config: { rateLimit: { max: 60, timeWindow: "1 minute" } } },
    async (req, reply) => {
      const body = req.body;
      if (!Buffer.isBuffer(body) || !body.length) return reply.code(400).send({ error: "VALIDATION" });
      const mime = sniff(body);
      if (!mime) return reply.code(415).send({ error: "UNSUPPORTED_FILE" });
      const limit = planOf(req.user.plan).limits.filesMb * 1024 * 1024;
      if ((await ctx.repos.files.usage(req.user.id)) + body.length > limit) return reply.code(403).send({ error: "PLAN_LIMIT", limit });
      const q = req.query as { name?: string };
      // control characters and path parts have no place in a file name
      const name = (q.name ?? "file").replace(/[^\p{L}\p{N} ._()-]+/gu, "_").slice(0, 120) || "file";
      const file = await ctx.repos.files.put({ ownerId: req.user.id, visibility: "private", mime, name, data: body });
      return reply.code(201).send({ file });
    },
  );

  app.get("/files", { preHandler: app.authenticate }, async (req) => ({
    files: await ctx.repos.files.list(req.user.id),
    used: await ctx.repos.files.usage(req.user.id),
    limit: planOf(req.user.plan).limits.filesMb * 1024 * 1024,
  }));

  app.get("/files/:id", async (req, reply) => {
    const id = (req.params as { id: string }).id;
    const info = await ctx.repos.files.info(id);
    if (!info) return reply.code(404).send({ error: "NOT_FOUND" });
    if (info.visibility !== "public") {
      const me = await app.identify(req);
      const mine = me && info.ownerId === me.id;
      if (!mine && !(me && info.scopeId && (await spaceAccess(ctx.repos, info.scopeId, me))))
        return reply.code(404).send({ error: "NOT_FOUND" });
    }
    const f = await ctx.repos.files.get(id);
    if (!f) return reply.code(404).send({ error: "NOT_FOUND" });
    return reply
      .header("content-type", f.mime)
      .header("cache-control", f.visibility === "public" ? "public, max-age=3600" : "private, max-age=3600")
      .header(
        "content-disposition",
        `${f.mime === "application/pdf" ? "attachment" : "inline"}; filename*=UTF-8''${encodeURIComponent(f.name)}`,
      )
      .header("content-security-policy", "default-src 'none'; sandbox")
      .header("x-content-type-options", "nosniff")
      .header("cross-origin-resource-policy", "cross-origin")
      .send(Buffer.from(f.data));
  });

  app.delete("/files/:id", { preHandler: app.authenticate }, async (req, reply) =>
    (await ctx.repos.files.remove((req.params as { id: string }).id, req.user.id))
      ? { ok: true }
      : reply.code(404).send({ error: "NOT_FOUND" }),
  );
}
