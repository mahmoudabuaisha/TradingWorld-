import type { Candle } from "@tradingworld/analysis-engine";
import { TIMEFRAME_SECONDS, type Instrument, type PriceSide, type Timeframe } from "@tradingworld/shared";
import { BrokerProvider, sidePrice, type BrokerOptions, type Tick } from "./support/broker.js";
import { ReconnectingSocket } from "./support/socket.js";
import { describeError } from "./support/status.js";

/** Capital.com resolutions. 3m, 2h, 12h and 1M have none and are built from the bars below them. */
const RESOLUTION: Partial<Record<Timeframe, string>> = {
  "1m": "MINUTE",
  "5m": "MINUTE_5",
  "15m": "MINUTE_15",
  "30m": "MINUTE_30",
  "1h": "HOUR",
  "4h": "HOUR_4",
  "1d": "DAY",
  "1w": "WEEK",
};

export const CAPITALCOM_HOSTS = {
  demo: "https://demo-api-capital.backend-capital.com",
  live: "https://api-capital.backend-capital.com",
} as const;
export const CAPITALCOM_WS = "wss://api-streaming-capital.backend-capital.com/connect";

/** a session ends 10 minutes after its last use: renew a little earlier */
const SESSION_MS = 9 * 60_000;

export interface CapitalComOptions extends BrokerOptions {
  apiKey: string;
  /** the account's login (email) and the API key's own password */
  identifier: string;
  password: string;
  environment?: "demo" | "live";
  apiUrl?: string;
  wsUrl?: string;
  /** stream quotes over WebSocket (default); off = poll the forming bar */
  stream?: boolean;
  fetchImpl?: typeof fetch;
  WebSocketCtor?: typeof WebSocket;
}

export class CapitalComError extends Error {
  constructor(
    message: string,
    public readonly status?: number,
    public readonly code?: string,
  ) {
    super(message);
    this.name = "CapitalComError";
  }
}

interface CapitalPrice {
  bid?: number;
  ask?: number;
}
interface CapitalPricesJson {
  errorCode?: string;
  prices?: {
    snapshotTimeUTC: string;
    openPrice: CapitalPrice;
    highPrice: CapitalPrice;
    lowPrice: CapitalPrice;
    closePrice: CapitalPrice;
    lastTradedVolume?: number;
  }[];
}

/** "2024-01-05T14:30:00" (UTC, no zone) → unix seconds */
export function parseCapitalTime(s: string): number {
  const ms = Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(s) ? s : `${s}Z`);
  if (!Number.isFinite(ms)) throw new CapitalComError(`Capital.com: bad time "${s}"`);
  return Math.floor(ms / 1000);
}
const capitalTime = (sec: number) => new Date(sec * 1000).toISOString().slice(0, 19);

/** Parses GET /api/v1/prices/{epic}: every price comes as bid and ask, the candle takes the configured side. */
export function parseCapitalPrices(json: unknown, side: PriceSide = "mid"): Candle[] {
  const j = json as CapitalPricesJson;
  if (!j || typeof j !== "object") throw new CapitalComError("Capital.com: empty response");
  if (j.errorCode) throw new CapitalComError(`Capital.com: ${j.errorCode}`, undefined, j.errorCode);
  if (!Array.isArray(j.prices)) throw new CapitalComError("Capital.com: no prices");
  const pick = (p: CapitalPrice) => {
    const bid = Number(p?.bid);
    const ask = Number(p?.ask);
    if (Number.isFinite(bid) && Number.isFinite(ask)) return sidePrice(bid, ask, side);
    return Number.isFinite(bid) ? bid : ask;
  };
  return j.prices
    .map((p) => ({
      time: parseCapitalTime(p.snapshotTimeUTC),
      open: pick(p.openPrice),
      high: pick(p.highPrice),
      low: pick(p.lowPrice),
      close: pick(p.closePrice),
      volume: p.lastTradedVolume,
    }))
    .filter((c) => Number.isFinite(c.open) && Number.isFinite(c.close))
    .sort((a, b) => a.time - b.time);
}

interface Tokens {
  cst: string;
  securityToken: string;
  usedAt: number;
}

/** The login the REST calls and the WebSocket share: POST /session returns the two tokens in response headers. */
class CapitalSession {
  private tokens?: Tokens;
  private inflight?: Promise<Tokens>;

  constructor(
    private readonly apiUrl: string,
    private readonly opts: CapitalComOptions,
    private readonly fetchImpl: typeof fetch,
    private readonly now: () => number,
  ) {}

  get(force = false): Promise<Tokens> {
    if (!force && this.tokens && this.now() - this.tokens.usedAt < SESSION_MS) return Promise.resolve(this.tokens);
    this.inflight ??= this.login().finally(() => (this.inflight = undefined));
    return this.inflight;
  }

  touch(): void {
    if (this.tokens) this.tokens.usedAt = this.now();
  }

  private async login(): Promise<Tokens> {
    const res = await this.fetchImpl(new URL("/api/v1/session", this.apiUrl), {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-CAP-API-KEY": this.opts.apiKey },
      body: JSON.stringify({ identifier: this.opts.identifier, password: this.opts.password, encryptedPassword: false }),
    });
    const cst = res.headers.get("CST");
    const securityToken = res.headers.get("X-SECURITY-TOKEN");
    if (!res.ok || !cst || !securityToken) {
      const body = (await res.json().catch(() => ({}))) as { errorCode?: string };
      throw new CapitalComError(`Capital.com login: ${body.errorCode ?? `HTTP ${res.status}`}`, res.status, body.errorCode);
    }
    this.tokens = { cst, securityToken, usedAt: this.now() };
    return this.tokens;
  }
}

interface CapitalStreamMessage {
  status?: string;
  destination?: string;
  payload?: { epic?: string; bid?: number; ofr?: number; timestamp?: number; errorCode?: string };
}

/** A `quote` message of the streaming API → a tick; anything else → undefined. */
export function parseCapitalQuote(raw: string, side: PriceSide = "mid"): (Tick & { epic: string }) | undefined {
  let m: CapitalStreamMessage;
  try {
    m = JSON.parse(raw) as CapitalStreamMessage;
  } catch {
    return undefined;
  }
  const p = m.payload;
  if (m.destination !== "quote" || !p?.epic) return undefined;
  const bid = Number(p.bid);
  const ask = Number(p.ofr);
  const ts = Number(p.timestamp);
  if (!Number.isFinite(bid) || !Number.isFinite(ask) || !Number.isFinite(ts)) return undefined;
  return { epic: p.epic, price: sidePrice(bid, ask, side), time: ts / 1000 };
}

/** One WebSocket for every epic in use (the API allows 40); it must be pinged at least every 10 minutes. */
class CapitalStream {
  private readonly sock: ReconnectingSocket;
  private readonly handlers = new Map<string, Set<(t: Tick) => void>>();
  private readonly keepalive: NodeJS.Timeout;
  private seq = 0;

  constructor(
    url: string,
    Ctor: typeof WebSocket | undefined,
    private readonly session: CapitalSession,
    private readonly side: PriceSide,
    private readonly onEvent: (e: { type: "tick"; tick: Tick } | { type: "error"; message: string }) => void,
  ) {
    this.sock = new ReconnectingSocket(
      url,
      {
        onOpen: () => void this.send("marketData.subscribe", [...this.handlers.keys()]),
        onMessage: (raw) => this.handle(raw),
        onClose: (reason) => this.onEvent({ type: "error", message: `Capital.com stream ${reason}` }),
      },
      { WebSocketCtor: Ctor },
    );
    this.sock.open();
    this.keepalive = setInterval(() => void this.send("ping"), 5 * 60_000);
    this.keepalive.unref?.();
  }

  /** every frame carries the session tokens */
  private async send(destination: string, epics?: string[], fresh = false): Promise<void> {
    if (epics && !epics.length) return;
    try {
      const t = await this.session.get(fresh);
      this.session.touch();
      this.sock.send({
        destination,
        correlationId: String(++this.seq),
        cst: t.cst,
        securityToken: t.securityToken,
        ...(epics ? { payload: { epics } } : {}),
      });
    } catch (e) {
      this.onEvent({ type: "error", message: describeError(e) });
    }
  }

  subscribe(epic: string, handler: (t: Tick) => void): () => void {
    let set = this.handlers.get(epic);
    if (!set) {
      set = new Set();
      this.handlers.set(epic, set);
      if (this.sock.connected) void this.send("marketData.subscribe", [epic]);
    }
    set.add(handler);
    return () => {
      set!.delete(handler);
      if (!set!.size && this.handlers.get(epic) === set) {
        this.handlers.delete(epic);
        if (this.sock.connected) void this.send("marketData.unsubscribe", [epic]);
      }
    };
  }

  private handle(raw: string): void {
    const q = parseCapitalQuote(raw, this.side);
    if (q) {
      this.onEvent({ type: "tick", tick: q });
      const set = this.handlers.get(q.epic);
      if (set) for (const h of set) h(q);
      return;
    }
    let m: CapitalStreamMessage;
    try {
      m = JSON.parse(raw) as CapitalStreamMessage;
    } catch {
      return;
    }
    if (m.status && m.status !== "OK") {
      const code = m.payload?.errorCode ?? m.status;
      this.onEvent({ type: "error", message: `Capital.com stream: ${code}` });
      // an expired session: log in again and subscribe again with the new tokens
      if (/session|token/i.test(code)) void this.send("marketData.subscribe", [...this.handlers.keys()], true);
    }
  }

  close(): void {
    clearInterval(this.keepalive);
    this.sock.close();
  }
}

/**
 * Capital.com (open API: REST prices + WebSocket quotes). Gold is the epic GOLD. The same prices are served to demo
 * and live accounts; an API key is made under Settings → API integrations. See docs/03.
 */
export class CapitalComProvider extends BrokerProvider {
  private readonly apiUrl: string;
  private readonly fetchImpl: typeof fetch;
  private readonly session: CapitalSession;
  private stream?: CapitalStream;

  constructor(private readonly opts: CapitalComOptions) {
    super(
      {
        id: "capitalcom",
        derived: { "3m": "1m", "2h": "1h", "12h": "1h", "1M": "1d" },
        pageSize: 1000,
        requestsPerSecond: 8,
        streaming: opts.stream !== false,
      },
      opts,
    );
    this.apiUrl = opts.apiUrl ?? CAPITALCOM_HOSTS[opts.environment ?? "demo"];
    this.fetchImpl = opts.fetchImpl ?? fetch;
    this.session = new CapitalSession(this.apiUrl, opts, this.fetchImpl, this.now);
  }

  supports(i: Instrument): boolean {
    return !!i.providerSymbols.capitalcom;
  }

  /** GET with the session tokens; an expired session is renewed once. A range with no bars answers 404: that is "none". */
  private async prices(epic: string, params: Record<string, string>): Promise<Candle[]> {
    const url = new URL(`/api/v1/prices/${encodeURIComponent(epic)}`, this.apiUrl);
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
    for (let attempt = 0; ; attempt++) {
      const t = await this.session.get(attempt > 0);
      const res = await this.fetchImpl(url, { headers: { "X-SECURITY-TOKEN": t.securityToken, CST: t.cst } });
      if (res.status === 401 && attempt === 0) continue;
      const json = (await res.json().catch(() => ({ errorCode: `HTTP ${res.status}` }))) as CapitalPricesJson;
      if (res.status === 404 || /not-?found/i.test(json.errorCode ?? "")) return [];
      if (!res.ok) throw new CapitalComError(`Capital.com: ${json.errorCode ?? `HTTP ${res.status}`}`, res.status, json.errorCode);
      this.session.touch();
      return parseCapitalPrices(json, this.price);
    }
  }

  protected async nativeBars(i: Instrument, tf: Timeframe, count: number, to?: number): Promise<Candle[]> {
    const epic = i.providerSymbols.capitalcom;
    const resolution = RESOLUTION[tf];
    if (!epic || !resolution) throw new CapitalComError(`Capital.com does not support ${i.symbol} ${tf}`);
    const max = Math.min(Math.max(count, 1), 1000);
    if (to === undefined) return this.prices(epic, { resolution, max: String(max) });
    // history is asked for by date range: windows of exactly `max` bars, walking back over closed hours
    const step = TIMEFRAME_SECONDS[tf];
    const out: Candle[] = [];
    let end = to;
    for (let empty = 0, window = 0; out.length < max && empty < 4 && window < 12; window++) {
      const from = end - max * step;
      const batch = (await this.prices(epic, { resolution, max: String(max), from: capitalTime(from), to: capitalTime(end - 1) })).filter(
        (c) => c.time < end,
      );
      if (batch.length) {
        out.unshift(...batch);
        empty = 0;
      } else empty++;
      end = from;
    }
    return out.slice(-max);
  }

  protected override ticks(i: Instrument, onTick: (t: Tick) => void): (() => void) | undefined {
    const epic = i.providerSymbols.capitalcom;
    if (!epic || this.opts.stream === false) return undefined;
    this.stream ??= new CapitalStream(this.opts.wsUrl ?? CAPITALCOM_WS, this.opts.WebSocketCtor, this.session, this.price, (e) =>
      e.type === "tick" ? this.sawTick(e.tick) : this.fail(e.message),
    );
    return this.stream.subscribe(epic, onTick);
  }

  override close(): void {
    super.close();
    this.stream?.close();
  }
}
