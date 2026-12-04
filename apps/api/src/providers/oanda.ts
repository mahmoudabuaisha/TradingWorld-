import type { Candle } from "@tradingworld/analysis-engine";
import type { Instrument, PriceSide, Timeframe } from "@tradingworld/shared";
import { BrokerProvider, sidePrice, type BrokerOptions, type Tick } from "./support/broker.js";
import { describeError } from "./support/status.js";

/** OANDA v20 granularities. There is no 3-minute bar: it is built from M1. */
const GRANULARITY: Partial<Record<Timeframe, string>> = {
  "1m": "M1",
  "5m": "M5",
  "15m": "M15",
  "30m": "M30",
  "1h": "H1",
  "2h": "H2",
  "4h": "H4",
  "12h": "H12",
  "1d": "D",
  "1w": "W",
  "1M": "M",
};
const SIDE_PARAM: Record<PriceSide, "M" | "B" | "A"> = { mid: "M", bid: "B", ask: "A" };
const SIDE_FIELD: Record<PriceSide, "mid" | "bid" | "ask"> = { mid: "mid", bid: "bid", ask: "ask" };

export const OANDA_HOSTS = {
  practice: { api: "https://api-fxpractice.oanda.com", stream: "https://stream-fxpractice.oanda.com" },
  live: { api: "https://api-fxtrade.oanda.com", stream: "https://stream-fxtrade.oanda.com" },
} as const;

export interface OandaOptions extends BrokerOptions {
  token: string;
  environment?: "practice" | "live";
  /** needed for the price stream only; found with GET /v3/accounts when not given */
  accountId?: string;
  apiUrl?: string;
  streamUrl?: string;
  /** stream prices (default); off = poll the forming bar */
  stream?: boolean;
  fetchImpl?: typeof fetch;
}

export class OandaError extends Error {
  constructor(
    message: string,
    public readonly status?: number,
  ) {
    super(message);
    this.name = "OandaError";
  }
}

/** "1476732900.000000000" (Accept-Datetime-Format: UNIX) or RFC 3339 → unix seconds, fractions kept. */
export function parseOandaTime(s: string): number {
  const n = Number(s);
  const t = Number.isFinite(n) ? n : Date.parse(s) / 1000;
  if (!Number.isFinite(t)) throw new OandaError(`OANDA: bad time "${s}"`);
  return t;
}

interface OandaOhlc {
  o: string;
  h: string;
  l: string;
  c: string;
}
interface OandaCandlesJson {
  errorMessage?: string;
  candles?: { time: string; volume?: number; complete?: boolean; mid?: OandaOhlc; bid?: OandaOhlc; ask?: OandaOhlc }[];
}

/** Parses GET /v3/instruments/{instrument}/candles (ascending; the last bar may still be forming). */
export function parseOandaCandles(json: unknown, side: PriceSide = "mid"): Candle[] {
  const j = json as OandaCandlesJson;
  if (!j || typeof j !== "object") throw new OandaError("OANDA: empty response");
  if (j.errorMessage) throw new OandaError(`OANDA: ${j.errorMessage}`);
  if (!Array.isArray(j.candles)) throw new OandaError("OANDA: no candles");
  const out: Candle[] = [];
  for (const c of j.candles) {
    const p = c[SIDE_FIELD[side]];
    if (!p) continue;
    const bar = { time: Math.floor(parseOandaTime(c.time)), open: +p.o, high: +p.h, low: +p.l, close: +p.c, volume: c.volume };
    if (Number.isFinite(bar.open) && Number.isFinite(bar.close)) out.push(bar);
  }
  return out.sort((a, b) => a.time - b.time);
}

interface OandaPriceJson {
  type?: string;
  instrument?: string;
  time?: string;
  bids?: { price: string }[];
  asks?: { price: string }[];
  closeoutBid?: string;
  closeoutAsk?: string;
}

/** One line of the pricing stream → a tick, or undefined for heartbeats and anything without both sides. */
export function parseOandaPrice(line: string, side: PriceSide = "mid"): (Tick & { instrument: string }) | undefined {
  let m: OandaPriceJson;
  try {
    m = JSON.parse(line) as OandaPriceJson;
  } catch {
    return undefined;
  }
  if (m.type !== "PRICE" || !m.instrument || !m.time) return undefined;
  const bid = Number(m.bids?.[0]?.price ?? m.closeoutBid);
  const ask = Number(m.asks?.[0]?.price ?? m.closeoutAsk);
  if (!Number.isFinite(bid) || !Number.isFinite(ask)) return undefined;
  return { instrument: m.instrument, price: sidePrice(bid, ask, side), time: parseOandaTime(m.time) };
}

/**
 * The v20 pricing stream: one long HTTP response of JSON lines for every instrument in use (it is not a WebSocket).
 * Adding or dropping an instrument reopens it; a heartbeat arrives every 5 s, so 20 quiet seconds mean a dead line.
 */
class OandaStream {
  private readonly handlers = new Map<string, Set<(t: Tick) => void>>();
  private abort?: AbortController;
  private restartTimer?: NodeJS.Timeout;
  private watchdog?: NodeJS.Timeout;
  private lastLine = 0;
  private attempt = 0;
  private closed = false;

  constructor(
    private readonly open: (instruments: string[], signal: AbortSignal) => Promise<Response>,
    private readonly side: PriceSide,
    private readonly onEvent: (e: { type: "tick"; tick: Tick } | { type: "error"; message: string }) => void,
  ) {}

  subscribe(instrument: string, handler: (t: Tick) => void): () => void {
    let set = this.handlers.get(instrument);
    if (!set) {
      set = new Set();
      this.handlers.set(instrument, set);
      this.restart(50);
    }
    set.add(handler);
    return () => {
      set!.delete(handler);
      if (!set!.size && this.handlers.get(instrument) === set) {
        this.handlers.delete(instrument);
        this.restart(50);
      }
    };
  }

  private restart(delayMs: number): void {
    if (this.closed) return;
    if (this.restartTimer) clearTimeout(this.restartTimer);
    this.restartTimer = setTimeout(() => {
      this.abort?.abort();
      this.abort = undefined;
      if (this.handlers.size) void this.run();
    }, delayMs);
    this.restartTimer.unref?.();
  }

  private async run(): Promise<void> {
    const ctl = new AbortController();
    this.abort = ctl;
    try {
      const res = await this.open([...this.handlers.keys()], ctl.signal);
      if (!res.ok || !res.body) {
        const body = (await res.json().catch(() => ({}))) as { errorMessage?: string };
        throw new OandaError(`OANDA stream: ${body.errorMessage ?? `HTTP ${res.status}`}`, res.status);
      }
      this.attempt = 0;
      this.lastLine = Date.now();
      this.watchdog ??= setInterval(() => {
        if (this.abort && Date.now() - this.lastLine > 20_000) {
          this.onEvent({ type: "error", message: "OANDA stream: no heartbeat for 20 s" });
          this.restart(0);
        }
      }, 5000);
      this.watchdog.unref?.();
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let nl: number;
        while ((nl = buffer.indexOf("\n")) >= 0) {
          const line = buffer.slice(0, nl).trim();
          buffer = buffer.slice(nl + 1);
          if (line) this.handle(line);
        }
      }
      throw new OandaError("OANDA stream: closed by the server");
    } catch (e) {
      if (ctl.signal.aborted || this.closed) return;
      this.onEvent({ type: "error", message: describeError(e) });
      if (this.abort === ctl) this.restart(Math.min(30_000, 1000 * 2 ** this.attempt++));
    }
  }

  private handle(line: string): void {
    this.lastLine = Date.now();
    const p = parseOandaPrice(line, this.side);
    if (!p) return;
    this.onEvent({ type: "tick", tick: p });
    const set = this.handlers.get(p.instrument);
    if (set) for (const h of set) h(p);
  }

  close(): void {
    this.closed = true;
    if (this.restartTimer) clearTimeout(this.restartTimer);
    if (this.watchdog) clearInterval(this.watchdog);
    this.abort?.abort();
  }
}

/**
 * OANDA (v20 REST + pricing stream). Candles are OANDA's own: the trading day starts 17:00 New York and the 2/4/12-hour
 * bars count from it, which is the alignment its charts and the charting platforms that carry its feed use.
 * A practice account's token is enough for prices; see docs/03 for accounts and the data agreement.
 */
export class OandaProvider extends BrokerProvider {
  private readonly apiUrl: string;
  private readonly streamUrl: string;
  private readonly fetchImpl: typeof fetch;
  private accountId?: Promise<string>;
  private stream?: OandaStream;

  constructor(private readonly opts: OandaOptions) {
    super({ id: "oanda", derived: { "3m": "1m" }, pageSize: 5000, requestsPerSecond: 30, streaming: opts.stream !== false }, opts);
    const hosts = OANDA_HOSTS[opts.environment ?? "practice"];
    this.apiUrl = opts.apiUrl ?? hosts.api;
    this.streamUrl = opts.streamUrl ?? hosts.stream;
    this.fetchImpl = opts.fetchImpl ?? fetch;
    if (opts.accountId) this.accountId = Promise.resolve(opts.accountId);
  }

  supports(i: Instrument): boolean {
    return !!i.providerSymbols.oanda;
  }

  private headers() {
    return { Authorization: `Bearer ${this.opts.token}`, "Accept-Datetime-Format": "UNIX" };
  }

  protected async nativeBars(i: Instrument, tf: Timeframe, count: number, to?: number): Promise<Candle[]> {
    const sym = i.providerSymbols.oanda;
    const granularity = GRANULARITY[tf];
    if (!sym || !granularity) throw new OandaError(`OANDA does not support ${i.symbol} ${tf}`);
    const url = new URL(`/v3/instruments/${sym}/candles`, this.apiUrl);
    url.searchParams.set("granularity", granularity);
    url.searchParams.set("count", String(Math.min(Math.max(count, 1), 5000)));
    url.searchParams.set("price", SIDE_PARAM[this.price]);
    // the defaults, stated: the day turns at 17:00 New York; weeks are stamped with the Sunday open
    url.searchParams.set("dailyAlignment", "17");
    url.searchParams.set("alignmentTimezone", "America/New_York");
    url.searchParams.set("weeklyAlignment", "Sunday");
    if (to !== undefined) url.searchParams.set("to", String(to));
    const res = await this.fetchImpl(url, { headers: this.headers() });
    const json = (await res.json().catch(() => ({ errorMessage: `HTTP ${res.status}` }))) as OandaCandlesJson;
    if (!res.ok) throw new OandaError(`OANDA: ${json.errorMessage ?? `HTTP ${res.status}`}`, res.status);
    return parseOandaCandles(json, this.price);
  }

  /** the first account of the token: the price stream is addressed per account */
  private account(): Promise<string> {
    this.accountId ??= (async () => {
      const res = await this.fetchImpl(new URL("/v3/accounts", this.apiUrl), { headers: this.headers() });
      const json = (await res.json().catch(() => ({}))) as { accounts?: { id: string }[]; errorMessage?: string };
      const id = json.accounts?.[0]?.id;
      if (!res.ok || !id) throw new OandaError(`OANDA: ${json.errorMessage ?? "no account for this token"}`, res.status);
      return id;
    })();
    this.accountId.catch(() => (this.accountId = undefined));
    return this.accountId;
  }

  protected override ticks(i: Instrument, onTick: (t: Tick) => void): (() => void) | undefined {
    const sym = i.providerSymbols.oanda;
    if (!sym || this.opts.stream === false) return undefined;
    this.stream ??= new OandaStream(
      async (instruments, signal) => {
        const url = new URL(`/v3/accounts/${await this.account()}/pricing/stream`, this.streamUrl);
        url.searchParams.set("instruments", instruments.join(","));
        return this.fetchImpl(url, { headers: this.headers(), signal });
      },
      this.price,
      (e) => (e.type === "tick" ? this.sawTick(e.tick) : this.fail(e.message)),
    );
    return this.stream.subscribe(sym, onTick);
  }

  override close(): void {
    super.close();
    this.stream?.close();
  }
}
