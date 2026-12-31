import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../app.js";
import { loadConfig } from "../config.js";
import { totpAt } from "../services/secrets.js";
import { createPrismaRepositories } from "../repositories/prisma.js";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DB = process.env.TEST_DATABASE_URL;
const impls = ["memory", ...(DB ? ["prisma"] : [])];
const strat = {
  direction: "both",
  all: [{ kind: "ema", period: 50, side: "with" }],
  none: [],
  exit: { stop: { type: "atr", value: 1.5 }, targetR: 2, maxBars: 60 },
};
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");

describe.each(impls)("platform (%s)", (impl) => {
  let app: Awaited<ReturnType<typeof buildApp>>;
  let close: (() => Promise<void>) | undefined;
  const mails: { to: string; text: string }[] = [];
  // responses are read by their documented shape in each assertion
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  type R = { status: number; body: any; text: string; headers: Record<string, unknown> };
  const call = async (method: string, url: string, token?: string, body?: unknown, raw?: Buffer): Promise<R> => {
    const r = await app.inject({
      method: method as "GET",
      url: `/api/v1${url}`,
      headers: {
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...(raw ? { "content-type": "application/octet-stream" } : {}),
        "user-agent": "Mozilla/5.0 (Windows NT 10.0) Chrome/120",
      },
      payload: (raw ?? body) as object,
    });
    let json: unknown;
    try {
      json = r.json();
    } catch {
      /* not JSON */
    }
    return { status: r.statusCode, body: json, text: r.body, headers: r.headers };
  };
  const join = async (name: string) =>
    (await call("POST", "/auth/register", undefined, { email: `${name}@t.test`, password: "password123", displayName: name })).body
      .token as string;
  const T: Record<string, string> = {};
  const idOf = async (t: string) => (await call("GET", "/auth/me", t)).body.user.id as string;

  beforeAll(async () => {
    const config = loadConfig({
      NODE_ENV: "test",
      JWT_SECRET: "test-secret-test-secret-123456",
      MARKET_DATA_PROVIDER: "demo",
      RATE_LIMIT_MAX: "100000",
    });
    let repos;
    if (impl === "prisma") {
      const url = `${DB}${DB!.includes("?") ? "&" : "?"}schema=tw_platform_test`;
      const pkg = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../packages/db");
      execFileSync(path.join(pkg, "node_modules/.bin/prisma"), ["migrate", "deploy"], {
        cwd: pkg,
        env: { ...process.env, DATABASE_URL: url },
        stdio: "pipe",
      });
      const p = createPrismaRepositories(url);
      await p.client.$executeRawUnsafe('TRUNCATE "User", "Doc", "AuditLog" CASCADE');
      await p.seed();
      repos = p;
      close = () => p.close();
    }
    app = await buildApp({
      config,
      repos,
      logger: false,
      senders: { push: async () => ({ ok: true }), email: async (m) => void mails.push(m) },
    });
    await app.ready();
    T.owner = await join("owner");
    for (const n of ["ali", "sara", "omar", "lina", "hadi"]) T[n] = await join(n);
  }, 120_000);
  afterAll(async () => {
    await app.close();
    await close?.();
  });

  describe("accounts and security (56, 59)", () => {
    it("the first account is the owner; a new one is a member with a number and no statistics", async () => {
      expect((await call("GET", "/auth/me", T.owner)).body.user.role).toBe("owner");
      const me = (await call("GET", "/auth/me", T.ali)).body;
      expect(me).toMatchObject({ user: { role: "user", plan: "free", status: "active" }, permissions: [] });
      expect(me.user.member).toMatch(/^TW-\d{5}$/);
      const p = (await call("GET", "/performance", T.ali)).body.performance;
      expect([p.n, p.winRate, p.net]).toEqual([0, null, null]);
    });
    it("members, coaches and developers cannot reach what is not theirs, by address", async () => {
      const [coach, dev] = [await idOf(T.lina!), await idOf(T.hadi!)];
      for (const [who, role] of [
        [coach, "coach"],
        [dev, "developer"],
      ] as const)
        expect((await call("POST", `/admin/users/${who}/action`, T.owner, { action: "role", role, reason: "test role" })).status).toBe(200);
      for (const url of ["/admin/users", "/admin/overview", "/admin/audit", "/vault", "/admin/engines"])
        expect((await call("GET", url, T.ali)).status, url).toBe(403);
      expect((await call("GET", "/admin/users", T.lina)).status).toBe(403);
      expect((await call("GET", "/admin/engines", T.lina)).status).toBe(403);
      expect((await call("GET", "/admin/content", T.lina)).status).toBe(200);
      expect((await call("GET", "/admin/engines", T.hadi)).status).toBe(200);
      expect((await call("GET", "/admin/users", T.hadi)).status).toBe(403);
      expect((await call("GET", "/vault", T.hadi)).status).toBe(403);
    });
    it("two-factor: enrol, sign in with a code once, recovery code once, turn off with the password", async () => {
      const t = await join("twofa");
      const { secret } = (await call("POST", "/account/2fa/setup", t)).body;
      expect((await call("POST", "/account/2fa/enable", t, { code: "000000" })).status).toBe(400);
      const step = Math.floor(Date.now() / 30_000);
      const on = await call("POST", "/account/2fa/enable", t, { code: totpAt(secret, step) });
      expect(on.body.recovery).toHaveLength(8);
      const login = (await call("POST", "/auth/login", undefined, { email: "twofa@t.test", password: "password123" })).body;
      expect(login.token).toBeUndefined();
      // the ticket is not a key to anything
      expect((await call("GET", "/auth/me", login.ticket)).status).toBe(401);
      expect((await call("POST", "/auth/2fa", undefined, { ticket: login.ticket, code: totpAt(secret, step) })).status, "a used code").toBe(
        401,
      );
      expect((await call("POST", "/auth/2fa", undefined, { ticket: login.ticket, code: totpAt(secret, step + 1) })).status).toBe(200);
      const code = on.body.recovery[0];
      expect((await call("POST", "/auth/2fa", undefined, { ticket: login.ticket, code })).status).toBe(200);
      expect((await call("POST", "/auth/2fa", undefined, { ticket: login.ticket, code })).status).toBe(401);
      expect((await call("POST", "/account/2fa/disable", t, { password: "no" })).status).toBe(403);
      expect((await call("POST", "/account/2fa/disable", t, { password: "password123" })).status).toBe(200);
      expect(JSON.stringify((await call("GET", "/profile", t)).body)).not.toContain(secret);
    });
    it("ending a session closes that device at once; a new password closes the others", async () => {
      const a = await join("devices");
      const b = (await call("POST", "/auth/login", undefined, { email: "devices@t.test", password: "password123" })).body.token;
      const list = (await call("GET", "/account/sessions", a)).body.sessions;
      expect(list).toHaveLength(2);
      expect(list[0].device).toBe("Chrome · Windows");
      const other = list.find((s: { current: boolean }) => !s.current);
      expect((await call("DELETE", `/account/sessions/${other.id}`, a)).status).toBe(200);
      expect((await call("GET", "/auth/me", b)).status).toBe(401);
      const c = (await call("POST", "/auth/login", undefined, { email: "devices@t.test", password: "password123" })).body.token;
      expect((await call("PUT", "/account/password", a, { current: "bad", next: "password456" })).status).toBe(403);
      expect((await call("PUT", "/account/password", a, { current: "password123", next: "password456" })).body.ended).toBe(1);
      expect([(await call("GET", "/auth/me", a)).status, (await call("GET", "/auth/me", c)).status]).toEqual([200, 401]);
      expect((await call("GET", "/account/security-log", a)).body.entries.map((e: { action: string }) => e.action)).toContain(
        "user.password.change",
      );
    });
    it("password reset by email: one hour, one use, same answer for an unknown address", async () => {
      await join("forget");
      expect((await call("POST", "/auth/forgot", undefined, { email: "nobody@t.test" })).body).toEqual({ ok: true });
      expect((await call("POST", "/auth/forgot", undefined, { email: "forget@t.test" })).body).toEqual({ ok: true });
      const token = /reset=([\w-]+)/.exec(mails.at(-1)!.text)![1];
      expect((await call("POST", "/auth/reset", undefined, { token, password: "newpass-123" })).status).toBe(200);
      expect((await call("POST", "/auth/reset", undefined, { token, password: "newpass-456" })).status).toBe(400);
      expect((await call("POST", "/auth/login", undefined, { email: "forget@t.test", password: "newpass-123" })).status).toBe(200);
    });
    it("a suspended account is out immediately, and nobody acts on themselves or on the owner", async () => {
      const t = await join("bad");
      const id = await idOf(t);
      expect(
        (await call("POST", `/admin/users/${id}/action`, T.owner, { action: "status", status: "suspended", reason: "" })).status,
        "a reason is required",
      ).toBe(400);
      await call("POST", `/admin/users/${id}/action`, T.owner, { action: "status", status: "suspended", reason: "fraud report" });
      expect((await call("GET", "/auth/me", t)).status).toBe(401);
      expect((await call("POST", "/auth/login", undefined, { email: "bad@t.test", password: "password123" })).body.error).toBe(
        "ACCOUNT_SUSPENDED",
      );
      const own = await idOf(T.owner!);
      expect((await call("POST", `/admin/users/${own}/action`, T.owner, { action: "role", role: "user", reason: "oops" })).status).toBe(
        409,
      );
      expect(
        (await call("GET", "/admin/audit", T.owner)).body.entries.some(
          (e: { action: string; meta: { reason: string } }) => e.action === "admin.user.status" && e.meta.reason === "fraud report",
        ),
      ).toBe(true);
    });
    it("public profile shows only the fields opened, and never money", async () => {
      await call("PUT", "/profile/username", T.ali, { username: "Ali.Trader" });
      expect((await call("PUT", "/profile/username", T.sara, { username: "ali.trader" })).status).toBe(409);
      await call("PATCH", "/profile", T.ali, { bio: "hello bio", country: "PS", visibility: { bio: "public" } });
      const seen = (await call("GET", "/u/ali.trader", T.sara)).body.profile;
      expect(seen.bio).toBe("hello bio");
      expect(seen.country).toBeUndefined();
      expect(JSON.stringify(seen)).not.toMatch(/@t\.test|balance|net|risk/);
      await call("PATCH", "/profile", T.ali, { visibility: { bio: "private" } });
      expect((await call("GET", "/u/ali.trader", T.sara)).body.profile.bio).toBeUndefined();
      await call("POST", "/u/ali.trader/follow", T.sara);
      expect((await call("GET", "/social", T.ali)).body.followers).toHaveLength(1);
      await call("PUT", "/profile/username", T.sara, { username: "sara" });
      await call("POST", "/u/sara/block", T.ali);
      expect((await call("GET", "/u/ali.trader", T.sara)).status).toBe(404);
      await call("DELETE", "/u/sara/block", T.ali);
    });
    it("export holds the user's data and nothing of anyone else; deletion removes it all", async () => {
      const t = await join("leaver");
      const n = (await call("POST", "/records/note", t, { data: { title: "mine-xyz" } })).body.record;
      const x = await call("GET", "/account/export", t);
      expect(x.body.note[0].data.title).toBe("mine-xyz");
      expect(x.text).not.toMatch(/passwordHash|scrypt|ali@t\.test/);
      expect((await call("POST", "/account/delete", t, { password: "wrong" })).status).toBe(403);
      expect((await call("POST", "/account/delete", t, { password: "password123" })).status).toBe(200);
      expect((await call("GET", "/auth/me", t)).status).toBe(401);
      expect(await app.ctx.repos.docs.get("rec:note", n.id)).toBeUndefined();
      expect((await call("POST", "/account/delete", T.owner, { password: "password123" })).status).toBe(409);
    });
  });

  describe("workspace records, versions and sync (05, 18, 22, 32, 33, 49)", () => {
    it("another account cannot read, change or find a record, even by its address", async () => {
      const r = (await call("POST", "/records/note", T.ali, { data: { title: "secret-plan", body: "x" } })).body.record;
      for (const m of ["GET", "DELETE"]) expect((await call(m, `/records/note/${r.id}`, T.sara)).status).toBe(404);
      expect((await call("PUT", `/records/note/${r.id}`, T.sara, { version: 1, data: { title: "hacked" } })).status).toBe(404);
      expect(JSON.stringify((await call("GET", "/search?q=secret-plan", T.sara)).body)).not.toContain("secret-plan");
      expect(JSON.stringify((await call("GET", "/search?q=secret-plan", T.ali)).body)).toContain("secret-plan");
    });
    it("two devices: the later save is a conflict that carries both sides", async () => {
      const r = (await call("POST", "/records/note", T.ali, { data: { title: "n" } })).body.record;
      expect((await call("PUT", `/records/note/${r.id}`, T.ali, { version: 1, data: { title: "phone" } })).body.record.version).toBe(2);
      const c = await call("PUT", `/records/note/${r.id}`, T.ali, { version: 1, data: { title: "laptop" } });
      expect(c.status).toBe(409);
      expect(c.body.current.data.title).toBe("phone");
    });
    it("sync brings changes and deletions since a moment", async () => {
      const r = (await call("POST", "/records/note", T.omar, { data: { title: "s1" } })).body.record;
      const { now } = (await call("GET", "/sync", T.omar)).body;
      await new Promise((f) => setTimeout(f, 5));
      await call("POST", "/records/memory", T.omar, { data: { title: "s2" } });
      await call("DELETE", `/records/note/${r.id}`, T.omar);
      const s = (await call("GET", `/sync?since=${now - 1}`, T.omar)).body;
      expect(s.changed.map((x: { data: { title: string } }) => x.data.title)).toContain("s2");
      expect(s.removed).toEqual([{ id: r.id, kind: "note" }]);
    });
    it("a strategy keeps its versions and a scenario its original", async () => {
      const s = (await call("POST", "/records/strategy", T.ali, { data: { name: "v1", rules: strat } })).body.record;
      await call("PUT", `/records/strategy/${s.id}`, T.ali, { version: 1, data: { name: "v2" } });
      const v = (await call("GET", `/records/strategy/${s.id}/versions`, T.ali)).body.versions;
      expect(v.map((x: { data: { name: string } }) => x.data.name)).toEqual(["v2", "v1"]);
      const sc = (
        await call("POST", "/records/scenario", T.ali, {
          data: { title: "x", symbol: "XAUUSD", timeframe: "1h", priceAtCreation: 2400, primary: { hypothesis: "up" } },
        })
      ).body.record;
      const bad = await call("PUT", `/records/scenario/${sc.id}`, T.ali, { version: 1, data: { ...sc.data, priceAtCreation: 2500 } });
      expect(bad.body).toMatchObject({ error: "FROZEN_FIELDS", fields: ["priceAtCreation"] });
    });
    it("a repeating task counts once per day", async () => {
      const t = (
        await call("POST", "/records/task", T.ali, {
          data: { title: "review", date: "2026-01-05", time: "09:00", tz: "Asia/Hebron", repeat: "daily" },
        })
      ).body.record;
      const log = { data: { taskId: t.id, date: "2026-01-06", status: "done" } };
      expect((await call("POST", "/records/taskLog", T.ali, log)).status).toBe(201);
      expect((await call("POST", "/records/taskLog", T.ali, log)).body.error).toBe("EXISTS");
    });
    it("files: real images only, private to their owner, and a snapshot's image is frozen", async () => {
      expect((await call("POST", "/files?name=x.png", T.ali, undefined, Buffer.from("<svg onload=alert(1)>"))).status).toBe(415);
      const f = (await call("POST", "/files?name=a/../b.png", T.ali, undefined, PNG)).body.file;
      expect(f.mime).toBe("image/png");
      expect(f.name).not.toContain("/");
      expect((await call("GET", `/files/${f.id}`, T.ali)).status).toBe(200);
      expect((await call("GET", `/files/${f.id}`, T.sara)).status).toBe(404);
      expect((await call("GET", `/files/${f.id}`)).status).toBe(404);
      const data = { symbol: "XAUUSD", timeframe: "1h", source: "demo", barTime: 1, fileId: f.id };
      expect((await call("POST", "/records/snapshot", T.sara, { data })).body.error, "someone else's file").toBe("FILE_NOT_FOUND");
      const s = (await call("POST", "/records/snapshot", T.ali, { data })).body.record;
      const g = (await call("POST", "/files?name=2.png", T.ali, undefined, PNG)).body.file;
      expect((await call("PUT", `/records/snapshot/${s.id}`, T.ali, { version: 1, data: { ...data, fileId: g.id } })).body.error).toBe(
        "FROZEN_FIELDS",
      );
    });
    it("achievements come from records, once, with their source", async () => {
      const a = (await call("GET", "/progress", T.ali)).body.achievements;
      expect(a.find((x: { id: string }) => x.id === "first-lesson").at).toBeUndefined();
      await call("POST", "/records/playbook", T.ali, { data: { title: "mine" } });
      const b = (await call("GET", "/progress", T.ali)).body.achievements.find((x: { id: string }) => x.id === "own-rules");
      expect(b.at).toBeGreaterThan(0);
      expect(b.source).toBeTruthy();
    });
  });

  describe("demo accounts and the journal (27, 28, 29, 34)", () => {
    let acc = "";
    const price = async () => (await call("GET", "/candles?symbol=BTCUSD&timeframe=1m&limit=10")).body.candles.at(-1).close as number;
    it("opens, closes a part, closes the rest: the balance and the journal agree", async () => {
      acc = (
        await call("POST", "/demo/accounts", T.ali, { name: "Lab", startBalance: 100_000, leverage: 10, costs: { commissionPerLot: 1 } })
      ).body.account.id;
      const p = await price();
      const o = await call("POST", `/demo/accounts/${acc}/orders`, T.ali, {
        symbol: "BTCUSD",
        side: "long",
        type: "market",
        lots: 0.2,
        stop: p * 0.8,
      });
      expect(o.status, o.text).toBe(201);
      const half = await call("POST", `/demo/orders/${o.body.order.id}/close`, T.ali, { lots: 0.1 });
      expect(half.body.order.status).toBe("partial");
      const full = await call("POST", `/demo/orders/${o.body.order.id}/close`, T.ali, {});
      expect(full.body.order.status).toBe("closed");
      expect(full.body.account.balance).toBeCloseTo(100_000 + full.body.order.result.net, 2);
      const t = (await call("GET", "/journal?mode=demo", T.ali)).body.trades;
      expect(t).toHaveLength(1);
      expect(t[0]).toMatchObject({ mode: "demo", status: "closed", net: full.body.order.result.net, fees: 0.4 });
      expect((await call("GET", "/journal", T.ali)).body.trades, "demo never mixes into the real list").toHaveLength(0);
      expect((await call("GET", `/demo/accounts/${acc}`, T.sara)).status).toBe(404);
      expect((await call("PATCH", `/journal/${t[0].id}`, T.ali, { exitPrice: 1 })).body.error).toBe("DEMO_TRADE");
      expect((await call("PATCH", `/journal/${t[0].id}`, T.ali, { notes: "calm", meta: { followedPlan: true } })).body.trade.notes).toBe(
        "calm",
      );
    });
    it("rejects a bad ticket with its reason and no change to the balance", async () => {
      const before = (await call("GET", `/demo/accounts/${acc}`, T.ali)).body.account.balance;
      const r = await call("POST", `/demo/accounts/${acc}/orders`, T.ali, {
        symbol: "BTCUSD",
        side: "long",
        type: "market",
        lots: 0.2,
        stop: (await price()) * 2,
      });
      expect([r.status, r.body.reason]).toEqual([422, "STOP_SIDE"]);
      expect((await call("GET", `/demo/accounts/${acc}`, T.ali)).body.account.balance).toBe(before);
    });
    it("closing twice at the same moment settles once", async () => {
      const o = (await call("POST", `/demo/accounts/${acc}/orders`, T.ali, { symbol: "BTCUSD", side: "short", type: "market", lots: 0.1 }))
        .body.order;
      const rs = await Promise.all([1, 2, 3].map(() => call("POST", `/demo/orders/${o.id}/close`, T.ali, {})));
      expect(rs.filter((r) => r.status === 200)).toHaveLength(1);
      const a = (await call("GET", `/demo/accounts/${acc}`, T.ali)).body;
      const sum = a.orders.reduce((s: number, x: { result: { net: number } }) => s + x.result.net, 0);
      expect(a.account.balance).toBeCloseTo(100_000 + sum, 2);
    });
    it("reset and delete ask for confirmation", async () => {
      expect((await call("POST", `/demo/accounts/${acc}/reset`, T.ali, {})).body.error).toBe("CONFIRM_REQUIRED");
      expect((await call("POST", `/demo/accounts/${acc}/reset`, T.ali, { confirm: "yes" })).body.account).toMatchObject({
        balance: 100_000,
        resets: 1,
      });
      expect((await call("POST", `/demo/accounts/${acc}/delete`, T.ali, { confirm: "yes" })).status).toBe(200);
      expect((await call("GET", "/journal?mode=demo", T.ali)).body.trades).toHaveLength(0);
    });
    it("a recorded trade: partial exits, costs, net, R, history, and an export that matches", async () => {
      const s = (await call("POST", "/records/strategy", T.sara, { data: { name: "gold" } })).body.record;
      const t = (
        await call("POST", "/journal", T.sara, {
          symbol: "XAUUSD",
          direction: "long",
          entry: 2400,
          stopLoss: 2390,
          size: 1,
          riskAmount: 1000,
          currency: "USD",
          openedAt: 1_767_600_000,
          reason: "=HYPERLINK(1)",
          meta: { strategyId: s.id },
        })
      ).body.trade;
      expect(t, "named after the strategy it is linked to").toMatchObject({
        status: "open",
        mode: "real",
        strategy: "gold",
        meta: { strategyVersion: 1 },
      });
      await call("PUT", `/records/strategy/${s.id}`, T.sara, { version: 1, data: { name: "gold2" } });
      const a = (await call("POST", `/journal/${t.id}/exit`, T.sara, { price: 2410, size: 0.5, fees: 5, reason: "first target" })).body
        .trade;
      expect(a.status).toBe("open");
      expect((await call("POST", `/journal/${t.id}/exit`, T.sara, { price: 2410, size: 0.6 })).status).toBe(422);
      const b = (await call("POST", `/journal/${t.id}/exit`, T.sara, { price: 2420, size: 0.5, fees: 5 })).body.trade;
      expect(b).toMatchObject({ status: "closed", exitPrice: 2415, gross: 1500, fees: 10, net: 1490, rMultiple: 1.49 });
      expect(b.meta.strategyVersion, "tied to the version it was made under").toBe(1);
      expect(b.meta.history).toHaveLength(2);
      const csv = (await call("GET", "/journal/export.csv?mode=real", T.sara)).text;
      expect(csv).toContain("1490");
      expect(csv, "no live formulas in a spreadsheet").toContain("'=HYPERLINK(1)");
      expect((await call("GET", `/journal/links/strategy/${s.id}`, T.sara)).body.trades).toHaveLength(1);
      expect((await call("GET", `/journal/links/strategy/${s.id}`, T.ali)).body.trades).toHaveLength(0);
      expect(
        (
          await call("POST", "/journal", T.ali, {
            symbol: "XAUUSD",
            direction: "long",
            entry: 1,
            stopLoss: 0.5,
            size: 1,
            openedAt: 1,
            meta: { strategyId: s.id },
          })
        ).body.error,
      ).toBe("LINK_NOT_FOUND");
    });
    it("the review tells a disciplined loss from a bad decision and names what is missing", async () => {
      const mk = async (over: object) =>
        (
          await call("POST", "/journal", T.omar, {
            symbol: "EURUSD",
            direction: "long",
            entry: 1.1,
            stopLoss: 1.09,
            size: 1,
            openedAt: 1_767_600_000,
            ...over,
          })
        ).body.trade.id;
      const good = (
        await call(
          "POST",
          `/journal/${await mk({ takeProfit: 1.13, exitPrice: 1.09, reason: "sweep and break", meta: { followedPlan: true } })}/review`,
          T.omar,
        )
      ).body.record.data;
      expect(good).toMatchObject({ result: "loss", process: 100 });
      expect(good.summary).toContain("خسارة بقرار ملتزم");
      expect(good.limits.length).toBeGreaterThan(1);
      const lucky = (
        await call(
          "POST",
          `/journal/${await mk({ takeProfit: 1.105, exitPrice: 1.13, meta: { followedPlan: false, mistakes: ["FOMO"] } })}/review`,
          T.omar,
        )
      ).body.record.data;
      expect(lucky.result).toBe("win");
      expect(lucky.process).toBeLessThan(50);
    });
  });

  describe("vault and engines (03, 07)", () => {
    it("the vault does not exist for anyone else: no list, no search, no export, no assistant", async () => {
      const v = (await call("POST", "/vault", T.owner, { title: "ZEBRA-METHOD", body: "weights 1 2 3" })).body.item;
      await call("POST", `/vault/${v.id}/status`, T.owner, { status: "approved" });
      for (const t of [T.ali, T.lina, T.hadi, undefined]) {
        for (const url of ["/search?q=zebra", "/content?q=zebra", "/posts?q=zebra"])
          expect((await call("GET", url, t)).text).not.toMatch(/zebra-method/i);
        expect((await call("GET", "/vault", t)).status).toBe(t ? 403 : 401);
      }
      expect((await call("POST", "/coach/ask", T.ali, { question: "ZEBRA-METHOD weights" })).body.answer).toBeNull();
      expect((await call("GET", "/shared-knowledge", T.lina)).body.items).toHaveLength(0);
      const id = await idOf(T.lina!);
      const { id: _i, version: _v, status: _s, createdAt: _c, updatedAt: _u, ...data } = v;
      await call("PUT", `/vault/${v.id}`, T.owner, {
        version: (await call("GET", "/vault", T.owner)).body.items[0].version,
        data: { ...data, readers: [id] },
      });
      expect((await call("GET", "/shared-knowledge", T.lina)).body.items).toHaveLength(1);
      await call("POST", `/vault/${v.id}/status`, T.owner, { status: "stopped" });
      expect((await call("GET", "/shared-knowledge", T.lina)).body.items, "stopping ends its use").toHaveLength(0);
    });
    it("stopping one engine gives a clear answer and leaves the rest running", async () => {
      expect((await call("POST", "/admin/engines/zones/test", T.hadi)).body.ok).toBe(true);
      expect((await call("POST", "/admin/engines/scanner/enabled", T.hadi, { enabled: false, reason: "test stop" })).status).toBe(403);
      await call("POST", "/admin/engines/scanner/enabled", T.owner, { enabled: false, reason: "test stop" });
      expect((await call("POST", "/scanner", undefined, { timeframes: ["1h"], rules: strat })).body).toEqual({
        error: "ENGINE_STOPPED",
        engine: "scanner",
      });
      expect((await call("GET", "/analysis?symbol=XAUUSD&timeframe=1h")).status).toBe(200);
      await call("POST", "/admin/engines/scanner/enabled", T.owner, { enabled: true, reason: "test start" });
    });
  });

  describe("markets and lab (08, 09, 19, 21, 25, 26)", () => {
    it("scanner: every row has its reason, scanning twice finds the same events", async () => {
      const body = { symbols: ["XAUUSD", "BTCUSD"], timeframes: ["1h"], rules: strat };
      const a = (await call("POST", "/scanner", undefined, body)).body;
      expect(a.rows.length).toBeGreaterThan(0);
      expect(a.rows[0].checks[0].label.ar).toBeTruthy();
      expect(new Set(a.rows.map((r: { id: string }) => r.id)).size).toBe(a.rows.length);
      const none = (
        await call("POST", "/scanner", undefined, {
          ...body,
          rules: { ...strat, all: [{ kind: "rsi", period: 14, op: "above", value: 99 }] },
        })
      ).body;
      expect(none.rows).toHaveLength(0);
    });
    it("confluence: no context timeframe is no data, not a failure", async () => {
      const r = (
        await call("POST", "/confluence", undefined, {
          symbol: "XAUUSD",
          timeframe: "1h",
          rules: { ...strat, direction: "long", all: [{ kind: "trend", frame: "context", side: "with" }] },
        })
      ).body.results[0];
      expect(r).toMatchObject({ unknown: 1, met: 0, pass: false });
    });
    it("backtest: the same request gives the same result, variants share one data set", async () => {
      const body = {
        symbol: "XAUUSD",
        timeframe: "1h",
        bars: 800,
        to: Math.floor(Date.now() / 3_600_000) * 3600 - 7200,
        variants: [
          { name: "A", rules: strat },
          { name: "B", rules: { ...strat, exit: { ...strat.exit, targetR: 1 } } },
        ],
        costs: { spread: 0.3 },
        split: 0.3,
      };
      const [a, b] = [(await call("POST", "/backtest", T.ali, body)).body, (await call("POST", "/backtest", T.ali, body)).body];
      expect(a.results).toEqual(b.results);
      expect(a.results[0].result.dataHash).toBe(a.results[1].result.dataHash);
      expect(a.results[0].result.outOfSample).toBeTruthy();
    });
    it("market map answers for every instrument, available or not", async () => {
      const m = (await call("GET", "/market-map?period=1d&correlate=XAUUSD")).body;
      expect(m.cells).toHaveLength(10);
      expect(m.cells.every((c: { available: boolean; change?: number }) => c.available === (c.change !== undefined))).toBe(true);
    });
    it("the assistant draws on its own layer and leaves the user's drawings as they were", async () => {
      await call("POST", "/drawings", T.ali, { symbol: "XAUUSD", kind: "hline", points: [{ time: 1_767_600_000, price: 100 }] });
      const before = (await call("GET", "/drawings?symbol=XAUUSD", T.ali)).body;
      const d = (await call("GET", "/ai/draw?symbol=XAUUSD&timeframe=1h", T.ali)).body;
      expect(d.steps.length).toBeGreaterThan(0);
      expect(d.notes).toHaveLength(1);
      expect((await call("GET", "/drawings?symbol=XAUUSD", T.ali)).body).toEqual(before);
    });
  });

  describe("academy (37–44)", () => {
    it("nothing is public before approval; a lesson with a test is completed by passing it, once", async () => {
      expect((await call("GET", "/content")).body.items).toHaveLength(0);
      const all = (await call("GET", "/admin/content", T.owner)).body.items;
      expect(all.length).toBeGreaterThan(50);
      const lesson = all.find((i: { draft: { kind: string } }) => i.draft.kind === "lesson");
      expect(
        (await call("POST", `/admin/content/${lesson.id}/status`, T.lina, { status: "published" })).status,
        "a coach edits but does not publish",
      ).toBe(403);
      const r = (await call("POST", "/admin/content-publish", T.owner, { ids: all.map((i: { id: string }) => i.id) })).body;
      expect(r.published).toBeGreaterThan(45);
      expect(
        r.refused.every((x: { problems: string[] }) => x.problems.includes("SOURCE")),
        "sharia drafts stay drafts",
      ).toBe(true);
      const open = (await call("GET", `/content/${lesson.id}`, T.ali)).body.item;
      expect(JSON.stringify(open.questions)).not.toMatch(/"answer"|"why"/);
      const q = lesson.draft.questions;
      const wrong = Object.fromEntries(q.map((x: { id: string; answer: number }) => [x.id, x.answer === 0 ? 1 : 0]));
      const right = Object.fromEntries(q.map((x: { id: string; answer: number }) => [x.id, x.answer]));
      expect(
        (await call("PUT", `/content/${lesson.id}/progress`, T.ali, { position: 1 })).body.progress.data.status,
        "reading is not passing",
      ).toBe("started");
      expect((await call("POST", `/content/${lesson.id}/attempt`, T.ali, { answers: wrong })).body).toMatchObject({
        score: 0,
        passed: false,
      });
      expect((await call("GET", "/coach", T.ali)).body.weak[0].id).toBe(lesson.id);
      expect((await call("POST", `/content/${lesson.id}/attempt`, T.ali, { answers: right })).body).toMatchObject({
        score: 100,
        passed: true,
      });
      await call("POST", `/content/${lesson.id}/attempt`, T.ali, { answers: right });
      expect((await call("GET", "/coach", T.ali)).body.completed).toBe(1);
      expect((await call("GET", "/content", T.sara)).body.progress).toEqual({});
      expect((await call("POST", "/records/contentProgress", T.ali, { data: {} })).status, "progress cannot be written by hand").toBe(403);
    });
    it("FVG is found in Arabic and English, and the coach answers from published content", async () => {
      const en = (await call("GET", "/content?kind=term&q=fvg")).body.items;
      const ar = (await call("GET", `/content?kind=term&q=${encodeURIComponent("فجوة القيمة")}`)).body.items;
      expect(ar.map((i: { id: string }) => i.id)).toEqual(expect.arrayContaining([en[0].id]));
      expect((await call("POST", "/coach/ask", T.ali, { question: "ما هو السبريد؟" })).body.answer).toContain("الفرق بين سعر الشراء");
    });
    it("editing a published page changes nothing for readers until it is published again", async () => {
      const it0 = (await call("GET", "/admin/content?kind=article", T.owner)).body.items;
      expect(it0).toHaveLength(0);
      const a = (await call("POST", "/admin/content", T.lina, { kind: "article", title: { ar: "مقال" }, body: { ar: "الأول" } })).body.item;
      expect((await call("GET", `/content/${a.id}`)).status).toBe(404);
      const p = (await call("POST", `/admin/content/${a.id}/status`, T.owner, { status: "published" })).body.item;
      await call("PUT", `/admin/content/${a.id}`, T.lina, { version: p.version, data: { ...p.draft, body: { ar: "الثاني", en: "" } } });
      expect((await call("GET", `/content/${a.id}`)).body.item.body.ar).toBe("الأول");
    });
    it("a coming event never shows an actual, and its reminder fires once", async () => {
      const at = Date.now() + 5 * 60_000;
      const e = (
        await call("POST", "/admin/event", T.owner, {
          title: { ar: "تضخم", en: "CPI" },
          currency: "usd",
          importance: "high",
          at,
          forecast: "3.1%",
          actual: "9%",
          source: "BLS",
        })
      ).body;
      expect(
        (await call("POST", "/admin/event", T.owner, { title: { ar: "x" }, currency: "USD", importance: "high", at })).status,
        "no source, no event",
      ).toBe(400);
      const c = (await call("GET", `/calendar?from=${at - 1000}&to=${at + 1000}`)).body.events[0];
      expect(c).toMatchObject({ actual: "", forecast: "3.1%" });
      await call("PUT", `/calendar/${e.id}/reminder`, T.ali, { minutes: 5 });
      expect(await app.ctx.reminders.run()).toBe(1);
      expect(await app.ctx.reminders.run()).toBe(0);
      const log = (await call("GET", "/reminders/log", T.ali)).body.log[0];
      expect(log.deliveries.find((d: { channel: string }) => d.channel === "push").status, "no device is not a delivery").toBe("skipped");
    });
  });

  describe("community, rooms and teams (45–47)", () => {
    it("publish, comment, save; a report reaches the moderator; a muted account cannot write", async () => {
      const p = (await call("POST", "/posts", T.ali, { channel: "qa", title: "سؤال", body: "ما معنى BOS؟" })).body.post;
      expect((await call("POST", `/posts/${p.id}/comments`, T.sara, { body: "كسر الهيكل" })).status).toBe(201);
      expect((await call("GET", `/posts/${p.id}`)).body.comments).toHaveLength(1);
      expect((await call("POST", "/reports", T.sara, { target: "post", id: p.id, reason: "profit_promise" })).status).toBe(201);
      expect((await call("POST", "/reports", T.sara, { target: "post", id: p.id, reason: "spam" })).body.already).toBe(true);
      expect((await call("GET", "/admin/reports", T.sara)).status).toBe(403);
      const r = (await call("GET", "/admin/reports", T.owner)).body.reports[0];
      expect(r.reason).toBe("profit_promise");
      expect((await call("POST", `/admin/reports/${r.id}`, T.owner, { action: "mute", note: "warned twice" })).body).toEqual({ ok: true });
      expect((await call("POST", "/posts", T.ali, { channel: "qa", body: "x" })).body.error).toBe("MUTED");
      expect((await call("POST", "/appeals", T.ali, { text: "I would like a second look" })).status).toBe(201);
      await call("POST", `/admin/reports/${r.id}`, T.owner, { action: "unmute", note: "appeal accepted" });
      expect((await call("POST", "/posts", T.ali, { channel: "qa", body: "back" })).status).toBe(201);
    });
    it("a room is closed to others; invitations expire and are counted; a recording needs consent", async () => {
      const room = (await call("POST", "/spaces", T.ali, { kind: "room", name: "غرفة الذهب" })).body.space.id;
      expect((await call("GET", `/spaces/${room}`, T.sara)).status).toBe(404);
      expect((await call("GET", `/posts?space=${room}`, T.sara)).status).toBe(404);
      const { code } = (await call("POST", `/spaces/${room}/invites`, T.ali, { maxUses: 1 })).body;
      expect((await call("POST", `/invites/${code}`, T.sara)).status).toBe(200);
      expect((await call("POST", `/invites/${code}`, T.omar)).status).toBe(410);
      await call("POST", `/spaces/${room}/messages`, T.sara, { body: "hi" });
      expect((await call("GET", `/spaces/${room}/messages`, T.ali)).body.messages).toHaveLength(1);
      expect((await call("GET", `/spaces/${room}/messages`, T.omar)).status).toBe(404);
      const m = (
        await call("POST", `/spaces/${room}/meetings`, T.ali, {
          title: "جلسة",
          at: Date.now() + 1e6,
          link: "https://meet.example/x",
          recording: true,
        })
      ).body.meeting.id;
      expect((await call("GET", `/spaces/${room}/meetings`, T.sara)).text).not.toContain("meet.example");
      expect((await call("POST", `/spaces/${room}/meetings/${m}/join`, T.sara, {})).body.error).toBe("RECORDING_CONSENT");
      expect((await call("POST", `/spaces/${room}/meetings/${m}/join`, T.sara, { recording: true })).body.link).toBe(
        "https://meet.example/x",
      );
      expect((await call("POST", `/spaces/${room}/invites`, T.sara, {})).status, "a member cannot invite").toBe(404);
    });
    it("team A cannot see team B's files even by address; ownership can be handed over", async () => {
      const a = (await call("POST", "/spaces", T.sara, { kind: "team", name: "Team A" })).body.space.id;
      const b = (await call("POST", "/spaces", T.omar, { kind: "team", name: "Team B" })).body.space.id;
      const f = (await call("POST", "/files?name=b.png", T.omar, undefined, PNG)).body.file;
      const shared = (await call("POST", `/spaces/${b}/files`, T.omar, { file: f.id })).body.file.file;
      expect((await call("GET", `/files/${shared}`, T.omar)).status).toBe(200);
      expect((await call("GET", `/files/${shared}`, T.sara)).status).toBe(404);
      expect((await call("GET", `/spaces/${b}/files`, T.sara)).status).toBe(404);
      const { code } = (await call("POST", `/spaces/${a}/invites`, T.sara, { role: "student" })).body;
      await call("POST", `/invites/${code}`, T.ali);
      const ali = await idOf(T.ali!);
      await call("POST", `/spaces/${a}/tasks`, T.sara, { title: "private work", assignee: await idOf(T.sara!), private: true });
      const mine = (await call("POST", `/spaces/${a}/tasks`, T.sara, { title: "yours", assignee: ali })).body.task.id;
      expect((await call("GET", `/spaces/${a}/tasks`, T.ali)).body.tasks.map((t: { title: string }) => t.title)).toEqual(["yours"]);
      expect((await call("PATCH", `/spaces/${a}/tasks/${mine}`, T.ali, { status: "done" })).status).toBe(200);
      expect((await call("PATCH", `/spaces/${a}/tasks/${mine}`, T.ali, { title: "x" })).status).toBe(403);
      expect((await call("DELETE", `/spaces/${a}/members/me`, T.sara)).body.error).toBe("TRANSFER_FIRST");
      expect((await call("PATCH", `/spaces/${a}/members/${ali}`, T.sara, { role: "owner" })).status).toBe(200);
      expect((await call("DELETE", `/spaces/${a}/members/me`, T.sara)).status).toBe(200);
      expect((await call("GET", `/spaces/${a}`, T.sara)).status).toBe(404);
      expect((await call("GET", `/spaces/${a}`, T.ali)).body.space.role).toBe("owner");
    });
  });

  it("plans change rights on the server and never delete (60)", async () => {
    const id = await idOf(T.omar!);
    const make = () => call("POST", "/demo/accounts", T.omar, { name: "x", startBalance: 1000 });
    expect([(await make()).status, (await make()).status, (await make()).body.error]).toEqual([201, 201, "PLAN_LIMIT"]);
    await call("POST", `/admin/users/${id}/action`, T.owner, { action: "plan", plan: "plus", reason: "trial" });
    expect((await make()).status).toBe(201);
    await call("POST", `/admin/users/${id}/action`, T.owner, { action: "plan", plan: "free", reason: "trial over" });
    expect((await call("GET", "/demo/accounts", T.omar)).body.accounts).toHaveLength(3);
    expect((await make()).body.error).toBe("PLAN_LIMIT");
    expect((await call("GET", "/plans")).body.payments).toBe(false);
  });
});
