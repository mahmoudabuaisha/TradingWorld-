import type { FastifyInstance } from "fastify";
import { z } from "zod";
import {
  backtestRules,
  computeFeatures,
  correlation,
  directionsOf,
  drawingPlan,
  evaluateRules,
  reviewDrawings,
  searchRules,
  searchShape,
  type Candle,
} from "@tradingworld/analysis-engine";
import {
  costsSchema,
  DEFAULT_INSTRUMENTS,
  findInstrument,
  marketState,
  planOf,
  sourceSchema,
  strategyRulesSchema,
  timeframeSchema,
  TIMEFRAME_SECONDS,
  type Instrument,
  type StrategyRules,
  type Timeframe,
} from "@tradingworld/shared";
import type { AppContext } from "../context.js";
import { SourceUnavailableError } from "../providers/registry.js";

const heavy = { rateLimit: { max: 30, timeWindow: "1 minute" } };

/** Market-wide tools: scanner, confluence, heat map, backtest, pattern search, the assistant's drawing layer. All on closed bars. */
export default async function toolRoutes(app: FastifyInstance, ctx: AppContext) {
  const auth = { preHandler: app.authenticate };
  const step = (tf: Timeframe) => TIMEFRAME_SECONDS[tf];
  /** closed bars only: a condition judged on a forming bar could vanish a second later */
  const closed = (bars: Candle[], tf: Timeframe) =>
    bars.length && bars.at(-1)!.time + step(tf) > Date.now() / 1000 ? bars.slice(0, -1) : bars;
  const load = async (i: Instrument, tf: Timeframe, n: number) =>
    closed(await ctx.providers.for(i).getCandles(i, tf, Math.min(5000, n + 1)), tf);
  const context = async (i: Instrument, r: StrategyRules, tf: Timeframe, n: number) =>
    r.contextTimeframe && step(r.contextTimeframe) > step(tf)
      ? await load(i, r.contextTimeframe, Math.min(1000, Math.ceil((n * step(tf)) / step(r.contextTimeframe)) + 60)).catch(() => undefined)
      : undefined;
  const feed = (i: Instrument) => {
    const f = ctx.providers.feed(i);
    return { provider: f.provider, state: f.state, at: f.lastEventTime };
  };

  const scanSchema = z.object({
    symbols: z.array(z.string().max(20)).max(30).default([]),
    timeframes: z.array(timeframeSchema).min(1).max(4),
    rules: strategyRulesSchema,
    minMatch: z.number().int().min(1).max(12).default(1),
  });
  app.post("/scanner", { config: heavy }, async (req, reply) => {
    const b = scanSchema.safeParse(req.body);
    if (!b.success) return reply.code(400).send({ error: "VALIDATION", issues: b.error.issues });
    const list = b.data.symbols.length ? b.data.symbols.flatMap((s) => findInstrument(s) ?? []) : DEFAULT_INSTRUMENTS;
    const rows: object[] = [];
    const missing: { symbol: string; timeframe: string; reason: string }[] = [];
    for (const i of list)
      for (const tf of b.data.timeframes) {
        try {
          const bars = await load(i, tf, 500);
          if (bars.length < 100) {
            missing.push({ symbol: i.symbol, timeframe: tf, reason: "NOT_ENOUGH_BARS" });
            continue;
          }
          const f = computeFeatures(bars, tf, b.data.rules.contextTimeframe, await context(i, b.data.rules, tf, 500));
          const at = bars.length - 1;
          for (const dir of directionsOf(b.data.rules)) {
            const r = evaluateRules(f, at, b.data.rules, dir);
            if (r.met < Math.min(b.data.minMatch, r.total)) continue;
            // one id per event: the same bar and rules are the same finding on every scan
            rows.push({
              id: `${i.symbol}:${tf}:${dir}:${bars[at]!.time}`,
              symbol: i.symbol,
              timeframe: tf,
              dir,
              time: bars[at]!.time,
              price: bars[at]!.close,
              met: r.met,
              total: r.total,
              pass: r.pass,
              checks: r.checks.map(({ condition: _c, ...x }) => x),
              blockers: r.blockers.map(({ condition: _c, ...x }) => x),
              feed: feed(i),
            });
          }
        } catch (e) {
          missing.push({ symbol: i.symbol, timeframe: tf, reason: (e as Error).message.slice(0, 120) });
        }
      }
    rows.sort(
      (a, c) => (c as { met: number }).met / (c as { total: number }).total - (a as { met: number }).met / (a as { total: number }).total,
    );
    return { rows, missing, scanned: list.length * b.data.timeframes.length, generatedAt: Date.now() };
  });

  app.post("/confluence", { config: heavy }, async (req, reply) => {
    const b = z.object({ symbol: z.string().max(20), timeframe: timeframeSchema, rules: strategyRulesSchema }).safeParse(req.body);
    const i = b.success && findInstrument(b.data.symbol);
    if (!b.success || !i) return reply.code(400).send({ error: "VALIDATION" });
    const bars = await load(i, b.data.timeframe, 500);
    const f = computeFeatures(bars, b.data.timeframe, b.data.rules.contextTimeframe, await context(i, b.data.rules, b.data.timeframe, 500));
    return {
      time: bars.at(-1)?.time,
      price: bars.at(-1)?.close,
      feed: feed(i),
      results: directionsOf(b.data.rules).map((d) => {
        const r = evaluateRules(f, bars.length - 1, b.data.rules, d);
        return {
          ...r,
          conflicts: r.checks.filter((c) => c.state === "conflict").length,
          unknown: r.checks.filter((c) => c.state === "nodata").length,
        };
      }),
    };
  });

  const mapCache = new Map<string, { at: number; body: unknown }>();
  app.get("/market-map", async (req, reply) => {
    const q = z
      .object({ period: z.enum(["1h", "4h", "1d", "1w"]).default("1d"), correlate: z.string().max(20).optional() })
      .safeParse(req.query);
    if (!q.success) return reply.code(400).send({ error: "VALIDATION" });
    const key = `${q.data.period}:${q.data.correlate ?? ""}`;
    const hit = mapCache.get(key);
    if (hit && Date.now() - hit.at < 30_000) return hit.body;
    const P = { "1h": ["5m", 12], "4h": ["15m", 16], "1d": ["15m", 96], "1w": ["4h", 42] } as const;
    const [tf, n] = P[q.data.period];
    const ref = q.data.correlate ? findInstrument(q.data.correlate) : undefined;
    const refBars = ref ? await load(ref, tf, 300).catch(() => []) : [];
    const cells = await Promise.all(
      DEFAULT_INSTRUMENTS.map(async (i) => {
        const base = {
          symbol: i.symbol,
          name: i.name,
          nameAr: i.nameAr,
          assetClass: i.assetClass,
          precision: i.pricePrecision,
          market: marketState(i),
          feed: feed(i),
        };
        try {
          // the live bar prices the cell; what is measured on it uses closed bars only
          const raw = await ctx.providers.for(i).getCandles(i, tf, 301);
          const bars = closed(raw, tf);
          const last = raw.at(-1);
          const from = raw.at(-1 - n);
          if (!last || !from) return { ...base, available: false as const };
          const win = bars.slice(-n);
          const f = computeFeatures(bars, tf);
          const volume = win.reduce((s, c) => s + (c.volume ?? 0), 0);
          return {
            ...base,
            available: true as const,
            price: last.close,
            change: ((last.close - from.close) / from.close) * 100,
            /** the period's range as a percent of price */
            volatility: ((Math.max(...win.map((c) => c.high)) - Math.min(...win.map((c) => c.low))) / last.close) * 100,
            trend: f.trend[bars.length - 1],
            volume: volume > 0 ? volume : undefined,
            time: last.time,
            correlation: ref && refBars.length ? correlation(bars, refBars) : undefined,
          };
        } catch {
          return { ...base, available: false as const };
        }
      }),
    );
    const body = { period: q.data.period, timeframe: tf, cells, generatedAt: Date.now() };
    mapCache.set(key, { at: Date.now(), body });
    return body;
  });
  app.get("/correlation", async (req, reply) => {
    const q = z.object({ symbols: z.string().max(300), timeframe: timeframeSchema.default("1h") }).safeParse(req.query);
    if (!q.success) return reply.code(400).send({ error: "VALIDATION" });
    const list = q.data.symbols
      .split(",")
      .flatMap((s) => findInstrument(s) ?? [])
      .slice(0, 12);
    const bars = await Promise.all(list.map((i) => load(i, q.data.timeframe, 500).catch(() => [] as Candle[])));
    return {
      symbols: list.map((i) => i.symbol),
      timeframe: q.data.timeframe,
      matrix: bars.map((a, x) => bars.map((b, y) => (x === y ? { value: 1, n: a.length } : (correlation(a, b) ?? null)))),
    };
  });

  const testSchema = z.object({
    symbol: z.string().max(20),
    timeframe: timeframeSchema,
    bars: z.number().int().min(200).max(5000).default(2000),
    from: z.number().int().optional(),
    to: z.number().int().optional(),
    variants: z
      .array(z.object({ name: z.string().max(120), rules: strategyRulesSchema }))
      .min(1)
      .max(4),
    costs: costsSchema.default({}),
    split: z.number().min(0).max(0.9).default(0),
  });
  app.post("/backtest", { ...auth, config: heavy }, async (req, reply) => {
    const b = testSchema.safeParse(req.body);
    if (!b.success) return reply.code(400).send({ error: "VALIDATION", issues: b.error.issues });
    const i = findInstrument(b.data.symbol);
    if (!i) return reply.code(404).send({ error: "UNKNOWN_INSTRUMENT" });
    const n = Math.min(b.data.bars, planOf(req.user.plan).limits.backtestBars);
    let bars = closed(await ctx.providers.for(i).getCandles(i, b.data.timeframe, n, b.data.to), b.data.timeframe);
    if (b.data.from) bars = bars.filter((c) => c.time >= b.data.from!);
    if (bars.length < 200) return reply.code(422).send({ error: "NOT_ENOUGH_BARS", bars: bars.length });
    const t0 = performance.now();
    // every variant runs on the same candles and the same costs, or the comparison means nothing
    const results = [];
    for (const v of b.data.variants) {
      results.push({
        name: v.name,
        rules: v.rules,
        result: backtestRules(bars, b.data.timeframe, v.rules, b.data.costs, {
          split: b.data.split || undefined,
          contextCandles: await context(i, v.rules, b.data.timeframe, n),
        }),
      });
      await new Promise((r) => setImmediate(r)); // let other requests through between runs
    }
    return {
      symbol: i.symbol,
      timeframe: b.data.timeframe,
      source: ctx.providers.for(i).id,
      costs: b.data.costs,
      results,
      ms: Math.round(performance.now() - t0),
    };
  });

  app.post("/patterns/search", { ...auth, config: heavy }, async (req, reply) => {
    const b = z
      .object({
        symbol: z.string().max(20),
        timeframe: timeframeSchema,
        bars: z.number().int().min(200).max(5000).default(3000),
        from: z.number().int().optional(),
        to: z.number().int().optional(),
        rules: strategyRulesSchema.optional(),
        min: z.number().min(0.5).max(0.999).default(0.85),
        ahead: z.number().int().min(1).max(200).default(20),
      })
      .safeParse(req.body);
    if (!b.success) return reply.code(400).send({ error: "VALIDATION" });
    const i = findInstrument(b.data.symbol);
    if (!i) return reply.code(404).send({ error: "UNKNOWN_INSTRUMENT" });
    const bars = await load(i, b.data.timeframe, Math.min(b.data.bars, planOf(req.user.plan).limits.backtestBars));
    if (b.data.rules)
      return {
        matches: searchRules(bars, b.data.timeframe, b.data.rules, {
          ahead: b.data.ahead,
          contextCandles: await context(i, b.data.rules, b.data.timeframe, bars.length),
        }),
        bars: bars.length,
      };
    const shape = bars.filter((c) => c.time >= (b.data.from ?? 0) && c.time <= (b.data.to ?? 0)).map((c) => c.close);
    if (shape.length < 8 || shape.length > 200) return reply.code(422).send({ error: "SHAPE_SIZE", size: shape.length });
    return {
      shape,
      matches: searchShape(bars, b.data.timeframe, shape, {
        min: b.data.min,
        ahead: b.data.ahead,
        exclude: { from: b.data.from!, to: b.data.to! },
      }),
      bars: bars.length,
    };
  });

  /** the assistant's own layer: what it would draw and why, and its notes on the user's drawings. Nothing is saved or changed. */
  app.get("/ai/draw", async (req, reply) => {
    const q = z.object({ symbol: z.string().max(20), timeframe: timeframeSchema, source: sourceSchema.optional() }).safeParse(req.query);
    const i = q.success && findInstrument(q.data.symbol);
    if (!q.success || !i) return reply.code(400).send({ error: "VALIDATION" });
    let r;
    try {
      r = await ctx.analysis.run(i.symbol, q.data.timeframe, { source: q.data.source });
    } catch (e) {
      if (e instanceof SourceUnavailableError) return reply.code(409).send({ error: "SOURCE_UNAVAILABLE", source: e.source });
      throw e;
    }
    const me = await app.identify(req);
    const mine = me ? await ctx.repos.drawings.list(me.id, i.symbol) : [];
    const steps = drawingPlan(r, i.pricePrecision);
    return { steps, notes: reviewDrawings(r, mine, i.pricePrecision), enough: steps.length > 0, bars: r.base.bars, time: r.lastCandleTime };
  });
}
