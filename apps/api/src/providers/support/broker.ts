import { aggregate, bucketStart, type Candle } from "@tradingworld/analysis-engine";
import {
  TIMEFRAME_SECONDS,
  type Instrument,
  type PriceSide,
  type ProviderId,
  type ProviderStatus,
  type Timeframe,
} from "@tradingworld/shared";
import type { CandleUpdate, MarketDataProvider } from "../types.js";
import { RateBudget } from "./rateBudget.js";
import { buildStatus, describeError, type FeedClock } from "./status.js";

/** One quote from a broker's price stream, already reduced to the configured side. `time` is seconds (fractions kept). */
export interface Tick {
  price: number;
  time: number;
}

/** bid / ask / mid of one quote */
export const sidePrice = (bid: number, ask: number, side: PriceSide): number =>
  side === "bid" ? bid : side === "ask" ? ask : (bid + ask) / 2;

export interface BrokerSpec {
  id: ProviderId;
  /** timeframes the broker has no bars for, each built from a lower one it does have */
  derived: Partial<Record<Timeframe, Timeframe>>;
  /** most bars one request returns */
  pageSize: number;
  /** requests per second the adapter allows itself */
  requestsPerSecond: number;
  /** the adapter has a price stream (else the forming bar is polled) */
  streaming: boolean;
}

export interface BrokerOptions {
  price?: PriceSide;
  /** the account's data agreement covers showing these prices to the public */
  licensed?: boolean;
  plan?: string;
  /** without a stream: how often the last bars are re-read */
  pollSeconds?: number;
  /** with a stream: how often the forming bar is re-read from the broker, so ticks never drift from its own bar */
  resyncSeconds?: number;
  now?: () => number;
}

const NOMINAL_STEP = (tf: Timeframe) => (tf === "1M" ? 28 * 86400 : TIMEFRAME_SECONDS[tf]);

/**
 * DATA-03 — what every broker adapter shares. The rule that keeps a chart equal to the broker's own:
 * bars are the broker's bars. History and the forming bar are read from its candle endpoint with its own
 * alignment (OANDA's day starts 17:00 New York, not 00:00 UTC); the price stream only moves the forming bar
 * between reads, and when a bar ends the finished one is taken from the broker again, not from our ticks.
 */
export abstract class BrokerProvider implements MarketDataProvider {
  readonly id: ProviderId;
  readonly price: PriceSide;
  readonly budget: RateBudget;
  protected readonly clock: FeedClock;
  protected readonly now: () => number;
  private readonly live = new Map<string, LiveSeries>();

  constructor(
    protected readonly spec: BrokerSpec,
    private readonly base: BrokerOptions,
  ) {
    this.id = spec.id;
    this.price = base.price ?? "mid";
    this.now = base.now ?? Date.now;
    this.budget = new RateBudget(spec.requestsPerSecond, 1000, this.now);
    this.clock = { transport: spec.streaming ? "ws" : "poll", pollSeconds: spec.streaming ? undefined : (base.pollSeconds ?? 5) };
  }

  abstract supports(i: Instrument): boolean;
  /** Up to `count` of the broker's own bars, ascending, ending before `to` (s, exclusive) or at the forming bar. One page. */
  protected abstract nativeBars(i: Instrument, tf: Timeframe, count: number, to?: number): Promise<Candle[]>;
  /** Start the price stream for an instrument. Polling adapters keep this default: no stream, the forming bar is re-read. */
  protected ticks(_i: Instrument, _onTick: (t: Tick) => void): (() => void) | undefined {
    return undefined;
  }

  async getCandles(i: Instrument, tf: Timeframe, limit: number, to?: number): Promise<Candle[]> {
    const lower = this.spec.derived[tf];
    if (lower) {
      const ratio = Math.ceil((tf === "1M" ? 31 * 86400 : TIMEFRAME_SECONDS[tf]) / TIMEFRAME_SECONDS[lower]);
      const base = await this.getCandles(i, lower, Math.min(20_000, limit * ratio + ratio), to);
      return aggregate(base, tf).slice(-limit);
    }
    try {
      const out: Candle[] = [];
      let cursor = to;
      for (let page = 0; page < 40 && out.length < limit; page++) {
        const want = Math.min(this.spec.pageSize, limit - out.length);
        await this.budget.take(1);
        const raw = await this.nativeBars(i, tf, want, cursor);
        const batch = cursor === undefined ? raw : raw.filter((c) => c.time < cursor!);
        if (!batch.length) break;
        out.unshift(...batch.slice(-want));
        if (batch.length < want) break;
        cursor = batch[0]!.time;
      }
      this.clock.lastUpdate = this.now();
      const last = out[out.length - 1];
      if (last && to === undefined) this.clock.lastEventTime = last.time;
      return out;
    } catch (e) {
      this.fail(describeError(e));
      throw e;
    }
  }

  /** One upstream series per (symbol, timeframe) however many charts watch it. */
  subscribe(i: Instrument, tf: Timeframe, onUpdate: (u: CandleUpdate) => void): () => void {
    const key = `${i.symbol}:${tf}`;
    let series = this.live.get(key);
    if (!series) {
      series = new LiveSeries(this, i, tf);
      this.live.set(key, series);
      series.start();
    }
    series.handlers.add(onUpdate);
    const s = series;
    return () => {
      s.handlers.delete(onUpdate);
      if (!s.handlers.size) {
        s.stop();
        if (this.live.get(key) === s) this.live.delete(key);
      }
    };
  }

  status(): ProviderStatus {
    return buildStatus(
      this.id,
      this.clock,
      { licensed: this.base.licensed ?? false, plan: this.base.plan, budget: this.budget.snapshot() },
      this.now(),
    );
  }

  close(): void {
    for (const s of this.live.values()) s.stop();
    this.live.clear();
  }

  protected fail(message: string): void {
    this.clock.lastError = message;
    this.clock.lastErrorAt = this.now();
  }

  /** called by the stream of an adapter for every quote, whoever listens */
  protected sawTick(t: Tick): void {
    const receivedAt = this.now();
    this.clock.lastUpdate = receivedAt;
    this.clock.lastEventTime = Math.floor(t.time);
    this.clock.latencyMs = Math.max(0, receivedAt - Math.round(t.time * 1000));
  }

  // what LiveSeries needs from its adapter
  /** @internal */ _ticks(i: Instrument, onTick: (t: Tick) => void): (() => void) | undefined {
    return this.ticks(i, onTick);
  }
  /** @internal */ get _timing() {
    return { poll: (this.base.pollSeconds ?? 5) * 1000, resync: (this.base.resyncSeconds ?? 30) * 1000, now: this.now };
  }
  /** @internal */ _derived(tf: Timeframe): boolean {
    return !!this.spec.derived[tf];
  }
}

/**
 * The forming bar of one series. It is the broker's bar: read at the start, re-read every `resync` seconds and
 * whenever a quote falls past its end. Between reads, quotes move its high, low and close.
 */
class LiveSeries {
  readonly handlers = new Set<(u: CandleUpdate) => void>();
  private forming?: Candle;
  private busy = false;
  private stopped = false;
  private offTicks?: () => void;
  private timer?: NodeJS.Timeout;
  /** quotes that arrived while the broker's bar was being read: applied again on top of it */
  private during: Tick[] = [];
  /** the new bar was opened from a quote before the broker showed it */
  private provisional = false;
  private nextRollCheck = 0;
  private rollWait = 2000;

  constructor(
    private readonly owner: BrokerProvider,
    private readonly i: Instrument,
    private readonly tf: Timeframe,
  ) {}

  start(): void {
    const t = this.owner._timing;
    this.offTicks = this.owner._ticks(this.i, (tick) => this.onTick(tick));
    this.timer = setInterval(() => void this.sync(), this.offTicks ? t.resync : t.poll);
    this.timer.unref?.();
    void this.sync();
  }

  stop(): void {
    this.stopped = true;
    this.offTicks?.();
    if (this.timer) clearInterval(this.timer);
  }

  private emit(candle: Candle, closed: boolean, eventTime = candle.time): void {
    const u: CandleUpdate = {
      symbol: this.i.symbol,
      timeframe: this.tf,
      candle: { ...candle },
      closed,
      receivedAt: this.owner._timing.now(),
      eventTime,
    };
    for (const h of this.handlers) h(u);
  }

  /** Read the last two bars from the broker and reconcile the forming bar with them. */
  async sync(): Promise<void> {
    if (this.busy || this.stopped) return;
    this.busy = true;
    this.during = [];
    try {
      const tail = await this.owner.getCandles(this.i, this.tf, 2);
      if (this.stopped) return;
      const last = tail[tail.length - 1];
      const prev = tail[tail.length - 2];
      if (!last) return;
      const mine = this.forming;
      if (!mine) {
        this.forming = { ...last };
      } else if (last.time > mine.time) {
        // the bar ended: the finished one is the broker's (when it still shows it), then any bar we never saw forming
        this.emit(prev && prev.time === mine.time ? prev : mine, true);
        if (prev && prev.time > mine.time) this.emit(prev, true);
        this.forming = { ...last };
        this.provisional = false;
        this.rollWait = 2000;
      } else if (last.time === mine.time) {
        // same bar: the broker's values win; a bar we opened ourselves also gets its predecessor's final values
        if (this.provisional && prev) this.emit(prev, true);
        this.forming = { ...last };
        this.provisional = false;
      } else {
        return; // we are one bar ahead of the broker's endpoint: keep ours until it catches up
      }
      for (const t of this.during) this.apply(t);
      this.emit(this.forming!, false);
    } catch {
      /* status() carries the error; the next tick of the timer tries again */
    } finally {
      this.busy = false;
      this.during = [];
    }
  }

  private apply(t: Tick): void {
    const f = this.forming;
    if (!f || t.time < f.time) return;
    f.high = Math.max(f.high, t.price);
    f.low = Math.min(f.low, t.price);
    f.close = t.price;
  }

  private onTick(t: Tick): void {
    if (this.stopped) return;
    if (this.busy) this.during.push(t);
    const f = this.forming;
    if (!f || t.time < f.time) return;
    const step = NOMINAL_STEP(this.tf);
    if (t.time >= f.time + step) {
      const now = this.owner._timing.now();
      // an intraday bar that follows straight on: open it now, the broker's values replace ours in a moment.
      // After a pause (weekend, daily break) or on calendar bars the start is the broker's to say, so we only ask.
      const contiguous = TIMEFRAME_SECONDS[this.tf] < 86400 && t.time < f.time + 2 * step && !this.busy;
      if (contiguous) {
        this.emit(f, true, t.time);
        const start = this.owner._derived(this.tf) ? bucketStart(Math.floor(t.time), this.tf) : f.time + step;
        this.forming = { time: start, open: t.price, high: t.price, low: t.price, close: t.price, volume: 0 };
        this.provisional = true;
        this.emit(this.forming, false, t.time);
        this.nextRollCheck = now + 1500;
        setTimeout(() => void this.sync(), 1500).unref?.();
        return;
      }
      if (now >= this.nextRollCheck) {
        this.nextRollCheck = now + this.rollWait;
        this.rollWait = Math.min(30_000, this.rollWait * 2);
        void this.sync();
      }
      // until the broker shows a newer bar this one is still the last it has
    }
    this.apply(t);
    this.emit(f, false, t.time);
  }
}
