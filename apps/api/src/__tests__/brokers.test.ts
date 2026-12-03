import { describe, it, expect, vi, afterEach } from "vitest";
import { findInstrument, type Instrument } from "@tradingworld/shared";
import type { Candle } from "@tradingworld/analysis-engine";
import { buildApp } from "../app.js";
import { loadConfig } from "../config.js";
import { OandaProvider, parseOandaCandles, parseOandaPrice, parseOandaTime, OANDA_HOSTS } from "../providers/oanda.js";
import { CapitalComProvider, parseCapitalPrices, parseCapitalQuote, parseCapitalTime, CAPITALCOM_HOSTS } from "../providers/capitalcom.js";
import { ForexComProvider, parseBarHistory, parseForexComDate } from "../providers/forexcom.js";
import { ProviderRegistry, SourceUnavailableError, parsePairs } from "../providers/registry.js";
import { MemoryCandleStore } from "../store/candleStore.js";
import { closeDifference, compareSources } from "../services/sources.js";
import { BackfillService } from "../services/backfill.js";
import type { CandleUpdate, MarketDataProvider, ProviderStatus } from "../providers/types.js";

const XAUUSD = findInstrument("XAUUSD")!;
const BTCUSD = findInstrument("BTCUSD")!;
const T0 = Date.UTC(2026, 9, 19, 12, 0) / 1000; // a Monday, 12:00 UTC

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });

interface Call {
  url: URL;
  init?: RequestInit;
}
/** fetch double: every call is recorded; the handler answers with a Response or a JSON body */
function fetchDouble(handler: (url: URL, init?: RequestInit) => unknown) {
  const calls: Call[] = [];
  const impl = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    calls.push({ url, init });
    const out = await handler(url, init);
    return out instanceof Response ? out : json(out);
  }) as typeof fetch;
  return { impl, calls };
}

/** a streaming HTTP body the test writes lines into */
function lineStream() {
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({ start: (c) => void (controller = c) });
  const enc = new TextEncoder();
  return { response: new Response(body, { status: 200 }), write: (o: unknown) => controller.enqueue(enc.encode(JSON.stringify(o) + "\n")) };
}

class FakeSocket {
  static instances: FakeSocket[] = [];
  readyState = 0;
  sent: string[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((ev: { data: string }) => void) | null = null;
  onerror: (() => void) | null = null;
  onclose: ((ev: { code?: number }) => void) | null = null;
  constructor(public url: string) {
    FakeSocket.instances.push(this);
  }
  send(d: string) {
    this.sent.push(d);
  }
  close() {
    this.readyState = 3;
  }
  serverOpen() {
    this.readyState = 1;
    this.onopen?.();
  }
  serverMessage(o: unknown) {
    this.onmessage?.({ data: JSON.stringify(o) });
  }
  frames() {
    return this.sent.map((s) => JSON.parse(s) as Record<string, unknown>);
  }
}
const FakeSocketCtor = FakeSocket as unknown as typeof WebSocket;

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  FakeSocket.instances = [];
});

// ── OANDA ────────────────────────────────────────────────────────────────────
const oandaBar = (time: number, o: number, h: number, l: number, c: number, complete = true) => ({
  time: `${time}.000000000`,
  volume: 120,
  complete,
  mid: { o: String(o), h: String(h), l: String(l), c: String(c) },
  bid: { o: String(o - 0.1), h: String(h - 0.1), l: String(l - 0.1), c: String(c - 0.1) },
  ask: { o: String(o + 0.1), h: String(h + 0.1), l: String(l + 0.1), c: String(c + 0.1) },
});

describe("OANDA", () => {
  it("parses candles in either time format and on the configured side", () => {
    const payload = {
      instrument: "XAU_USD",
      granularity: "M5",
      candles: [oandaBar(T0 + 300, 4201, 4203, 4200, 4202, false), oandaBar(T0, 4200, 4202, 4199, 4201)],
    };
    const mid = parseOandaCandles(payload);
    expect(mid.map((c) => c.time)).toEqual([T0, T0 + 300]);
    expect(mid[0]).toMatchObject({ open: 4200, high: 4202, low: 4199, close: 4201, volume: 120 });
    expect(parseOandaCandles(payload, "bid")[0]!.close).toBeCloseTo(4200.9);
    expect(parseOandaCandles(payload, "ask")[0]!.close).toBeCloseTo(4201.1);
    expect(parseOandaTime("2026-10-19T12:00:00.000000000Z")).toBe(T0);
    expect(() => parseOandaCandles({ errorMessage: "Invalid value specified for 'granularity'" })).toThrow(/granularity/);
  });

  it("asks for OANDA's own bars: granularity, side, the 17:00 New York day, the token; and pages past 5000", async () => {
    const { impl, calls } = fetchDouble((url) => {
      const count = Number(url.searchParams.get("count"));
      const to = url.searchParams.get("to");
      const end = to ? Number(to) : T0 + 60;
      return { candles: Array.from({ length: count }, (_, k) => oandaBar(end - (count - k) * 60, 4200, 4201, 4199, 4200)) };
    });
    const p = new OandaProvider({ token: "tok", fetchImpl: impl, stream: false });
    expect(p.supports(XAUUSD)).toBe(true);
    expect(p.supports(BTCUSD)).toBe(false);
    const bars = await p.getCandles(XAUUSD, "1m", 5200);
    expect(bars.length).toBe(5200);
    expect(new Set(bars.map((b) => b.time)).size).toBe(5200);
    expect(calls.length).toBe(2);
    const first = calls[0]!;
    expect(first.url.origin).toBe(OANDA_HOSTS.practice.api);
    expect(first.url.pathname).toBe("/v3/instruments/XAU_USD/candles");
    expect(Object.fromEntries(first.url.searchParams)).toMatchObject({
      granularity: "M1",
      count: "5000",
      price: "M",
      dailyAlignment: "17",
      alignmentTimezone: "America/New_York",
    });
    expect((first.init!.headers as Record<string, string>).Authorization).toBe("Bearer tok");
    // the second page ends where the first began
    expect(calls[1]!.url.searchParams.get("to")).toBe(String(bars[200]!.time));
    expect(calls[1]!.url.searchParams.get("count")).toBe("200");

    await p.getCandles(XAUUSD, "4h", 10);
    expect(calls[2]!.url.searchParams.get("granularity")).toBe("H4");
    // no 3-minute bar at OANDA: built from M1
    const m3 = await p.getCandles(XAUUSD, "3m", 5);
    expect(calls[3]!.url.searchParams.get("granularity")).toBe("M1");
    expect(m3.every((c) => c.time % 180 === 0)).toBe(true);
  });

  it("reports a refused token as OFFLINE with OANDA's message; live accounts use the live hosts", async () => {
    const { impl, calls } = fetchDouble(() => json({ errorMessage: "Insufficient authorization to perform request." }, 401));
    const p = new OandaProvider({ token: "bad", environment: "live", fetchImpl: impl, stream: false });
    await expect(p.getCandles(XAUUSD, "5m", 10)).rejects.toThrow(/Insufficient authorization/);
    expect(calls[0]!.url.origin).toBe(OANDA_HOSTS.live.api);
    expect(p.status()).toMatchObject({ id: "oanda", state: "OFFLINE", licensed: false });
    expect(p.status().message).toMatch(/Insufficient authorization/);
  });

  it("reads a stream line: mid of the best bid and ask; heartbeats are not prices", () => {
    const line = JSON.stringify({
      type: "PRICE",
      instrument: "XAU_USD",
      time: `${T0 + 1}.250000000`,
      bids: [{ price: "4200.10" }],
      asks: [{ price: "4200.50" }],
    });
    expect(parseOandaPrice(line)).toEqual({ instrument: "XAU_USD", price: 4200.3, time: T0 + 1.25 });
    expect(parseOandaPrice(line, "bid")!.price).toBe(4200.1);
    expect(parseOandaPrice(JSON.stringify({ type: "HEARTBEAT", time: `${T0}.0` }))).toBeUndefined();
    expect(parseOandaPrice("not json")).toBeUndefined();
  });

  it("streams: quotes move the forming bar, and a finished bar is taken from OANDA again, not from our ticks", async () => {
    vi.useFakeTimers();
    vi.setSystemTime((T0 + 7 * 60 + 10) * 1000); // 12:07:10
    const stream = lineStream();
    let tail = [oandaBar(T0, 4200, 4202, 4199, 4201), oandaBar(T0 + 300, 4201, 4203, 4200, 4202, false)];
    const { impl, calls } = fetchDouble((url) => {
      if (url.pathname === "/v3/accounts") return { accounts: [{ id: "101-001-1234567-001", tags: [] }] };
      if (url.pathname.endsWith("/pricing/stream")) return stream.response;
      return { candles: tail };
    });
    const p = new OandaProvider({ token: "tok", fetchImpl: impl });
    const got: CandleUpdate[] = [];
    const got2: CandleUpdate[] = [];
    const off = p.subscribe(XAUUSD, "5m", (u) => got.push(u));
    const off2 = p.subscribe(XAUUSD, "5m", (u) => got2.push(u)); // a second chart: no second upstream series
    await vi.advanceTimersByTimeAsync(100);
    const streamCall = calls.find((c) => c.url.pathname.endsWith("/pricing/stream"))!;
    expect(streamCall.url.origin).toBe(OANDA_HOSTS.practice.stream);
    expect(streamCall.url.pathname).toBe("/v3/accounts/101-001-1234567-001/pricing/stream");
    expect(streamCall.url.searchParams.get("instruments")).toBe("XAU_USD");
    expect(calls.filter((c) => c.url.pathname.endsWith("/candles")).length).toBe(1);
    expect(got.at(-1)).toMatchObject({ closed: false, candle: { time: T0 + 300, close: 4202 } });

    const quote = (sec: number, bid: number, ask: number) =>
      stream.write({
        type: "PRICE",
        instrument: "XAU_USD",
        time: `${sec}.000000000`,
        bids: [{ price: String(bid) }],
        asks: [{ price: String(ask) }],
      });
    stream.write({ type: "HEARTBEAT", time: `${T0 + 431}.000000000` });
    quote(T0 + 432, 4204.4, 4204.8);
    await vi.advanceTimersByTimeAsync(10);
    expect(got.at(-1)).toMatchObject({ closed: false, candle: { time: T0 + 300, open: 4201, high: 4204.6, low: 4200, close: 4204.6 } });
    expect(got2.at(-1)).toEqual(got.at(-1));
    expect(p.status()).toMatchObject({ state: "LIVE", transport: "ws" });

    // 12:10:01 — the next bar opens from the quote at once…
    vi.setSystemTime((T0 + 601) * 1000);
    const before = got.length;
    quote(T0 + 601, 4205, 4205.4);
    await vi.advanceTimersByTimeAsync(10);
    expect(got.slice(before).map((u) => [u.closed, u.candle.time])).toEqual([
      [true, T0 + 300],
      [false, T0 + 600],
    ]);
    // …and a moment later OANDA's own finished bar replaces what our ticks made of it
    tail = [oandaBar(T0 + 300, 4201, 4204.7, 4200, 4204.9), oandaBar(T0 + 600, 4205.2, 4205.3, 4205.1, 4205.2, false)];
    const mid = got.length;
    await vi.advanceTimersByTimeAsync(1600);
    expect(got.slice(mid).map((u) => [u.closed, u.candle.time, u.candle.close])).toEqual([
      [true, T0 + 300, 4204.9],
      [false, T0 + 600, 4205.2],
    ]);
    off();
    off2();
    p.close();
  });

  it("after a pause the new bar's start is OANDA's to say: nothing is opened from the quote", async () => {
    vi.useFakeTimers();
    vi.setSystemTime((T0 + 100) * 1000);
    const stream = lineStream();
    // Friday's last 4-hour bar, then the market reopens on Sunday at 17:00 New York (21:00 UTC in October)
    const friday = Date.UTC(2026, 9, 16, 17, 0) / 1000;
    const sunday = Date.UTC(2026, 9, 18, 21, 0) / 1000;
    let tail = [oandaBar(friday - 14400, 4190, 4195, 4188, 4193), oandaBar(friday, 4193, 4199, 4192, 4198, false)];
    const { impl } = fetchDouble((url) => {
      if (url.pathname.endsWith("/pricing/stream")) return stream.response;
      return { candles: tail };
    });
    const p = new OandaProvider({ token: "tok", accountId: "101", fetchImpl: impl });
    const got: CandleUpdate[] = [];
    p.subscribe(XAUUSD, "4h", (u) => got.push(u));
    await vi.advanceTimersByTimeAsync(100);
    tail = [oandaBar(friday, 4193, 4199, 4192, 4198), oandaBar(sunday, 4203, 4204, 4202, 4203.5, false)];
    const before = got.length;
    stream.write({
      type: "PRICE",
      instrument: "XAU_USD",
      time: `${sunday + 5}.0`,
      bids: [{ price: "4203.3" }],
      asks: [{ price: "4203.7" }],
    });
    await vi.advanceTimersByTimeAsync(50);
    const after = got.slice(before);
    // Friday's bar closes with OANDA's values and the new bar starts where OANDA starts it (not on a UTC 4-hour grid)
    expect(after.find((u) => u.closed)).toMatchObject({ candle: { time: friday, close: 4198 } });
    expect(after.at(-1)).toMatchObject({ closed: false, candle: { time: sunday } });
    expect(after.every((u) => u.candle.time === friday || u.candle.time === sunday)).toBe(true);
    p.close();
  });
});

// ── Capital.com ──────────────────────────────────────────────────────────────
const capBar = (time: number, o: number, c: number) => ({
  snapshotTime: new Date(time * 1000).toISOString().slice(0, 19),
  snapshotTimeUTC: new Date(time * 1000).toISOString().slice(0, 19),
  openPrice: { bid: o - 0.15, ask: o + 0.15 },
  highPrice: { bid: Math.max(o, c) + 0.85, ask: Math.max(o, c) + 1.15 },
  lowPrice: { bid: Math.min(o, c) - 1.15, ask: Math.min(o, c) - 0.85 },
  closePrice: { bid: c - 0.15, ask: c + 0.15 },
  lastTradedVolume: 310,
});
const CAP = { apiKey: "key", identifier: "me@example.com", password: "api-pass" };
const capLogin = (n = 1) => json({ currentAccountId: "1" }, 200, { CST: `cst-${n}`, "X-SECURITY-TOKEN": `sec-${n}` });

describe("Capital.com", () => {
  it("parses prices (bid and ask per value, UTC stamps without a zone) on the configured side", () => {
    const payload = { prices: [capBar(T0, 4200, 4201), capBar(T0 + 300, 4201, 4202)], instrumentType: "COMMODITIES" };
    const mid = parseCapitalPrices(payload);
    expect(mid[0]).toMatchObject({ time: T0, open: 4200, high: 4202, low: 4199, close: 4201, volume: 310 });
    expect(parseCapitalPrices(payload, "bid")[0]!.close).toBeCloseTo(4200.85);
    expect(parseCapitalTime("2026-10-19T12:00:00")).toBe(T0);
    expect(() => parseCapitalPrices({ errorCode: "error.invalid.resolution" })).toThrow(/invalid\.resolution/);
  });

  it("logs in once, sends the session tokens, and logs in again when the session has expired", async () => {
    let logins = 0;
    let expireNext = false;
    const { impl, calls } = fetchDouble((url, init) => {
      if (url.pathname === "/api/v1/session") return capLogin(++logins);
      if (expireNext) {
        expireNext = false;
        return json({ errorCode: "error.invalid.session.token" }, 401);
      }
      expect((init!.headers as Record<string, string>).CST).toBe(`cst-${logins}`);
      return { prices: [capBar(T0, 4200, 4201), capBar(T0 + 900, 4201, 4202)] };
    });
    const p = new CapitalComProvider({ ...CAP, fetchImpl: impl, stream: false });
    const bars = await p.getCandles(XAUUSD, "15m", 2);
    expect(bars.map((b) => b.time)).toEqual([T0, T0 + 900]);
    const login = calls[0]!;
    expect(login.url.origin).toBe(CAPITALCOM_HOSTS.demo);
    expect((login.init!.headers as Record<string, string>)["X-CAP-API-KEY"]).toBe("key");
    expect(JSON.parse(String(login.init!.body))).toEqual({ identifier: "me@example.com", password: "api-pass", encryptedPassword: false });
    expect(calls[1]!.url.pathname).toBe("/api/v1/prices/GOLD");
    expect(Object.fromEntries(calls[1]!.url.searchParams)).toEqual({ resolution: "MINUTE_15", max: "2" });
    await p.getCandles(XAUUSD, "15m", 2);
    expect(logins).toBe(1);
    expireNext = true;
    await p.getCandles(XAUUSD, "15m", 2);
    expect(logins).toBe(2);
  });

  it("reads history by date range and builds the timeframes Capital.com has no bars for", async () => {
    const { impl, calls } = fetchDouble((url) => {
      if (url.pathname === "/api/v1/session") return capLogin();
      const from = url.searchParams.get("from");
      const to = url.searchParams.get("to");
      const max = Number(url.searchParams.get("max"));
      if (!from || !to) return { prices: Array.from({ length: max }, (_, k) => capBar(T0 - (max - 1 - k) * 3600, 4200 + k, 4201 + k)) };
      const a = parseCapitalTime(from);
      const b = parseCapitalTime(to);
      const out = [];
      for (let t = Math.ceil(a / 3600) * 3600; t <= b; t += 3600) out.push(capBar(t, 4200, 4201));
      return out.length ? { prices: out } : json({ errorCode: "error.prices.not-found" }, 404);
    });
    const p = new CapitalComProvider({ ...CAP, fetchImpl: impl, stream: false });
    const page = await p.getCandles(XAUUSD, "1h", 24, T0);
    expect(page.length).toBe(24);
    expect(page.at(-1)!.time).toBe(T0 - 3600);
    const q = Object.fromEntries(calls[1]!.url.searchParams);
    expect(q).toMatchObject({ resolution: "HOUR", max: "24", from: "2026-10-18T12:00:00", to: "2026-10-19T11:59:59" });
    // 2h has no resolution: built from HOUR bars
    const h2 = await p.getCandles(XAUUSD, "2h", 6);
    expect(calls.at(-1)!.url.searchParams.get("resolution")).toBe("HOUR");
    expect(h2.length).toBe(6);
    expect(h2.every((c) => c.time % 7200 === 0)).toBe(true);
  });

  it("streams quotes over one WebSocket: every frame carries the session tokens, mid = (bid + ofr) / 2", async () => {
    vi.useFakeTimers();
    vi.setSystemTime((T0 + 7 * 60) * 1000);
    const { impl } = fetchDouble((url) => {
      if (url.pathname === "/api/v1/session") return capLogin();
      return { prices: [capBar(T0, 4200, 4201), capBar(T0 + 300, 4201, 4202)] };
    });
    const p = new CapitalComProvider({ ...CAP, fetchImpl: impl, WebSocketCtor: FakeSocketCtor });
    const got: CandleUpdate[] = [];
    p.subscribe(XAUUSD, "5m", (u) => got.push(u));
    const ws = FakeSocket.instances[0]!;
    expect(ws.url).toBe("wss://api-streaming-capital.backend-capital.com/connect");
    ws.serverOpen();
    await vi.advanceTimersByTimeAsync(20);
    expect(ws.frames()[0]).toMatchObject({
      destination: "marketData.subscribe",
      cst: "cst-1",
      securityToken: "sec-1",
      payload: { epics: ["GOLD"] },
    });
    expect(got.at(-1)).toMatchObject({ closed: false, candle: { time: T0 + 300, close: 4202 } });
    ws.serverMessage({
      status: "OK",
      destination: "quote",
      payload: { epic: "GOLD", product: "CFD", bid: 4205.8, bidQty: 5, ofr: 4206.2, ofrQty: 5, timestamp: (T0 + 425) * 1000 },
    });
    expect(got.at(-1)).toMatchObject({ closed: false, candle: { time: T0 + 300, high: 4206, close: 4206 } });
    expect(parseCapitalQuote(JSON.stringify({ status: "OK", destination: "ohlc.event", payload: { epic: "GOLD" } }))).toBeUndefined();
    // the connection is kept alive with a ping
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    expect(ws.frames().some((f) => f.destination === "ping")).toBe(true);
    p.close();
  });
});

// ── FOREX.com ────────────────────────────────────────────────────────────────
const fxBar = (time: number, o: number, c: number) => ({
  BarDate: `/Date(${time * 1000})/`,
  Open: o,
  High: Math.max(o, c) + 1,
  Low: Math.min(o, c) - 1,
  Close: c,
});
const FX = { username: "DM123456", password: "pw", appKey: "app-key" };

describe("FOREX.com", () => {
  it("parses bar history: WCF dates, finished bars plus the forming one", () => {
    expect(parseForexComDate("/Date(1792411200000)/")).toBe(1792411200);
    const bars = parseBarHistory({ PriceBars: [fxBar(T0, 4200, 4201)], PartialPriceBar: fxBar(T0 + 300, 4201, 4202) });
    expect(bars.map((b) => b.time)).toEqual([T0, T0 + 300]);
    expect(bars[1]).toMatchObject({ open: 4201, high: 4203, low: 4200, close: 4202 });
    expect(() => parseBarHistory({ ErrorMessage: "Session is not valid" })).toThrow(/Session/);
  });

  it("opens a session, finds gold by its market name, asks for mid bars, and reopens a session the server dropped", async () => {
    let sessions = 0;
    let drop = false;
    const { impl, calls } = fetchDouble((url, init) => {
      if (url.pathname.endsWith("/session")) return { Session: `s-${++sessions}`, StatusCode: 1 };
      if (drop) {
        drop = false;
        return json({ ErrorMessage: "Session is not valid" }, 401);
      }
      expect(init!.headers).toMatchObject({ UserName: "DM123456", Session: `s-${sessions}` });
      if (url.pathname.endsWith("/cfd/markets"))
        return {
          Markets: [
            { MarketId: 401484399, Name: "XAU/USD Mini" },
            { MarketId: 401484392, Name: "XAU/USD" },
          ],
        };
      return { PriceBars: [fxBar(T0, 4200, 4201)], PartialPriceBar: fxBar(T0 + 900, 4201, 4202) };
    });
    const p = new ForexComProvider({ ...FX, fetchImpl: impl });
    const bars = await p.getCandles(XAUUSD, "15m", 2);
    expect(bars.length).toBe(2);
    expect(JSON.parse(String(calls[0]!.init!.body))).toEqual({ UserName: "DM123456", Password: "pw", AppKey: "app-key" });
    expect(calls[1]!.url.searchParams.get("MarketName")).toBe("XAU/USD");
    const hist = calls[2]!.url;
    expect(hist.pathname).toBe("/TradingAPI/market/401484392/barhistory");
    expect(Object.fromEntries(hist.searchParams)).toEqual({ interval: "MINUTE", span: "15", priceType: "MID", PriceBars: "2" });
    // history before a time
    await p.getCandles(XAUUSD, "4h", 2, T0 + 5000);
    const before = calls.at(-1)!.url;
    expect(before.pathname).toBe("/TradingAPI/market/401484392/barhistorybefore");
    expect(Object.fromEntries(before.searchParams)).toMatchObject({
      interval: "HOUR",
      span: "4",
      maxResults: "2",
      toTimeStampUTC: String(T0 + 5000),
    });
    drop = true;
    await p.getCandles(XAUUSD, "15m", 2);
    expect(sessions).toBe(2);
    // a configured market id skips the search
    const fixed = fetchDouble((url) => (url.pathname.endsWith("/session") ? { Session: "s" } : { PriceBars: [fxBar(T0, 1, 2)] }));
    await new ForexComProvider({ ...FX, marketIds: parsePairs("xauusd=777"), fetchImpl: fixed.impl }).getCandles(XAUUSD, "1h", 1);
    expect(fixed.calls.at(-1)!.url.pathname).toBe("/TradingAPI/market/777/barhistory");
    expect(fixed.calls.some((c) => c.url.pathname.endsWith("/cfd/markets"))).toBe(false);
  });

  it("has no stream here: the forming bar is re-read, and a new bar closes the previous one with the broker's values", async () => {
    vi.useFakeTimers();
    vi.setSystemTime((T0 + 400) * 1000);
    let payload: unknown = { PriceBars: [fxBar(T0, 4200, 4201)], PartialPriceBar: fxBar(T0 + 300, 4201, 4202) };
    const { impl } = fetchDouble((url) => {
      if (url.pathname.endsWith("/session")) return { Session: "s" };
      if (url.pathname.endsWith("/cfd/markets")) return { Markets: [{ MarketId: 1, Name: "XAU/USD" }] };
      return payload;
    });
    const p = new ForexComProvider({ ...FX, pollSeconds: 3, fetchImpl: impl });
    const got: CandleUpdate[] = [];
    const off = p.subscribe(XAUUSD, "5m", (u) => got.push(u));
    await vi.advanceTimersByTimeAsync(50);
    expect(got.map((u) => [u.closed, u.candle.time])).toEqual([[false, T0 + 300]]);
    expect(p.status()).toMatchObject({ transport: "poll", pollSeconds: 3, state: "DELAYED" });
    payload = { PriceBars: [fxBar(T0 + 300, 4201, 4203.5)], PartialPriceBar: fxBar(T0 + 600, 4203.5, 4204) };
    await vi.advanceTimersByTimeAsync(3000);
    expect(got.slice(1).map((u) => [u.closed, u.candle.time, u.candle.close])).toEqual([
      [true, T0 + 300, 4203.5],
      [false, T0 + 600, 4204],
    ]);
    off();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(got.length).toBe(3);
  });
});

// ── choosing a source ────────────────────────────────────────────────────────
function bars(n: number, end: number, step: number, price: number): Candle[] {
  // the price is a function of the bar's time, so any page of the same series agrees with any other
  return Array.from({ length: n }, (_, k) => {
    const time = end - (n - 1 - k) * step;
    const c = price + Math.sin(time / 4500) * 3;
    return { time, open: c - 0.4, high: c + 1, low: c - 1, close: c, volume: 1 };
  });
}
class FakeBroker implements MarketDataProvider {
  calls = 0;
  readonly price = "mid" as const;
  constructor(
    public readonly id: "oanda" | "forexcom" | "capitalcom" | "twelvedata",
    private readonly data: Candle[] | Error,
  ) {}
  supports(i: Instrument) {
    return !!i.providerSymbols[this.id];
  }
  async getCandles(_i: Instrument, _tf: string, limit: number) {
    this.calls++;
    if (this.data instanceof Error) throw this.data;
    return this.data.slice(-limit);
  }
  subscribe() {
    return () => {};
  }
  status(): ProviderStatus {
    return { id: this.id, live: true, state: "LIVE", transport: "ws", licensed: false, lastUpdate: Date.now() };
  }
}
const cfg = (env: Record<string, string> = {}) => loadConfig({ NODE_ENV: "test", JWT_SECRET: "test-secret-test-secret-123456", ...env });

describe("sources", () => {
  it("a broker is switched on by its credentials; a pinned chart gets that source or an error, never another one", () => {
    const none = new ProviderRegistry(cfg());
    expect(none.get("oanda")).toBeUndefined();
    expect(() => none.for(XAUUSD, "oanda")).toThrow(SourceUnavailableError);
    expect(none.selectable(XAUUSD).map((p) => p.id)).toEqual(["demo"]);

    const reg = new ProviderRegistry(
      cfg({
        OANDA_API_TOKEN: "tok",
        CAPITALCOM_API_KEY: "k",
        CAPITALCOM_IDENTIFIER: "me@example.com",
        CAPITALCOM_PASSWORD: "p",
        FOREXCOM_USERNAME: "only-one",
      }),
    );
    expect(reg.for(XAUUSD).id).toBe("demo");
    expect(reg.for(XAUUSD, "oanda").id).toBe("oanda");
    expect(reg.selectable(XAUUSD).map((p) => p.id)).toEqual(["demo", "oanda", "capitalcom"]);
    expect(reg.warnings.join(" ")).toMatch(/forexcom needs all three/);
    try {
      reg.for(BTCUSD, "oanda");
      expect.unreachable();
    } catch (e) {
      expect(e).toMatchObject({ reason: "NO_SYMBOL", source: "oanda" });
    }
    // a broker can also be the default route
    const routed = new ProviderRegistry(cfg({ OANDA_API_TOKEN: "tok", MARKET_DATA_ROUTES: "metal=oanda" }));
    expect(routed.for(XAUUSD).id).toBe("oanda");
    expect(routed.selectable(XAUUSD).map((p) => p.id)).toEqual(["oanda"]);
    reg.close();
    routed.close();
  });

  it("each broker keeps its own series in the store, and the backfill job leaves broker series alone", async () => {
    const store = new MemoryCandleStore();
    const end = Math.floor(Date.now() / 1000 / 900) * 900;
    vi.stubGlobal(
      "fetch",
      fetchDouble((url) => ({
        candles: bars(Number(url.searchParams.get("count")), end, 900, 4200).map((c) => oandaBar(c.time, c.open, c.high, c.low, c.close)),
      })).impl,
    );
    const reg = new ProviderRegistry(cfg({ OANDA_API_TOKEN: "tok", OANDA_STREAM: "false", MARKET_DATA_ROUTES: "metal=oanda" }), { store });
    await reg.for(XAUUSD).getCandles(XAUUSD, "15m", 50);
    expect((await store.series()).map((s) => `${s.symbol}:${s.timeframe}`)).toEqual(["XAUUSD@oanda:15m"]);
    expect(new BackfillService(reg, store).instruments().map((i) => i.symbol)).not.toContain("XAUUSD");
    reg.close();
  });

  it("measures how far each source is from the reference over the finished bars they share", async () => {
    const now = Date.now();
    const end = Math.floor(now / 1000 / 900) * 900; // the bar forming now
    const a = bars(100, end, 900, 4200);
    const b = a.map((c) => ({ ...c, close: c.close + 0.2 }));
    b[b.length - 1]!.close += 50; // the forming bar is not compared
    const d = closeDifference(b, a, Math.floor(now / 1000), 900)!;
    expect(d.bars).toBe(99);
    expect(d.meanAbs).toBeCloseTo(0.2);
    expect(d.maxAbs).toBeCloseTo(0.2);
    expect(d.meanAbsPct).toBeLessThan(0.01);

    const reg = new ProviderRegistry(cfg({ MARKET_DATA_ROUTES: "metal=oanda" }), {
      providers: {
        oanda: new FakeBroker("oanda", a),
        capitalcom: new FakeBroker("capitalcom", b),
        forexcom: new FakeBroker("forexcom", new Error("Session is not valid")),
      },
    });
    const r = await compareSources(reg, XAUUSD, "15m", undefined, () => now);
    expect(r).toMatchObject({ symbol: "XAUUSD", default: "oanda", reference: "oanda" });
    const row = (id: string) => r.sources.find((s) => s.id === id)!;
    expect(row("oanda")).toMatchObject({ available: true, isDefault: true, name: "OANDA", ticker: "OANDA", price: "mid" });
    expect(row("oanda").diff).toBeUndefined();
    expect(row("capitalcom").diff!.meanAbs).toBeCloseTo(0.2);
    expect(row("capitalcom").last!.close).toBeCloseTo(b.at(-1)!.close);
    expect(row("forexcom")).toMatchObject({ available: true, error: "Session is not valid" });
    // FXCM is listed with the reason it cannot be chosen
    expect(row("fxcm")).toMatchObject({ available: false, name: "FXCM" });
    expect(row("fxcm").reason!.en).toMatch(/ForexConnect/);
    // measured against another reference on request
    const viaCap = await compareSources(reg, XAUUSD, "15m", "capitalcom", () => now);
    expect(viaCap.reference).toBe("capitalcom");
    expect(viaCap.sources.find((s) => s.id === "oanda")!.diff!.last).toBeCloseTo(-0.2);
    // a source that is not set up is a row with its reason
    const bare = await compareSources(new ProviderRegistry(cfg()), XAUUSD, "15m");
    expect(bare.sources.find((s) => s.id === "oanda")).toMatchObject({ available: false, reason: { en: "Not set up on the server yet" } });
  });

  it("API: candles and analysis follow the chosen source; an unknown one is refused, not replaced", async () => {
    const end = Math.floor(Date.now() / 1000 / 900) * 900;
    const { impl, calls } = fetchDouble((url) => {
      const count = Number(url.searchParams.get("count"));
      const step = { M15: 900, H1: 3600, H4: 14400, D: 86400 }[url.searchParams.get("granularity")!] ?? 900;
      return {
        candles: bars(count, Math.floor(end / step) * step, step, 4200).map((c) => oandaBar(c.time, c.open, c.high, c.low, c.close)),
      };
    });
    vi.stubGlobal("fetch", impl);
    const app = await buildApp({ config: cfg({ OANDA_API_TOKEN: "tok", OANDA_STREAM: "false" }), logger: false });
    await app.ready();
    try {
      const def = (await app.inject({ method: "GET", url: "/api/v1/candles?symbol=XAUUSD&timeframe=15m&limit=50" })).json();
      expect(def.provider).toBe("demo");
      expect(calls.length).toBe(0);
      const pinned = (await app.inject({ method: "GET", url: "/api/v1/candles?symbol=XAUUSD&timeframe=15m&limit=50&source=oanda" })).json();
      expect(pinned).toMatchObject({ provider: "oanda", feed: { provider: "oanda" } });
      expect(pinned.candles.length).toBe(50);
      expect(pinned.candles.at(-1).close).not.toBe(def.candles.at(-1).close);

      const an = await app.inject({ method: "GET", url: "/api/v1/analysis?symbol=XAUUSD&timeframe=15m&source=oanda" });
      expect(an.statusCode).toBe(200);
      expect(an.json().lastPrice).toBeCloseTo(pinned.candles.at(-1).close, 5);
      // the pinned analysis is a view: it does not enter the research record
      expect(await app.ctx.repos.zoneLog.count()).toBe(0);

      const refused = await app.inject({ method: "GET", url: "/api/v1/candles?symbol=XAUUSD&timeframe=15m&source=capitalcom" });
      expect(refused.statusCode).toBe(409);
      expect(refused.json()).toMatchObject({ error: "SOURCE_UNAVAILABLE", reason: "NOT_CONFIGURED", source: "capitalcom" });
      expect((await app.inject({ method: "GET", url: "/api/v1/candles?symbol=XAUUSD&timeframe=15m&source=nope" })).statusCode).toBe(400);

      const src = (await app.inject({ method: "GET", url: "/api/v1/sources?symbol=XAUUSD&timeframe=15m" })).json();
      expect(src.default).toBe("demo");
      expect(src.sources.map((s: { id: string; available: boolean }) => [s.id, s.available])).toEqual([
        ["demo", true],
        ["oanda", true],
        ["forexcom", false],
        ["fxcm", false],
        ["capitalcom", false],
      ]);
    } finally {
      await app.close();
    }
  });
});
