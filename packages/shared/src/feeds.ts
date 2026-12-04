/**
 * Feed vocabulary shared by the API and the web. The platform never shows a price without saying
 * where it came from and how fresh it is (docs/03-data-providers.md).
 */
export const PROVIDER_IDS = ["demo", "binance", "twelvedata", "polygon", "oanda", "forexcom", "capitalcom"] as const;
export type ProviderId = (typeof PROVIDER_IDS)[number];

/** Sources a chart can be pinned to (DATA-03): the brokers whose own price series traders compare against. */
export const BROKER_SOURCES = ["oanda", "forexcom", "capitalcom"] as const satisfies readonly ProviderId[];
export type BrokerSourceId = (typeof BROKER_SOURCES)[number];
export const isBrokerSource = (id: string): id is BrokerSourceId => (BROKER_SOURCES as readonly string[]).includes(id);

/** Which price of the quote a candle is built from. Mid is what multi-broker chart platforms plot for spot FX and metals. */
export type PriceSide = "mid" | "bid" | "ask";

/** Display names; `ticker` is the prefix traders know the feed by on charting platforms. */
export const SOURCE_LABELS: Record<ProviderId | "fxcm", { name: string; ticker?: string }> = {
  demo: { name: "Demo" },
  binance: { name: "Binance", ticker: "BINANCE" },
  twelvedata: { name: "Twelve Data" },
  polygon: { name: "Polygon" },
  oanda: { name: "OANDA", ticker: "OANDA" },
  forexcom: { name: "FOREX.com", ticker: "FOREXCOM" },
  capitalcom: { name: "Capital.com", ticker: "CAPITALCOM" },
  fxcm: { name: "FXCM", ticker: "FX" },
};

/** One row of GET /sources: a source for an instrument, whether it can be selected, and how far it is from the reference. */
export interface SourceRow {
  id: ProviderId | "fxcm";
  name: string;
  ticker?: string;
  /** credentials are set on the server and the source carries this instrument */
  available: boolean;
  /** the source every chart of this instrument uses unless another is chosen */
  isDefault: boolean;
  /** why it cannot be selected (not configured, no symbol, not built yet) */
  reason?: { ar: string; en: string };
  feed?: FeedStatus;
  price?: PriceSide;
  /** last bar of the compared timeframe */
  last?: { time: number; close: number };
  /** against the reference source over the bars both have: close − reference close */
  diff?: { last: number; meanAbs: number; maxAbs: number; meanAbsPct: number; bars: number };
  error?: string;
}

export interface SourcesResponse {
  symbol: string;
  timeframe: string;
  /** the source the differences are measured against */
  reference: ProviderId;
  default: ProviderId;
  sources: SourceRow[];
  generatedAt: number;
}

/** How the latest data reached us. */
export type FeedTransport = "ws" | "poll" | "synthetic";

/**
 * LIVE     – a streaming source is delivering within the expected latency
 * DELAYED  – data flows, but by polling or with a plan-level delay (the delay is shown)
 * STALE    – the market is open but nothing arrived inside the staleness window
 * CLOSED   – the market is closed for this instrument: the last candle is final, not stale
 * OFFLINE  – no configured source succeeded (last request failed, key missing, …)
 */
export type FeedState = "LIVE" | "DELAYED" | "STALE" | "CLOSED" | "OFFLINE";

export interface RateBudgetSnapshot {
  used: number;
  limit: number;
  windowSeconds: number;
  resetInSeconds: number;
  /** callers currently waiting for a free slot */
  waiting: number;
}

export interface ProviderStatus {
  id: ProviderId;
  /** kept for older clients: true while data is flowing (LIVE or DELAYED) */
  live: boolean;
  state: FeedState;
  transport: FeedTransport;
  /** data licensed for commercial display (per docs/03) */
  licensed: boolean;
  plan?: string;
  /** ms — when anything was last received from this source */
  lastUpdate?: number;
  /** s — event / exchange time of the latest datum */
  lastEventTime?: number;
  /** ms — receivedAt − eventTime of the latest datum */
  latencyMs?: number;
  pollSeconds?: number;
  budget?: RateBudgetSnapshot;
  message?: string;
}

/** Feed state for one instrument: the provider status combined with that instrument's market calendar. */
export interface FeedStatus {
  symbol: string;
  provider: ProviderId;
  state: FeedState;
  transport: FeedTransport;
  licensed: boolean;
  marketOpen: boolean;
  /** s */
  lastEventTime?: number;
  /** ms */
  receivedAt?: number;
  /** s — since the last successful receipt (now − receivedAt) */
  ageSeconds?: number;
  /** s — expected delay (poll interval or plan delay) */
  delaySeconds?: number;
  message?: string;
}

export const FEED_LABELS: Record<FeedState, { ar: string; en: string }> = {
  LIVE: { ar: "مباشر", en: "Live" },
  DELAYED: { ar: "متأخر", en: "Delayed" },
  STALE: { ar: "متوقف", en: "Stale" },
  CLOSED: { ar: "السوق مغلق", en: "Market closed" },
  OFFLINE: { ar: "غير متصل", en: "Offline" },
};
