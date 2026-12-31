import { randomUUID } from "node:crypto";
import type { AccountStatus, PlanId, Role, Drawing, DrawingKind, DrawingPoint, AppNotification, Delivery } from "@tradingworld/shared";
import type { Zone, Regime, OutcomeLabel } from "@tradingworld/analysis-engine";

/**
 * In-memory repositories — the default store for local development and tests.
 * The same interfaces are implemented by Prisma repositories (./prisma.ts) in production;
 * __tests__/repositories.test.ts runs one contract suite against both.
 * Keeping the interface identical lets the API run with zero infrastructure.
 */
export interface User {
  id: string;
  email: string;
  displayName: string;
  passwordHash: string;
  role: Role;
  createdAt: number;
  settings: Record<string, unknown>;
  status: AccountStatus;
  plan: PlanId;
  /** unique, lower case; the public address of the profile */
  username?: string;
  memberNo: number;
  /** encrypted (services/secrets.ts); set during enrolment, active once `security.twoFactor` is true */
  twoFactorSecret?: string;
  security: { twoFactor?: boolean; recovery?: string[]; tokensFrom?: number; passwordAt?: number; lastTotp?: number };
}
/** what a new account must give; the rest has defaults */
export type NewUser = Pick<User, "email" | "displayName" | "passwordHash" | "role" | "settings"> &
  Partial<Pick<User, "status" | "plan" | "username">>;
export interface DeviceSession {
  id: string;
  userId: string;
  device?: string;
  ip?: string;
  createdAt: number;
  lastSeenAt: number;
  expiresAt: number;
}
/**
 * The unified document store. Workspace records, demo accounts and orders, profiles, content, community, rooms and teams
 * are all documents of a collection: one place for versions, conflicts, export and deletion.
 */
export interface Doc<T = Record<string, unknown>> {
  id: string;
  collection: string;
  ownerId?: string;
  /** the room, team or parent it belongs to */
  scopeId?: string;
  /** unique within the collection */
  key?: string;
  status?: string;
  data: T;
  version: number;
  createdAt: number;
  updatedAt: number;
  deletedAt?: number;
}
export interface DocQuery {
  collection: string | string[];
  ownerId?: string;
  scopeId?: string | string[];
  status?: string | string[];
  /** ms: changed after (deleted ones included, for sync) */
  since?: number;
  /** ms: created before, for paging */
  before?: number;
  text?: string;
  order?: "updated" | "created";
  limit?: number;
}
export type DocUpdate = { doc: Doc; conflict?: undefined } | { doc?: undefined; conflict: Doc };
export class KeyTakenError extends Error {
  constructor(public readonly key: string) {
    super(`key taken: ${key}`);
    this.name = "KeyTakenError";
  }
}
export interface StoredFile {
  id: string;
  ownerId: string;
  scopeId?: string;
  visibility: "private" | "public";
  mime: string;
  name: string;
  size: number;
  createdAt: number;
}
export interface Alert {
  id: string;
  userId: string;
  symbol: string;
  kind: "price_above" | "price_below" | "zone_enter";
  price?: number;
  zoneId?: string;
  zoneTop?: number;
  zoneBottom?: number;
  note?: string;
  active: boolean;
  createdAt: number;
  triggeredAt?: number;
}
export interface PushSub {
  id: string;
  userId: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  userAgent?: string;
  createdAt: number;
  lastSuccessAt?: number;
  failures: number;
}
export interface StoredNotification extends AppNotification {
  userId: string;
}
export interface JournalTrade {
  id: string;
  userId: string;
  symbol: string;
  direction: "long" | "short";
  entry: number;
  stopLoss: number;
  takeProfit?: number;
  size: number;
  riskAmount?: number;
  openedAt: number;
  closedAt?: number;
  exitPrice?: number;
  rMultiple?: number;
  setup?: string;
  strategy?: string;
  reason?: string;
  emotion?: string;
  notes?: string;
  zoneId?: string;
  /** demo trades come from the simulator and are never added to real or imported ones */
  mode: "real" | "demo" | "imported";
  status: "planned" | "open" | "closed" | "cancelled";
  accountId?: string;
  timeframe?: string;
  currency?: string;
  /** account currency */
  gross?: number;
  fees?: number;
  net?: number;
  meta: TradeMeta;
  createdAt: number;
}
export interface TradeMeta {
  targets?: { price: number; share: number }[];
  exits?: { at: number; price: number; size: number; reason?: string; net?: number }[];
  exitReason?: string;
  cancelCondition?: string;
  followedPlan?: boolean;
  mistakes?: string[];
  lesson?: string;
  session?: string;
  strategyId?: string;
  strategyVersion?: number;
  setupId?: string;
  scenarioId?: string;
  scenarioVersion?: number;
  analysisId?: string;
  analysisVersion?: number;
  playbookId?: string;
  playbookVersion?: number;
  snapshotBefore?: string;
  snapshotAfter?: string;
  calculationId?: string;
  demoOrderId?: string;
  /** which rules of the playbook held at the decision */
  checks?: Record<string, boolean>;
  /** what changed, when and why */
  history?: { at: number; change: string; reason?: string }[];
}
export interface ZoneLogEntry {
  id: string;
  symbol: string;
  timeframe: string;
  engineVersion: string;
  scoringVersion: string;
  zone: Zone;
  loggedAt: number;
}
/** A zone followed by the outcome tracker (AI-01), snapshotted at first observation. */
export interface TrackedZone {
  /** stable key: symbol:timeframe:origin:direction:createdTime:engineVersion:scoringVersion */
  key: string;
  symbol: string;
  timeframe: string;
  engineVersion: string;
  scoringVersion: string;
  provider: string;
  zone: Zone;
  /** base-timeframe ATR at detection */
  atr: number;
  context: { regime: Regime; session: string; htfBias: string };
  /** s — the last candle the detector had seen */
  detectedBarTime: number;
  /** ms */
  detectedAt: number;
  outcome?: TrackedOutcome;
}
export interface TrackedOutcome {
  outcomeVersion: string;
  label: OutcomeLabel;
  reason: "invalidated" | "horizon";
  finalStatus: Zone["status"];
  mfeAtr: number;
  maeAtr: number;
  reactionAtr: number;
  barsToOutcome: number;
  barsObserved: number;
  horizonBars: number;
  retests: number;
  /** ms */
  resolvedAt: number;
}
/** AI-02: one user's opinion of one tracked zone. */
export interface ZoneFeedbackEntry {
  id: string;
  zoneKey: string;
  userId: string;
  useful: boolean;
  bestFactor?: string;
  comment?: string;
  createdAt: number;
  updatedAt: number;
}
export interface ZoneQuery {
  resolved?: boolean;
  includeDemo?: boolean;
  engineVersion?: string;
  scoringVersion?: string;
  limit?: number;
}

export interface AuditEntry {
  id: string;
  at: number;
  actorId?: string;
  action: string;
  target?: string;
  meta?: Record<string, unknown>;
}

export interface Repositories {
  users: {
    create(u: NewUser): Promise<User>;
    byEmail(email: string): Promise<User | undefined>;
    byId(id: string): Promise<User | undefined>;
    list(): Promise<User[]>;
    /** throws KeyTakenError when the user name is taken */
    update(id: string, patch: Partial<User>): Promise<User | undefined>;
    byUsername(name: string): Promise<User | undefined>;
    /** the account and everything it owns */
    remove(id: string): Promise<boolean>;
  };
  sessions: {
    create(s: { userId: string; device?: string; ip?: string; expiresAt: number }): Promise<DeviceSession>;
    get(id: string): Promise<DeviceSession | undefined>;
    list(userId: string): Promise<DeviceSession[]>;
    touch(id: string, at: number): Promise<void>;
    remove(id: string, userId: string): Promise<boolean>;
    removeAll(userId: string, except?: string): Promise<number>;
  };
  docs: {
    /** throws KeyTakenError when the key exists. `keep` stores the first version */
    create(d: {
      id?: string;
      collection: string;
      ownerId?: string;
      scopeId?: string;
      key?: string;
      status?: string;
      data: object;
      keep?: boolean;
    }): Promise<Doc>;
    get(collection: string, id: string): Promise<Doc | undefined>;
    byKey(collection: string, key: string): Promise<Doc | undefined>;
    list(q: DocQuery): Promise<Doc[]>;
    count(q: Omit<DocQuery, "limit" | "order">): Promise<number>;
    /** `expect`: the version the caller read; another one now means a conflict and nothing is written */
    update(
      id: string,
      patch: { data?: object; status?: string; scopeId?: string; ownerId?: string },
      opts?: { expect?: number; keep?: boolean; actorId?: string },
    ): Promise<DocUpdate | undefined>;
    /** the content is erased, a mark stays so other devices learn of it */
    remove(id: string): Promise<boolean>;
    versions(id: string): Promise<{ version: number; at: number; actorId?: string; data: Record<string, unknown> }[]>;
  };
  files: {
    put(f: Omit<StoredFile, "id" | "createdAt" | "size"> & { data: Uint8Array }): Promise<StoredFile>;
    get(id: string): Promise<(StoredFile & { data: Uint8Array }) | undefined>;
    info(id: string): Promise<StoredFile | undefined>;
    list(ownerId: string): Promise<StoredFile[]>;
    usage(ownerId: string): Promise<number>;
    setVisibility(id: string, visibility: StoredFile["visibility"]): Promise<void>;
    remove(id: string, ownerId: string): Promise<boolean>;
  };
  watchlists: { get(userId: string): Promise<string[]>; set(userId: string, symbols: string[]): Promise<string[]> };
  alerts: {
    create(a: Omit<Alert, "id" | "createdAt" | "active">): Promise<Alert>;
    list(userId: string): Promise<Alert[]>;
    listActive(): Promise<Alert[]>;
    update(id: string, patch: Partial<Alert>): Promise<Alert | undefined>;
    remove(id: string, userId: string): Promise<boolean>;
    /** atomic: flips an ACTIVE alert to triggered and returns it; undefined if it was already triggered or removed (fires once) */
    trigger(id: string, at: number): Promise<Alert | undefined>;
  };
  /** NOTIF-01: Web Push subscriptions */
  push: {
    /** keyed by endpoint: re-subscribing the same browser moves it to the current user */
    upsert(userId: string, s: { endpoint: string; p256dh: string; auth: string; userAgent?: string }): Promise<PushSub>;
    list(userId: string): Promise<PushSub[]>;
    remove(endpoint: string, userId?: string): Promise<boolean>;
    result(endpoint: string, ok: boolean): Promise<void>;
  };
  /** NOTIF-01: in-app inbox + delivery log */
  notifications: {
    create(n: Omit<StoredNotification, "id" | "createdAt" | "readAt">): Promise<StoredNotification>;
    setDeliveries(id: string, deliveries: Delivery[]): Promise<void>;
    list(userId: string, limit: number): Promise<StoredNotification[]>;
    unread(userId: string): Promise<number>;
    /** ids omitted → all; returns how many were marked */
    markRead(userId: string, ids?: string[]): Promise<number>;
  };
  journal: {
    create(t: Omit<JournalTrade, "id" | "createdAt">): Promise<JournalTrade>;
    get(id: string, userId: string): Promise<JournalTrade | undefined>;
    list(userId: string): Promise<JournalTrade[]>;
    update(id: string, userId: string, patch: Partial<JournalTrade>): Promise<JournalTrade | undefined>;
    remove(id: string, userId: string): Promise<boolean>;
  };
  zoneLog: {
    append(e: Omit<ZoneLogEntry, "id" | "loggedAt">): Promise<void>;
    recent(limit: number): Promise<ZoneLogEntry[]>;
    count(): Promise<number>;
  };
  audit: { append(e: Omit<AuditEntry, "id" | "at">): Promise<void>; recent(limit: number): Promise<AuditEntry[]> };
  /** outcome tracker (AI-01) */
  zones: {
    /** first observation wins: returns false (and changes nothing) when the key is already tracked */
    track(z: Omit<TrackedZone, "outcome" | "detectedAt"> & { detectedAt?: number }): Promise<boolean>;
    /** unresolved zones, oldest detection first */
    open(limit: number): Promise<TrackedZone[]>;
    resolve(key: string, outcome: TrackedOutcome): Promise<void>;
    /** newest detection first */
    list(q: ZoneQuery): Promise<TrackedZone[]>;
    count(q: ZoneQuery): Promise<number>;
    get(key: string): Promise<TrackedZone | undefined>;
  };
  /** chart drawings (UI-01), per user and symbol */
  drawings: {
    list(userId: string, symbol: string): Promise<Drawing[]>;
    count(userId: string, symbol: string): Promise<number>;
    /** owner-scoped */
    get(id: string, userId: string): Promise<Drawing | undefined>;
    create(userId: string, d: { symbol: string; kind: DrawingKind; points: DrawingPoint[]; text?: string }): Promise<Drawing>;
    /** owner-scoped; undefined when not found or not the owner */
    update(id: string, userId: string, points: DrawingPoint[]): Promise<Drawing | undefined>;
    remove(id: string, userId: string): Promise<boolean>;
    clear(userId: string, symbol: string): Promise<number>;
  };
  /** user feedback (AI-02) — kept apart from outcomes on purpose */
  feedback: {
    /** one vote per user and zone: replaces the previous one (absent optional fields are cleared) */
    upsert(f: { zoneKey: string; userId: string; useful: boolean; bestFactor?: string; comment?: string }): Promise<ZoneFeedbackEntry>;
    get(zoneKey: string, userId: string): Promise<ZoneFeedbackEntry | undefined>;
    remove(zoneKey: string, userId: string): Promise<boolean>;
    /** newest first, joined with the tracked zone (and its outcome when resolved) */
    list(q: { includeDemo?: boolean; limit?: number }): Promise<(ZoneFeedbackEntry & { zone: TrackedZone })[]>;
  };
}

const matches = (z: TrackedZone, q: ZoneQuery) =>
  (q.resolved === undefined || (q.resolved ? !!z.outcome : !z.outcome)) &&
  (q.includeDemo || z.provider !== "demo") &&
  (!q.engineVersion || z.engineVersion === q.engineVersion) &&
  (!q.scoringVersion || z.scoringVersion === q.scoringVersion);

export function createMemoryRepositories(): Repositories {
  const users = new Map<string, User>();
  const watchlists = new Map<string, string[]>();
  const alerts = new Map<string, Alert>();
  const trades = new Map<string, JournalTrade>();
  const zoneLog: ZoneLogEntry[] = [];
  const tracked = new Map<string, TrackedZone>();
  const feedback = new Map<string, ZoneFeedbackEntry>(); // `${zoneKey}|${userId}`
  const drawings = new Map<string, Drawing & { userId: string }>();
  const pushSubs = new Map<string, PushSub>(); // by endpoint
  const notifications: StoredNotification[] = [];
  const publicDrawing = ({ userId: _u, ...d }: Drawing & { userId: string }): Drawing => ({
    ...d,
    points: d.points.map((p) => ({ ...p })),
  });
  const audit: AuditEntry[] = [];
  const MAX_LOG = 20_000;
  const sessions = new Map<string, DeviceSession>();
  const docs = new Map<string, Doc>();
  const versions = new Map<string, { version: number; at: number; actorId?: string; data: Record<string, unknown> }[]>();
  const files = new Map<string, StoredFile & { data: Uint8Array }>();
  let members = 0;
  const copy = <T>(v: T): T => structuredClone(v);
  const oneOf = (v: string | undefined, want: string | string[] | undefined) =>
    want === undefined || (Array.isArray(want) ? v !== undefined && want.includes(v) : v === want);
  const pick = (q: Omit<DocQuery, "limit" | "order">) =>
    [...docs.values()].filter(
      (d) =>
        oneOf(d.collection, q.collection) &&
        (q.ownerId === undefined || d.ownerId === q.ownerId) &&
        oneOf(d.scopeId, q.scopeId) &&
        oneOf(d.status, q.status) &&
        (q.since === undefined ? !d.deletedAt : d.updatedAt > q.since) &&
        (q.before === undefined || d.createdAt < q.before) &&
        (!q.text || JSON.stringify(d.data).toLowerCase().includes(q.text.toLowerCase())),
    );

  return {
    users: {
      async create(u) {
        const user: User = {
          status: "active",
          plan: "free",
          security: {},
          ...u,
          id: randomUUID(),
          memberNo: ++members,
          createdAt: Date.now(),
        };
        users.set(user.id, user);
        return user;
      },
      async byEmail(email) {
        return [...users.values()].find((u) => u.email === email.toLowerCase());
      },
      async byId(id) {
        return users.get(id);
      },
      async list() {
        return [...users.values()];
      },
      async update(id, patch) {
        const u = users.get(id);
        if (!u) return undefined;
        if (patch.username && [...users.values()].some((x) => x.id !== id && x.username === patch.username))
          throw new KeyTakenError(patch.username);
        const n = { ...u, ...patch };
        users.set(id, n);
        return n;
      },
      async byUsername(name) {
        return [...users.values()].find((u) => u.username === name.toLowerCase());
      },
      async remove(id) {
        if (!users.delete(id)) return false;
        for (const m of [alerts, trades, drawings, sessions] as Map<string, { userId: string }>[])
          for (const [k, v] of m) if (v.userId === id) m.delete(k);
        for (const [k, v] of docs)
          if (v.ownerId === id) {
            docs.delete(k);
            versions.delete(k);
          }
        for (const [k, v] of files) if (v.ownerId === id) files.delete(k);
        for (const [k, v] of feedback) if (v.userId === id) feedback.delete(k);
        for (const [k, v] of pushSubs) if (v.userId === id) pushSubs.delete(k);
        for (let i = notifications.length - 1; i >= 0; i--) if (notifications[i]!.userId === id) notifications.splice(i, 1);
        watchlists.delete(id);
        return true;
      },
    },
    sessions: {
      async create(s) {
        const now = Date.now();
        const row: DeviceSession = { ...s, id: randomUUID(), createdAt: now, lastSeenAt: now };
        sessions.set(row.id, row);
        return { ...row };
      },
      async get(id) {
        const s = sessions.get(id);
        return s && s.expiresAt > Date.now() ? { ...s } : undefined;
      },
      async list(userId) {
        return [...sessions.values()]
          .filter((s) => s.userId === userId && s.expiresAt > Date.now())
          .sort((a, b) => b.lastSeenAt - a.lastSeenAt);
      },
      async touch(id, at) {
        const s = sessions.get(id);
        if (s) s.lastSeenAt = at;
      },
      async remove(id, userId) {
        return sessions.get(id)?.userId === userId && sessions.delete(id);
      },
      async removeAll(userId, except) {
        let n = 0;
        for (const [id, s] of sessions) if (s.userId === userId && id !== except && sessions.delete(id)) n++;
        return n;
      },
    },
    docs: {
      async create({ keep, ...d }) {
        if (d.key !== undefined && [...docs.values()].some((x) => x.collection === d.collection && x.key === d.key))
          throw new KeyTakenError(d.key);
        const now = Date.now();
        const row: Doc = {
          ...d,
          data: copy(d.data) as Record<string, unknown>,
          id: d.id ?? randomUUID(),
          version: 1,
          createdAt: now,
          updatedAt: now,
        };
        docs.set(row.id, row);
        if (keep) versions.set(row.id, [{ version: 1, at: now, actorId: d.ownerId, data: copy(row.data) }]);
        return copy(row);
      },
      async get(collection, id) {
        const d = docs.get(id);
        return d && d.collection === collection && !d.deletedAt ? copy(d) : undefined;
      },
      async byKey(collection, key) {
        const d = [...docs.values()].find((x) => x.collection === collection && x.key === key);
        return d && copy(d);
      },
      async list(q) {
        const by = q.order === "created" ? "createdAt" : "updatedAt";
        return pick(q)
          .sort((a, b) => b[by] - a[by])
          .slice(0, q.limit ?? 1000)
          .map(copy);
      },
      async count(q) {
        return pick(q).length;
      },
      async update(id, patch, opts = {}) {
        const d = docs.get(id);
        if (!d || d.deletedAt) return undefined;
        if (opts.expect !== undefined && opts.expect !== d.version) return { conflict: copy(d) };
        const n: Doc = {
          ...d,
          ...Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)),
          version: d.version + 1,
          updatedAt: Math.max(Date.now(), d.updatedAt + 1),
        };
        n.data = copy(n.data);
        docs.set(id, n);
        if (opts.keep)
          versions.set(id, [
            ...(versions.get(id) ?? []),
            { version: n.version, at: n.updatedAt, actorId: opts.actorId, data: copy(n.data) },
          ]);
        return { doc: copy(n) };
      },
      async remove(id) {
        const d = docs.get(id);
        if (!d || d.deletedAt) return false;
        const at = Math.max(Date.now(), d.updatedAt + 1);
        docs.set(id, { ...d, key: undefined, data: {}, version: d.version + 1, updatedAt: at, deletedAt: at });
        versions.delete(id);
        return true;
      },
      async versions(id) {
        return copy([...(versions.get(id) ?? [])].reverse());
      },
    },
    files: {
      async put(f) {
        const row = { ...f, id: randomUUID(), size: f.data.byteLength, createdAt: Date.now() };
        files.set(row.id, row);
        const { data: _d, ...info } = row;
        return info;
      },
      async get(id) {
        return files.get(id);
      },
      async info(id) {
        const f = files.get(id);
        if (!f) return undefined;
        const { data: _d, ...info } = f;
        return info;
      },
      async list(ownerId) {
        return [...files.values()].filter((f) => f.ownerId === ownerId).map(({ data: _d, ...info }) => info);
      },
      async usage(ownerId) {
        return [...files.values()].reduce((n, f) => n + (f.ownerId === ownerId ? f.size : 0), 0);
      },
      async setVisibility(id, visibility) {
        const f = files.get(id);
        if (f) f.visibility = visibility;
      },
      async remove(id, ownerId) {
        return files.get(id)?.ownerId === ownerId && files.delete(id);
      },
    },
    watchlists: {
      async get(userId) {
        return watchlists.get(userId) ?? ["XAUUSD", "EURUSD", "BTCUSD", "US100"];
      },
      async set(userId, symbols) {
        watchlists.set(userId, symbols);
        return symbols;
      },
    },
    alerts: {
      async create(a) {
        const al: Alert = { ...a, id: randomUUID(), createdAt: Date.now(), active: true };
        alerts.set(al.id, al);
        return al;
      },
      async list(userId) {
        return [...alerts.values()].filter((a) => a.userId === userId);
      },
      async listActive() {
        return [...alerts.values()].filter((a) => a.active);
      },
      async update(id, patch) {
        const a = alerts.get(id);
        if (!a) return undefined;
        const n = { ...a, ...patch };
        alerts.set(id, n);
        return n;
      },
      async remove(id, userId) {
        const a = alerts.get(id);
        if (!a || a.userId !== userId) return false;
        alerts.delete(id);
        return true;
      },
      async trigger(id, at) {
        const a = alerts.get(id);
        if (!a || !a.active) return undefined;
        a.active = false;
        a.triggeredAt = at;
        return { ...a };
      },
    },
    push: {
      async upsert(userId, s) {
        const prev = pushSubs.get(s.endpoint);
        const sub: PushSub = {
          id: prev?.id ?? randomUUID(),
          userId,
          ...s,
          createdAt: prev?.createdAt ?? Date.now(),
          failures: 0,
          lastSuccessAt: prev?.lastSuccessAt,
        };
        pushSubs.set(s.endpoint, sub);
        return { ...sub };
      },
      async list(userId) {
        return [...pushSubs.values()].filter((p) => p.userId === userId).map((p) => ({ ...p }));
      },
      async remove(endpoint, userId) {
        const p = pushSubs.get(endpoint);
        if (!p || (userId && p.userId !== userId)) return false;
        pushSubs.delete(endpoint);
        return true;
      },
      async result(endpoint, ok) {
        const p = pushSubs.get(endpoint);
        if (!p) return;
        if (ok) {
          p.failures = 0;
          p.lastSuccessAt = Date.now();
        } else p.failures++;
      },
    },
    notifications: {
      async create(n) {
        const row: StoredNotification = { ...n, id: randomUUID(), createdAt: Date.now() };
        notifications.push(row);
        if (notifications.length > MAX_LOG) notifications.shift();
        return { ...row };
      },
      async setDeliveries(id, deliveries) {
        const n = notifications.find((x) => x.id === id);
        if (n) n.deliveries = deliveries;
      },
      async list(userId, limit) {
        return notifications
          .filter((n) => n.userId === userId)
          .sort((a, b) => b.createdAt - a.createdAt)
          .slice(0, limit)
          .map((n) => ({ ...n }));
      },
      async unread(userId) {
        return notifications.filter((n) => n.userId === userId && !n.readAt).length;
      },
      async markRead(userId, ids) {
        let c = 0;
        const now = Date.now();
        for (const n of notifications)
          if (n.userId === userId && !n.readAt && (!ids || ids.includes(n.id))) {
            n.readAt = now;
            c++;
          }
        return c;
      },
    },
    journal: {
      async create(t) {
        const tr: JournalTrade = { ...t, id: randomUUID(), createdAt: Date.now() };
        trades.set(tr.id, tr);
        return tr;
      },
      async get(id, userId) {
        const t = trades.get(id);
        return t?.userId === userId ? { ...t } : undefined;
      },
      async list(userId) {
        return [...trades.values()].filter((t) => t.userId === userId).sort((a, b) => b.openedAt - a.openedAt);
      },
      async update(id, userId, patch) {
        const t = trades.get(id);
        if (!t || t.userId !== userId) return undefined;
        const n = { ...t, ...patch };
        trades.set(id, n);
        return n;
      },
      async remove(id, userId) {
        const t = trades.get(id);
        if (!t || t.userId !== userId) return false;
        trades.delete(id);
        return true;
      },
    },
    zoneLog: {
      async append(e) {
        zoneLog.push({ ...e, id: randomUUID(), loggedAt: Date.now() });
        if (zoneLog.length > MAX_LOG) zoneLog.splice(0, zoneLog.length - MAX_LOG);
      },
      async recent(limit) {
        return zoneLog.slice(-limit).reverse();
      },
      async count() {
        return zoneLog.length;
      },
    },
    audit: {
      async append(e) {
        audit.push({ ...e, id: randomUUID(), at: Date.now() });
        if (audit.length > MAX_LOG) audit.splice(0, audit.length - MAX_LOG);
      },
      async recent(limit) {
        return audit.slice(-limit).reverse();
      },
    },
    zones: {
      async track(z) {
        if (tracked.has(z.key)) return false;
        tracked.set(z.key, { ...z, detectedAt: z.detectedAt ?? Date.now() });
        return true;
      },
      async open(limit) {
        return [...tracked.values()]
          .filter((z) => !z.outcome)
          .sort((a, b) => a.detectedAt - b.detectedAt)
          .slice(0, limit);
      },
      async resolve(key, outcome) {
        const z = tracked.get(key);
        if (z) z.outcome = outcome;
      },
      async list(q) {
        return [...tracked.values()]
          .filter((z) => matches(z, q))
          .sort((a, b) => b.detectedAt - a.detectedAt)
          .slice(0, q.limit ?? 1000);
      },
      async count(q) {
        return [...tracked.values()].filter((z) => matches(z, q)).length;
      },
      async get(key) {
        return tracked.get(key);
      },
    },
    drawings: {
      async list(userId, symbol) {
        return [...drawings.values()]
          .filter((d) => d.userId === userId && d.symbol === symbol)
          .sort((a, b) => a.createdAt - b.createdAt)
          .map(publicDrawing);
      },
      async count(userId, symbol) {
        return [...drawings.values()].filter((d) => d.userId === userId && d.symbol === symbol).length;
      },
      async get(id, userId) {
        const d = drawings.get(id);
        return d && d.userId === userId ? publicDrawing(d) : undefined;
      },
      async create(userId, d) {
        const now = Date.now();
        const row = { ...d, points: d.points.map((p) => ({ ...p })), id: randomUUID(), userId, createdAt: now, updatedAt: now };
        drawings.set(row.id, row);
        return publicDrawing(row);
      },
      async update(id, userId, points) {
        const d = drawings.get(id);
        if (!d || d.userId !== userId) return undefined;
        d.points = points.map((p) => ({ ...p }));
        d.updatedAt = Date.now();
        return publicDrawing(d);
      },
      async remove(id, userId) {
        const d = drawings.get(id);
        if (!d || d.userId !== userId) return false;
        drawings.delete(id);
        return true;
      },
      async clear(userId, symbol) {
        let n = 0;
        for (const [id, d] of drawings)
          if (d.userId === userId && d.symbol === symbol) {
            drawings.delete(id);
            n++;
          }
        return n;
      },
    },
    feedback: {
      async upsert(f) {
        const k = `${f.zoneKey}|${f.userId}`;
        const prev = feedback.get(k);
        const now = Date.now();
        const e: ZoneFeedbackEntry = {
          id: prev?.id ?? randomUUID(),
          zoneKey: f.zoneKey,
          userId: f.userId,
          useful: f.useful,
          bestFactor: f.bestFactor,
          comment: f.comment,
          createdAt: prev?.createdAt ?? now,
          updatedAt: now,
        };
        feedback.set(k, e);
        return e;
      },
      async get(zoneKey, userId) {
        return feedback.get(`${zoneKey}|${userId}`);
      },
      async remove(zoneKey, userId) {
        return feedback.delete(`${zoneKey}|${userId}`);
      },
      async list(q) {
        return [...feedback.values()]
          .map((f) => ({ ...f, zone: tracked.get(f.zoneKey)! }))
          .filter((f) => f.zone && (q.includeDemo || f.zone.provider !== "demo"))
          .sort((a, b) => b.createdAt - a.createdAt)
          .slice(0, q.limit ?? 5000);
      },
    },
  };
}
