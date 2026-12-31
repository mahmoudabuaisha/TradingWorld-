import type { AnalysisResult, Candle } from "@tradingworld/analysis-engine";
import type {
  Timeframe,
  ProviderStatus,
  FeedStatus,
  FeedState,
  ProviderId,
  AssetClass,
  Drawing,
  DrawingKind,
  DrawingPoint,
  AppNotification,
  NotificationPrefs,
  SourcesResponse,
} from "@tradingworld/shared";

/**
 * Where the API lives. Unset: the development API on localhost:4000. Empty: the page's own origin, the production setup
 * where one domain serves the web app and, under /api and /ws, the API (deploy/caddy/Caddyfile), so one image fits any domain.
 */
export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

/** The API origin as the user sees it (the page's origin when API_URL is empty). */
export const apiOrigin = () => API_URL || (typeof window === "undefined" ? "" : window.location.origin);

/** NEXT_PUBLIC_WS_URL when set, otherwise /ws on the API origin (wss: on an https page). */
export function wsUrl(): string {
  if (process.env.NEXT_PUBLIC_WS_URL) return process.env.NEXT_PUBLIC_WS_URL;
  return `${apiOrigin().replace(/^http/, "ws")}/ws`;
}

async function request<T>(path: string, init: RequestInit = {}, token?: string): Promise<T> {
  const res = await fetch(`${API_URL}/api/v1${path}`, {
    ...init,
    // content-type only with a body: Fastify rejects a body-less request (e.g. DELETE) that claims to carry JSON with 400
    headers: {
      ...(init.body !== undefined ? { "content-type": "application/json" } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(init.headers ?? {}),
    },
    cache: "no-store",
  });
  if (!res.ok) {
    let msg = `${res.status}`;
    try {
      msg = (await res.json()).error ?? msg;
    } catch {
      /* ignore */
    }
    throw new Error(msg);
  }
  return res.json() as Promise<T>;
}

export const api = {
  health: () =>
    request<{ ok: boolean; engineVersion: string; providers: ProviderStatus[]; routes: Routes; warnings: string[]; ai: string }>("/health"),
  feeds: () => request<FeedsResponse>("/feeds"),
  /** `source` pins the request to one price source (DATA-03); without it the instrument's default answers */
  candles: (symbol: string, timeframe: Timeframe, limit = 500, source?: ProviderId, to?: number) =>
    request<{ candles: Candle[]; provider: string; status: ProviderStatus; feed: FeedStatus }>(
      `/candles?symbol=${symbol}&timeframe=${timeframe}&limit=${limit}${source ? `&source=${source}` : ""}${to ? `&to=${to}` : ""}`,
    ),
  analysis: (symbol: string, timeframe: Timeframe, includeLowQuality = false, includeInvalidated = false, source?: ProviderId) =>
    request<AnalysisResult>(
      `/analysis?symbol=${symbol}&timeframe=${timeframe}&includeLowQuality=${includeLowQuality}&includeInvalidated=${includeInvalidated}${source ? `&source=${source}` : ""}`,
    ),
  /** the sources this instrument's chart can be pinned to, and each one's distance from `reference` */
  sources: (symbol: string, timeframe: Timeframe, reference?: ProviderId) =>
    request<SourcesResponse>(`/sources?symbol=${symbol}&timeframe=${timeframe}${reference ? `&reference=${reference}` : ""}`),
  chat: (body: { symbol: string; timeframe: Timeframe; question: string; locale: "ar" | "en"; zoneId?: string; source?: ProviderId }) =>
    request<{ answer: string; provider: string }>("/ai/chat", { method: "POST", body: JSON.stringify(body) }),
  overview: (symbols: string[]) => request<{ rows: OverviewRow[]; generatedAt: number }>(`/overview?symbols=${symbols.join(",")}`),
  register: (b: { email: string; password: string; displayName: string }) =>
    request<AuthResponse>("/auth/register", { method: "POST", body: JSON.stringify(b) }),
  /** a session, or a ticket to answer with a code when the account has two-step sign-in */
  login: (b: { email: string; password: string }) =>
    request<AuthResponse | { twoFactor: true; ticket: string }>("/auth/login", { method: "POST", body: JSON.stringify(b) }),
  twoFactor: (b: { ticket: string; code: string }) => request<AuthResponse>("/auth/2fa", { method: "POST", body: JSON.stringify(b) }),
  authMethods: () => request<{ password: boolean; reset: boolean; google: boolean }>("/auth/methods"),
  forgotPassword: (b: { email: string }) => request<{ ok: true }>("/auth/forgot", { method: "POST", body: JSON.stringify(b) }),
  resetPassword: (b: { token: string; password: string }) =>
    request<{ ok: true }>("/auth/reset", { method: "POST", body: JSON.stringify(b) }),
  alerts: (token: string) => request<{ alerts: Alert[] }>("/alerts", {}, token),
  createAlert: (
    token: string,
    b: { symbol: string; kind: string; price?: number; zoneId?: string; zoneTop?: number; zoneBottom?: number; note?: string },
  ) => request<{ alert: Alert }>("/alerts", { method: "POST", body: JSON.stringify(b) }, token),
  deleteAlert: (token: string, id: string) => request<{ ok: true }>(`/alerts/${id}`, { method: "DELETE" }, token),
  journal: (token: string) =>
    request<{ trades: Trade[]; stats: { total: number; closed: number; winRate: number; avgR: number } }>("/journal", {}, token),
  addTrade: (token: string, b: Record<string, unknown>) =>
    request<{ trade: Trade }>("/journal", { method: "POST", body: JSON.stringify(b) }, token),
  deleteTrade: (token: string, id: string) => request<{ ok: true }>(`/journal/${id}`, { method: "DELETE" }, token),
  adminOverview: (token: string) => request<AdminOverview>("/admin/overview", {}, token),
  adminBackfill: (token: string) => request<AdminBackfill>("/admin/backfill", {}, token),
  adminBackups: (token: string) => request<AdminBackups>("/admin/backups", {}, token),
  adminOps: (token: string) => request<AdminOps>("/admin/ops", {}, token),
  evaluateOps: (token: string) => request<{ alerts: OpsAlert[] }>("/admin/ops/evaluate", { method: "POST", body: "{}" }, token),
  testOpsAlert: (token: string) => request<{ ok: true; webhook: boolean }>("/admin/ops/test", { method: "POST", body: "{}" }, token),
  triggerBackfill: (token: string, b: { kind?: "cycle" | "backfill" | "catchup" | "gaps" | "aggregate"; symbol?: string; bars?: number }) =>
    request<{ accepted: boolean }>("/admin/backfill", { method: "POST", body: JSON.stringify(b) }, token),
  adminOutcomes: (token: string, includeDemo = false) =>
    request<AdminOutcomes>(`/admin/outcomes${includeDemo ? "?includeDemo=1" : ""}`, {}, token),
  runOutcomes: (token: string) =>
    request<{ run: { checked: number; resolved: number; failed: number } }>("/admin/outcomes/run", { method: "POST", body: "{}" }, token),
  zoneFeedback: (token: string, key: string) =>
    request<{ tracked: boolean; feedback: ZoneFeedback | null }>(`/zones/${encodeURIComponent(key)}/feedback`, {}, token),
  saveZoneFeedback: (token: string, key: string, b: { useful: boolean; bestFactor?: string; comment?: string }) =>
    request<{ feedback: ZoneFeedback }>(`/zones/${encodeURIComponent(key)}/feedback`, { method: "PUT", body: JSON.stringify(b) }, token),
  deleteZoneFeedback: (token: string, key: string) =>
    request<{ ok: true }>(`/zones/${encodeURIComponent(key)}/feedback`, { method: "DELETE" }, token),
  adminFeedback: (token: string, includeDemo = false) =>
    request<AdminFeedback>(`/admin/feedback${includeDemo ? "?includeDemo=1" : ""}`, {}, token),
  drawings: (token: string, symbol: string) =>
    request<{ drawings: Drawing[] }>(`/drawings?symbol=${encodeURIComponent(symbol)}`, {}, token),
  createDrawing: (token: string, b: { symbol: string; kind: DrawingKind; points: DrawingPoint[]; text?: string }) =>
    request<{ drawing: Drawing }>("/drawings", { method: "POST", body: JSON.stringify(b) }, token),
  updateDrawing: (token: string, id: string, points: DrawingPoint[]) =>
    request<{ drawing: Drawing }>(`/drawings/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify({ points }) }, token),
  deleteDrawing: (token: string, id: string) => request<{ ok: true }>(`/drawings/${encodeURIComponent(id)}`, { method: "DELETE" }, token),
  clearDrawings: (token: string, symbol: string) =>
    request<{ removed: number }>(`/drawings?symbol=${encodeURIComponent(symbol)}`, { method: "DELETE" }, token),
  notifications: (token: string, limit = 50) =>
    request<{ notifications: AppNotification[]; unread: number }>(`/notifications?limit=${limit}`, {}, token),
  markNotificationsRead: (token: string, ids?: string[]) =>
    request<{ marked: number }>("/notifications/read", { method: "POST", body: JSON.stringify(ids ? { ids } : {}) }, token),
  notificationSettings: (token: string) => request<NotificationSettings>("/notifications/settings", {}, token),
  saveNotificationPrefs: (token: string, prefs: Partial<NotificationPrefs>) =>
    request<{ prefs: NotificationPrefs }>("/notifications/settings", { method: "PUT", body: JSON.stringify(prefs) }, token),
  subscribePush: (token: string, sub: { endpoint: string; keys: { p256dh: string; auth: string } }) =>
    request<{ ok: true; subscriptions: number }>("/push/subscriptions", { method: "POST", body: JSON.stringify(sub) }, token),
  unsubscribePush: (token: string, endpoint: string) =>
    request<{ removed: boolean }>("/push/unsubscribe", { method: "POST", body: JSON.stringify({ endpoint }) }, token),
  testNotification: (token: string) =>
    request<{ notification: AppNotification }>("/notifications/test", { method: "POST", body: "{}" }, token),
  adminFactors: (token: string) =>
    request<{
      sample: number;
      factors: Record<string, { present: number; total: number; avgScoreWhenPresent: number }>;
      byStatus: Record<string, number>;
    }>("/admin/research/factors", {}, token),
};

export type Routes = Partial<Record<AssetClass, ProviderId>>;
export interface FeedsResponse {
  routes: Routes;
  warnings: string[];
  providers: ProviderStatus[];
  feeds: FeedStatus[];
  generatedAt: number;
}
export interface AuthResponse {
  token: string;
  user: { id: string; email: string; displayName: string; role: string };
}
export interface Alert {
  id: string;
  symbol: string;
  kind: string;
  price?: number;
  zoneId?: string;
  note?: string;
  active: boolean;
  createdAt: number;
  triggeredAt?: number;
}
export interface Trade {
  id: string;
  symbol: string;
  direction: "long" | "short";
  entry: number;
  stopLoss: number;
  takeProfit?: number;
  exitPrice?: number;
  size: number;
  rMultiple?: number;
  openedAt: number;
  setup?: string;
  strategy?: string;
  notes?: string;
}
export interface OverviewRow {
  symbol: string;
  price?: number;
  precision?: number;
  changePct?: number;
  regime?: string;
  volatility?: string;
  htfBias?: string;
  baseBias?: string;
  session?: string;
  zones?: number;
  topZone?: {
    id: string;
    name: string;
    nameAr: string;
    score: number;
    status: string;
    direction: string;
    top: number;
    bottom: number;
  } | null;
  lastSweep?: { side: string; level: number; poolKind: string; displacementAfter: boolean; time: number } | null;
  narrative?: { ar: string; en: string };
  spark?: number[];
  error?: string;
  feed?: { provider: ProviderId; state: FeedState; licensed: boolean };
}
export interface BackfillRun {
  symbol: string;
  timeframe: string;
  kind: "backfill" | "catchup" | "gaps" | "aggregate";
  from?: number;
  to?: number;
  bars: number;
  status: "running" | "done" | "failed";
  error?: string;
  startedAt: number;
  finishedAt?: number;
}
type BiText = { ar: string; en: string };
export interface OpsAlert {
  id: string;
  severity: "critical" | "warning";
  title: BiText;
  state: "ok" | "pending" | "firing";
  since?: number;
  summary?: BiText;
  lastNotifiedAt?: number;
  error?: string;
}
export interface AdminOps {
  telemetry: { tracing: boolean; otlp: boolean; metrics: "token" | "disabled" | "open"; sampleRatio: number; dashboardUrl?: string | null };
  watchdog: { enabled: boolean; webhook: boolean; repeatHours: number };
  signals: {
    requests: { requests: number; errors: number; errorRatio: number; p50Ms?: number; p95Ms?: number; perMinute: number };
    eventLoopUtilization: number;
    heap: { used: number; limit: number; ratio: number };
    rss: number;
    uptime: number;
    ws: number;
    feeds: { total: number; down: string[] };
    alertWatcher: { lastPollAt: number | null; polls: number; errors: number };
  };
  alerts: OpsAlert[];
  history: { id: string; severity: string; kind: "firing" | "repeat" | "resolved"; at: number; title: BiText; summary: BiText }[];
}
export interface DrillReport {
  file: string;
  ok: boolean;
  startedAt: string;
  durationMs: number;
  restoreMs: number;
  source: "local" | "remote";
  backupAgeHours: number;
  checks: { name: string; ok: boolean; detail?: string }[];
  error?: string;
}
export interface AdminBackups {
  database: boolean;
  status: {
    lastBackup?: { file: string; at: string; bytes: number; encrypted: boolean; remote?: string; durationMs: number };
    lastFailure?: { at: string; error: string };
    lastDrill?: DrillReport;
    updatedAt: string;
  } | null;
  problems: string[];
  policy: {
    at: string;
    drill: "daily" | "weekly" | "off";
    keep: { daily: number; weekly: number; monthly: number };
    encrypted: boolean;
    offsite: string | null;
    maxAgeHours: number;
    drillMaxAgeDays: number;
  };
}
export interface AdminBackfill {
  store: "memory" | "timescale";
  enabled: boolean;
  job: {
    running: boolean;
    started: boolean;
    baseTimeframe: string;
    bars: number;
    symbols: string[];
    lastRunAt?: number;
    nextRunAt?: number;
    runs: BackfillRun[];
  };
  series: { symbol: string; timeframe: string; first: number; last: number; count: number }[];
}
export interface NotificationSettings {
  prefs: NotificationPrefs;
  push: { configured: boolean; publicKey: string | null; subscriptions: number };
  email: { configured: boolean; address: string | null };
  watcher: { pollSeconds: number; enabled: boolean };
}
export interface ZoneFeedback {
  id: string;
  zoneKey: string;
  useful: boolean;
  bestFactor?: string;
  comment?: string;
  createdAt: number;
  updatedAt: number;
}
export interface FeedbackBucket {
  n: number;
  useful: number;
  usefulRate: number;
}
export interface AdminFeedback {
  includeDemo: boolean;
  total: number;
  zones: number;
  overall: FeedbackBucket;
  byQuality: Record<string, FeedbackBucket>;
  byOrigin: Record<string, FeedbackBucket>;
  byScoreBand: Record<string, FeedbackBucket>;
  bestFactor: Record<string, number>;
  agreement: { useful: Record<string, number>; notUseful: Record<string, number>; resolved: number };
  recentComments: {
    zoneName: string;
    zoneNameAr: string;
    symbol: string;
    timeframe: string;
    useful: boolean;
    bestFactor?: string;
    comment: string;
    at: number;
    outcome?: string;
  }[];
}
export interface OutcomeBucket {
  n: number;
  reacted: number;
  invalidated: number;
  tested: number;
  untouched: number;
  reactionRate: number;
  avgMfeAtr?: number;
  avgMaeAtr?: number;
}
export interface AdminOutcomes {
  job: {
    running: boolean;
    started: boolean;
    horizonBars: number;
    intervalSeconds: number;
    scan: string[];
    runs: { at: number; scanned: number; checked: number; resolved: number; failed: number; ms: number }[];
  };
  stats: {
    outcomeVersion: string;
    horizonBars: number;
    includeDemo: boolean;
    open: number;
    resolved: number;
    overall: OutcomeBucket;
    byQuality: Record<string, OutcomeBucket>;
    byOrigin: Record<string, OutcomeBucket>;
    bySession: Record<string, OutcomeBucket>;
    byTimeframe: Record<string, OutcomeBucket>;
    byScoreBand: Record<string, OutcomeBucket>;
    recent: {
      key: string;
      symbol: string;
      timeframe: string;
      name: string;
      nameAr: string;
      quality: string;
      score: number;
      provider: string;
      label: string;
      reason: string;
      barsToOutcome: number;
      mfeAtr: number;
      resolvedAt: number;
    }[];
  };
}
export interface AdminOverview {
  users: number;
  zonesLogged: number;
  providers: ProviderStatus[];
  engine: { version: string; scoring: string; weights?: Record<string, number> };
  ai: string;
  modules: { id: string; status: string; phase: string }[];
  memory: number;
  uptime: number;
}
