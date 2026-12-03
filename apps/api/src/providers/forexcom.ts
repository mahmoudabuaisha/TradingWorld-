import type { Candle } from "@tradingworld/analysis-engine";
import type { Instrument, PriceSide, Timeframe } from "@tradingworld/shared";
import { BrokerProvider, type BrokerOptions } from "./support/broker.js";

/** FOREX.com bar history: an interval and a span. 12h and 1M are built from the hourly and daily bars. */
const INTERVAL: Partial<Record<Timeframe, { interval: "MINUTE" | "HOUR" | "DAY" | "WEEK"; span: number }>> = {
  "1m": { interval: "MINUTE", span: 1 },
  "3m": { interval: "MINUTE", span: 3 },
  "5m": { interval: "MINUTE", span: 5 },
  "15m": { interval: "MINUTE", span: 15 },
  "30m": { interval: "MINUTE", span: 30 },
  "1h": { interval: "HOUR", span: 1 },
  "2h": { interval: "HOUR", span: 2 },
  "4h": { interval: "HOUR", span: 4 },
  "1d": { interval: "DAY", span: 1 },
  "1w": { interval: "WEEK", span: 1 },
};
const SIDE_PARAM: Record<PriceSide, string> = { mid: "MID", bid: "BID", ask: "ASK" };

export const FOREXCOM_API = "https://ciapi.cityindex.com/TradingAPI";

export interface ForexComOptions extends BrokerOptions {
  username: string;
  password: string;
  appKey: string;
  apiUrl?: string;
  /** market ids by platform symbol, for when the name search is not wanted: { XAUUSD: "401484392" } */
  marketIds?: Record<string, string>;
  fetchImpl?: typeof fetch;
}

export class ForexComError extends Error {
  constructor(
    message: string,
    public readonly status?: number,
  ) {
    super(message);
    this.name = "ForexComError";
  }
}

interface PriceBarJson {
  BarDate: string;
  Open: number;
  High: number;
  Low: number;
  Close: number;
}
interface BarHistoryJson {
  PriceBars?: PriceBarJson[] | null;
  PartialPriceBar?: PriceBarJson | null;
  ErrorMessage?: string;
}

/** "/Date(1732075200000)/" (WCF JSON date, UTC milliseconds) → unix seconds */
export function parseForexComDate(s: string): number {
  const m = /-?\d+/.exec(s);
  const ms = m ? Number(m[0]) : NaN;
  if (!Number.isFinite(ms)) throw new ForexComError(`FOREX.com: bad date "${s}"`);
  return Math.floor(ms / 1000);
}

/** Parses a bar history answer: finished bars in PriceBars, the forming one in PartialPriceBar. */
export function parseBarHistory(json: unknown): Candle[] {
  const j = json as BarHistoryJson;
  if (!j || typeof j !== "object") throw new ForexComError("FOREX.com: empty response");
  if (j.ErrorMessage) throw new ForexComError(`FOREX.com: ${j.ErrorMessage}`);
  const rows = [...(j.PriceBars ?? [])];
  if (j.PartialPriceBar) rows.push(j.PartialPriceBar);
  const byTime = new Map<number, Candle>();
  for (const b of rows) {
    const bar = { time: parseForexComDate(b.BarDate), open: +b.Open, high: +b.High, low: +b.Low, close: +b.Close };
    if (Number.isFinite(bar.open) && Number.isFinite(bar.close)) byTime.set(bar.time, bar);
  }
  return [...byTime.values()].sort((a, b) => a.time - b.time);
}

/**
 * FOREX.com (StoneX / GAIN Capital REST API). A session is opened with the account's user name, password and the
 * AppKey FOREX.com issues on request; gold is the market named XAU/USD. Prices are re-read every few seconds: its
 * stream speaks Lightstreamer, which this adapter does not (docs/03).
 */
export class ForexComProvider extends BrokerProvider {
  private readonly apiUrl: string;
  private readonly fetchImpl: typeof fetch;
  private session?: Promise<string>;
  private readonly markets = new Map<string, Promise<string>>();

  constructor(private readonly opts: ForexComOptions) {
    super({ id: "forexcom", derived: { "12h": "1h", "1M": "1d" }, pageSize: 3900, requestsPerSecond: 5, streaming: false }, opts);
    this.apiUrl = (opts.apiUrl ?? FOREXCOM_API).replace(/\/+$/, "");
    this.fetchImpl = opts.fetchImpl ?? fetch;
  }

  supports(i: Instrument): boolean {
    return !!i.providerSymbols.forexcom;
  }

  private login(force = false): Promise<string> {
    if (force) this.session = undefined;
    this.session ??= (async () => {
      const res = await this.fetchImpl(`${this.apiUrl}/session`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ UserName: this.opts.username, Password: this.opts.password, AppKey: this.opts.appKey }),
      });
      const json = (await res.json().catch(() => ({}))) as { Session?: string; ErrorMessage?: string };
      if (!res.ok || !json.Session) throw new ForexComError(`FOREX.com login: ${json.ErrorMessage ?? `HTTP ${res.status}`}`, res.status);
      return json.Session;
    })();
    this.session.catch(() => (this.session = undefined));
    return this.session;
  }

  /** GET with the session headers; a session the server no longer knows is opened again once. */
  private async get<T>(path: string, params: Record<string, string>): Promise<T> {
    const url = new URL(`${this.apiUrl}${path}`);
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
    for (let attempt = 0; ; attempt++) {
      const session = await this.login(attempt > 0);
      const res = await this.fetchImpl(url, { headers: { UserName: this.opts.username, Session: session } });
      if (res.status === 401 && attempt === 0) continue;
      const json = (await res.json().catch(() => ({ ErrorMessage: `HTTP ${res.status}` }))) as T & { ErrorMessage?: string };
      if (!res.ok) throw new ForexComError(`FOREX.com: ${json.ErrorMessage ?? `HTTP ${res.status}`}`, res.status);
      return json;
    }
  }

  /** The numeric market id of an instrument: configured, or found by its name (an exact match wins). */
  private marketId(i: Instrument): Promise<string> {
    const fixed = this.opts.marketIds?.[i.symbol];
    if (fixed) return Promise.resolve(fixed);
    const name = i.providerSymbols.forexcom!;
    let p = this.markets.get(i.symbol);
    if (!p) {
      p = (async () => {
        const json = await this.get<{ Markets?: { MarketId: number; Name: string }[] }>("/cfd/markets", {
          MarketName: name,
          MaxResults: "20",
        });
        const list = json.Markets ?? [];
        const hit = list.find((m) => m.Name.trim().toLowerCase() === name.toLowerCase()) ?? list[0];
        if (!hit) throw new ForexComError(`FOREX.com: no market named ${name}`);
        return String(hit.MarketId);
      })();
      this.markets.set(i.symbol, p);
      p.catch(() => this.markets.delete(i.symbol));
    }
    return p;
  }

  protected async nativeBars(i: Instrument, tf: Timeframe, count: number, to?: number): Promise<Candle[]> {
    const spec = INTERVAL[tf];
    if (!i.providerSymbols.forexcom || !spec) throw new ForexComError(`FOREX.com does not support ${i.symbol} ${tf}`);
    const id = await this.marketId(i);
    const common = { interval: spec.interval, span: String(spec.span), priceType: SIDE_PARAM[this.price] };
    const n = String(Math.min(Math.max(count, 1), 3900));
    const json =
      to === undefined
        ? await this.get<BarHistoryJson>(`/market/${id}/barhistory`, { ...common, PriceBars: n })
        : await this.get<BarHistoryJson>(`/market/${id}/barhistorybefore`, { ...common, maxResults: n, toTimeStampUTC: String(to) });
    return parseBarHistory(json);
  }
}
