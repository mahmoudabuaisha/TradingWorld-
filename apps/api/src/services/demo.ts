import {
  applyBar,
  cancelOrder,
  exitOrder,
  findInstrument,
  marketState,
  modifyOrder,
  orderResult,
  placeOrder,
  round,
  sessionOf,
  summarize,
  tradingSpec,
  type DemoAccount,
  type DemoOrder,
  type DemoSummary,
  type Instrument,
  type OrderInput,
  type RejectReason,
} from "@tradingworld/shared";
import type { ProviderRegistry } from "../providers/registry.js";
import type { Doc, Repositories } from "../repositories/memory.js";
import { traced } from "../ops/telemetry.js";
import { describeError } from "../providers/support/status.js";

type Typed<T> = Omit<Doc, "data"> & { data: T };
export type AccountDoc = Typed<DemoAccount>;
export type OrderDoc = Typed<DemoOrder>;
const ACC = "demoAccount";
const ORD = "demoOrder";
const asAccount = (d: Doc) => d as unknown as AccountDoc;
const asOrder = (d: Doc) => d as unknown as OrderDoc;
const LIVE = ["pending", "open", "partial"];

/**
 * Demo accounts: virtual money over the platform's own prices. There is no code path from here to any broker's order
 * endpoint. An order's version is the lock on its events: whoever writes the next version owns the event, so a stop can never
 * be applied twice.
 */
export class DemoService {
  private timer?: NodeJS.Timeout;
  private busy = false;
  readonly stats = { polls: 0, lastPollAt: 0, errors: 0 };
  /** set by the app: a fill, a stop or a target reached while nobody was looking */
  onEvent?: (userId: string, order: OrderDoc, what: { ar: string; en: string }) => void;

  constructor(
    private repos: Repositories,
    private providers: ProviderRegistry,
    private opts: { pollSeconds: number; now?: () => number; log?: (m: string) => void },
  ) {}
  private now = () => Math.floor((this.opts.now ?? Date.now)() / 1000);

  // ── prices
  async price(i: Instrument): Promise<{ price: number; at: number } | undefined> {
    const bars = await this.providers.for(i).getCandles(i, "1m", 2);
    const last = bars.at(-1);
    return last && { price: last.close, at: last.time };
  }
  /** quote → account currency from the platform's own pairs; undefined when no pair gives it */
  async rate(i: Instrument, currency: string): Promise<number | undefined> {
    if (i.quote === currency || i.base === currency) return undefined; // the engine knows these two itself
    const usd = async (c: string): Promise<number | undefined> => {
      if (c === "USD") return 1;
      const direct = findInstrument(`${c}USD`);
      if (direct) return (await this.price(direct))?.price;
      const inverse = findInstrument(`USD${c}`);
      const p = inverse && (await this.price(inverse))?.price;
      return p ? 1 / p : undefined;
    };
    const [q, a] = [await usd(i.quote), await usd(currency)];
    return q && a ? q / a : undefined;
  }

  // ── accounts
  async accounts(userId: string): Promise<AccountDoc[]> {
    return (await this.repos.docs.list({ collection: ACC, ownerId: userId, order: "created" })).map(asAccount);
  }
  async account(userId: string, id: string): Promise<AccountDoc | undefined> {
    const d = await this.repos.docs.get(ACC, id);
    return d?.ownerId === userId ? asAccount(d) : undefined;
  }
  async orders(accountId: string, status?: string[], limit = 1000): Promise<OrderDoc[]> {
    return (await this.repos.docs.list({ collection: ORD, scopeId: accountId, status, order: "created", limit })).map(asOrder);
  }
  async createAccount(
    userId: string,
    a: Pick<DemoAccount, "name" | "currency" | "startBalance" | "leverage" | "costs">,
  ): Promise<AccountDoc> {
    return asAccount(
      await this.repos.docs.create({
        collection: ACC,
        ownerId: userId,
        data: { ...a, balance: a.startBalance, resets: 0 } satisfies DemoAccount,
      }),
    );
  }
  async summary(a: AccountDoc, orders?: OrderDoc[]): Promise<DemoSummary> {
    const list = (orders ?? (await this.orders(a.id))).map((o) => o.data);
    const market = new Map<string, { price?: number; spec: ReturnType<typeof tradingSpec>; rate?: number }>();
    for (const symbol of new Set(list.filter((o) => LIVE.includes(o.status)).map((o) => o.symbol))) {
      const i = findInstrument(symbol)!;
      const p = await this.price(i).catch(() => undefined);
      market.set(symbol, { price: p?.price, spec: tradingSpec(i), rate: await this.rate(i, a.data.currency).catch(() => undefined) });
    }
    return summarize(a.data, list, (s) => market.get(s));
  }

  /** Apply `change` to the newest account and order, retrying when another event got there first. */
  private async commit(
    accountId: string,
    orderId: string,
    change: (o: DemoOrder, a: DemoAccount) => { order: DemoOrder; account: DemoAccount } | undefined,
  ): Promise<{ order: OrderDoc; account: AccountDoc } | undefined> {
    for (let attempt = 0; attempt < 5; attempt++) {
      const [ad, od] = [await this.repos.docs.get(ACC, accountId), await this.repos.docs.get(ORD, orderId)];
      if (!ad || !od) return undefined;
      const r = change(asOrder(od).data, asAccount(ad).data);
      if (!r) return undefined;
      const o = await this.repos.docs.update(od.id, { data: r.order, status: r.order.status }, { expect: od.version });
      if (!o?.doc) continue;
      const account = await this.settle(accountId);
      const order = asOrder(o.doc);
      await this.toJournal(order, account);
      return { order, account };
    }
    throw new Error("demo account is busy");
  }
  /**
   * The balance is always the starting balance plus what every order of the account came to, so it is recomputed from the
   * orders, never moved by a difference: a crash between two writes, or two events at once, cannot leave it wrong.
   */
  private async settle(accountId: string): Promise<AccountDoc> {
    for (let i = 0; i < 20; i++) {
      const d = await this.repos.docs.get(ACC, accountId);
      if (!d) throw new Error("account is gone");
      const a = asAccount(d).data;
      const orders = await this.orders(accountId, ["open", "partial", "closed", "cancelled"], 100_000);
      const balance = round(a.startBalance + orders.reduce((s, o) => s + orderResult(o.data).net, 0), 2);
      if (balance === a.balance) return asAccount(d);
      const r = await this.repos.docs.update(d.id, { data: { ...a, balance } }, { expect: d.version });
      if (r?.doc) return asAccount(r.doc);
    }
    throw new Error("demo account is busy");
  }

  // ── orders
  async place(
    userId: string,
    accountId: string,
    input: OrderInput,
  ): Promise<{ order: OrderDoc; account: AccountDoc; rejected?: RejectReason } | undefined> {
    const a = await this.account(userId, accountId);
    const i = findInstrument(input.symbol);
    if (!a || !i || a.data.archived) return undefined;
    const spec = tradingSpec(i);
    const [p, rate, live] = [
      await this.price(i).catch(() => undefined),
      await this.rate(i, a.data.currency).catch(() => undefined),
      await this.orders(a.id, LIVE),
    ];
    const s = await this.summary(a, live);
    const at = this.now();
    const r = placeOrder(a.data, a.id, { ...input, symbol: i.symbol }, spec, {
      price: p?.price ?? 0,
      at,
      usedMargin: s.usedMargin,
      equity: s.equity,
      rate,
      open: marketState(i, at * 1000).open,
    });
    const order = asOrder(
      await this.repos.docs.create({ collection: ORD, ownerId: userId, scopeId: a.id, status: r.order.status, data: r.order }),
    );
    const account = r.rejected ? a : await this.settle(a.id);
    await this.toJournal(order, account);
    return { order, account, rejected: r.rejected };
  }
  private async owned(userId: string, orderId: string): Promise<OrderDoc | undefined> {
    const d = await this.repos.docs.get(ORD, orderId);
    return d?.ownerId === userId ? asOrder(d) : undefined;
  }
  async close(userId: string, orderId: string, lots?: number): Promise<{ order: OrderDoc; account: AccountDoc } | { error: string }> {
    const o = await this.owned(userId, orderId);
    if (!o) return { error: "NOT_FOUND" };
    if (o.data.status === "pending") {
      const r = await this.commit(o.scopeId!, o.id, (order, account) =>
        order.status === "pending" ? { order: cancelOrder(order, this.now()), account } : undefined,
      );
      return r ?? { error: "STATE" };
    }
    const i = findInstrument(o.data.symbol)!;
    const spec = tradingSpec(i);
    const p = await this.price(i).catch(() => undefined);
    if (!p) return { error: "NO_PRICE" };
    if (lots !== undefined && (!(lots >= spec.minLot - 1e-9) || Math.abs(lots / spec.lotStep - Math.round(lots / spec.lotStep)) > 1e-6))
      return { error: "SIZE" };
    const a = await this.account(userId, o.scopeId!);
    const rate = a && (await this.rate(i, a.data.currency));
    const r = await this.commit(o.scopeId!, o.id, (order, account) =>
      order.status === "open" || order.status === "partial"
        ? exitOrder(order, account, spec, p.price, lots ?? order.remaining, "manual", this.now(), { rate })
        : undefined,
    );
    return r ?? { error: "STATE" };
  }
  async modify(
    userId: string,
    orderId: string,
    patch: Parameters<typeof modifyOrder>[1],
    note?: string,
  ): Promise<{ order: OrderDoc; account: AccountDoc } | { error: string }> {
    const o = await this.owned(userId, orderId);
    if (!o) return { error: "NOT_FOUND" };
    const p = await this.price(findInstrument(o.data.symbol)!).catch(() => undefined);
    if (!p) return { error: "NO_PRICE" };
    let rejected: string | undefined;
    const r = await this.commit(o.scopeId!, o.id, (order, account) => {
      const m = modifyOrder(order, patch, p.price, this.now(), note);
      rejected = m.rejected;
      return m.rejected ? undefined : { order: m.order, account };
    });
    return r ?? { error: rejected ?? "STATE" };
  }
  /** Back to the starting balance: open orders close at no result, history stays, the reset is recorded. */
  async reset(userId: string, accountId: string): Promise<AccountDoc | undefined> {
    const a = await this.account(userId, accountId);
    if (!a) return undefined;
    const at = this.now();
    for (const o of await this.orders(a.id, LIVE)) {
      const next: DemoOrder = {
        ...o.data,
        status: "cancelled",
        remaining: 0,
        closedAt: at,
        events: [...o.data.events, { at, kind: "cancelled", note: "reset" }],
      };
      const u = await this.repos.docs.update(o.id, { data: next, status: "cancelled" });
      if (u?.doc) await this.toJournal(asOrder(u.doc), a);
    }
    for (const o of await this.orders(a.id)) await this.repos.docs.update(o.id, { status: "archived" });
    for (let i = 0; i < 10; i++) {
      const cur = await this.account(userId, accountId);
      if (!cur) return undefined;
      const r = await this.repos.docs.update(
        cur.id,
        { data: { ...cur.data, balance: cur.data.startBalance, resets: cur.data.resets + 1 } },
        { expect: cur.version },
      );
      if (r?.doc) {
        await this.repos.audit.append({ actorId: userId, action: "demo.reset", target: accountId, meta: { from: cur.data.balance } });
        return asAccount(r.doc);
      }
    }
    return undefined;
  }
  async removeAccount(userId: string, accountId: string): Promise<boolean> {
    const a = await this.account(userId, accountId);
    if (!a) return false;
    for (const o of await this.repos.docs.list({ collection: ORD, scopeId: a.id, limit: 100_000 })) await this.repos.docs.remove(o.id);
    for (const t of await this.repos.journal.list(userId))
      if (t.accountId === a.id && t.mode === "demo") await this.repos.journal.remove(t.id, userId);
    await this.repos.audit.append({ actorId: userId, action: "demo.delete", target: accountId });
    return this.repos.docs.remove(a.id);
  }

  /** The journal is the one record of trades: a demo position writes itself there, marked demo, and updates itself. */
  private async toJournal(o: OrderDoc, a: AccountDoc): Promise<void> {
    const d = o.data;
    if (d.entry === undefined || !o.ownerId) return;
    const res = orderResult(d);
    const closed = d.status === "closed" || (d.status === "cancelled" && d.openedAt !== undefined);
    const patch = {
      stopLoss: d.stop ?? d.initialStop ?? d.entry,
      takeProfit: d.targets.at(-1)?.price,
      exitPrice: closed ? res.averageExit : undefined,
      closedAt: closed ? d.closedAt : undefined,
      status: d.status === "cancelled" ? ("cancelled" as const) : closed ? ("closed" as const) : ("open" as const),
      gross: d.exits.length ? res.gross : undefined,
      fees: res.fees,
      net: closed && d.exits.length ? res.net : undefined,
      rMultiple: closed && d.exits.length ? res.r : undefined,
    };
    const exits = d.exits.map((e) => ({ at: e.at, price: e.price, size: e.lots, reason: e.reason, net: e.net }));
    if (d.journalId) {
      const t = await this.repos.journal.get(d.journalId, o.ownerId);
      if (t) await this.repos.journal.update(t.id, o.ownerId, { ...patch, meta: { ...t.meta, exits } });
      return;
    }
    const strategy = d.links?.strategyId ? await this.repos.docs.get("rec:strategy", d.links.strategyId) : undefined;
    const own = strategy?.ownerId === o.ownerId ? strategy : undefined;
    const t = await this.repos.journal.create({
      userId: o.ownerId,
      symbol: d.symbol,
      direction: d.side,
      entry: d.entry,
      size: d.lots,
      riskAmount: d.riskAmount,
      openedAt: d.openedAt!,
      mode: "demo",
      accountId: a.id,
      timeframe: d.timeframe,
      currency: a.data.currency,
      reason: d.note,
      strategy: own && String(own.data.name),
      meta: {
        exits,
        targets: d.targets.map(({ price, share }) => ({ price, share })),
        session: sessionOf(d.openedAt! * 1000),
        demoOrderId: o.id,
        strategyId: d.links?.strategyId,
        strategyVersion: d.links?.strategyVersion ?? own?.version,
        setupId: d.links?.setupId,
        scenarioId: d.links?.scenarioId,
        analysisId: d.links?.analysisId,
        snapshotBefore: d.links?.snapshotId,
      },
      ...patch,
    });
    const u = await this.repos.docs.update(o.id, { data: { ...d, journalId: t.id } });
    if (u?.doc) {
      o.data = asOrder(u.doc).data;
      o.version = u.doc.version;
    }
  }

  // ── the clock: pending orders, stops and targets, whether or not anyone is watching
  async tick(): Promise<number> {
    if (this.busy) return 0;
    this.busy = true;
    let changed = 0;
    try {
      const live = (await this.repos.docs.list({ collection: ORD, status: LIVE, limit: 20_000 })).map(asOrder);
      for (const symbol of new Set(live.map((o) => o.data.symbol))) {
        const i = findInstrument(symbol);
        if (!i) continue;
        try {
          const bars = await this.providers.for(i).getCandles(i, "1m", 5);
          const spec = tradingSpec(i);
          for (const o of live.filter((x) => x.data.symbol === symbol)) changed += await this.advance(o, i, spec, bars);
        } catch (e) {
          this.stats.errors++;
          this.opts.log?.(`${symbol}: ${describeError(e)}`);
        }
      }
    } finally {
      this.busy = false;
      this.stats.polls++;
      this.stats.lastPollAt = Date.now();
    }
    return changed;
  }
  private async advance(
    o: OrderDoc,
    i: Instrument,
    spec: ReturnType<typeof tradingSpec>,
    bars: { time: number; open: number; high: number; low: number; close: number }[],
  ): Promise<number> {
    const acc = await this.repos.docs.get(ACC, o.scopeId!);
    if (!acc) return 0;
    const rate = await this.rate(i, asAccount(acc).data.currency).catch(() => undefined);
    let n = 0;
    for (const bar of bars) {
      if (!applyBar(o.data, asAccount(acc).data, spec, bar, { rate }).changed) continue;
      const before = o.data;
      const r = await this.commit(o.scopeId!, o.id, (order, account) => {
        const x = applyBar(order, account, spec, bar, { rate });
        return x.changed ? x : undefined;
      });
      if (!r) continue;
      n++;
      o.data = r.order.data;
      const e = r.order.data.events
        .slice(before.events.length)
        .find((x) => x.kind === "filled" || x.kind === "exit" || x.kind === "cancelled");
      const L = {
        filled: { ar: "نُفّذ أمرك التجريبي", en: "Your demo order was filled" },
        stop: { ar: "أُغلقت صفقتك التجريبية عند وقف الخسارة", en: "Your demo trade closed at its stop" },
        target: { ar: "بلغت صفقتك التجريبية هدفًا", en: "Your demo trade reached a target" },
        cancelled: { ar: "انتهت صلاحية أمرك التجريبي", en: "Your demo order expired" },
      };
      const text = e?.kind === "exit" ? L[e.note as "stop" | "target"] : e && L[e.kind as "filled" | "cancelled"];
      if (text) this.onEvent?.(o.ownerId!, r.order, { ar: `${o.data.symbol}: ${text.ar}.`, en: `${o.data.symbol}: ${text.en}.` });
      if (!LIVE.includes(o.data.status)) break;
    }
    return n;
  }
  start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => void traced("job demo.tick", () => this.tick()), this.opts.pollSeconds * 1000);
    this.timer.unref?.();
  }
  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
  }
}
