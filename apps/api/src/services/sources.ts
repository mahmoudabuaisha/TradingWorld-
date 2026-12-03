import type { Candle } from "@tradingworld/analysis-engine";
import {
  BROKER_SOURCES,
  SOURCE_LABELS,
  TIMEFRAME_SECONDS,
  type Instrument,
  type ProviderId,
  type SourceRow,
  type SourcesResponse,
  type Timeframe,
} from "@tradingworld/shared";
import type { ProviderRegistry } from "../providers/registry.js";
import { describeError } from "../providers/support/status.js";

/** bars compared: enough to average out a single odd quote, few enough to stay inside every source's cache */
const WINDOW = 120;

const NOT_CONFIGURED = { ar: "لم يُفعَّل على الخادم بعد", en: "Not set up on the server yet" };
const NO_SYMBOL = { ar: "لا يوفّر هذا الرمز", en: "Does not carry this instrument" };
const FXCM_PLANNED = {
  ar: "FXCM أوقفت واجهتها البرمجية المباشرة: يحتاج جسر ForexConnect (مرحلة لاحقة)",
  en: "FXCM retired its REST API: needs a ForexConnect bridge (a later stage)",
};

const ORDER: SourceRow["id"][] = ["oanda", "forexcom", "fxcm", "capitalcom"];

/** close − reference close over the bars both series have that ended before `finishedBefore` (s) */
export function closeDifference(series: Candle[], reference: Candle[], finishedBefore: number, step = 0): SourceRow["diff"] {
  const ref = new Map(reference.map((c) => [c.time, c.close]));
  let sum = 0;
  let sumPct = 0;
  let max = 0;
  let bars = 0;
  let last = 0;
  for (const c of series) {
    const r = ref.get(c.time);
    if (r === undefined || c.time + step > finishedBefore) continue;
    const d = c.close - r;
    sum += Math.abs(d);
    sumPct += r ? Math.abs(d / r) * 100 : 0;
    max = Math.max(max, Math.abs(d));
    last = d;
    bars++;
  }
  return bars ? { last, meanAbs: sum / bars, maxAbs: max, meanAbsPct: sumPct / bars, bars } : undefined;
}

/**
 * DATA-03 — the sources of one instrument side by side: which can be chosen, each one's feed state and last price,
 * and its distance from the reference. Every read goes through the sources' caches, so asking costs the brokers
 * nothing beyond what an open chart already does.
 */
export async function compareSources(
  registry: ProviderRegistry,
  instrument: Instrument,
  timeframe: Timeframe,
  reference?: ProviderId,
  now: () => number = Date.now,
): Promise<SourcesResponse> {
  const def = registry.for(instrument);
  const selectable = registry.selectable(instrument);
  const ref = (reference && selectable.find((p) => p.id === reference)) || def;
  const step = TIMEFRAME_SECONDS[timeframe];
  // only bars that have closed are compared: forming ones differ by when each was read
  const nowSec = Math.floor(now() / 1000);

  const series = new Map<ProviderId, Candle[] | Error>();
  await Promise.all(
    selectable.map(async (p) => {
      try {
        series.set(p.id, await p.getCandles(instrument, timeframe, WINDOW));
      } catch (e) {
        series.set(p.id, e as Error);
      }
    }),
  );
  const refBars = series.get(ref.id);

  const rows: SourceRow[] = selectable.map((p) => {
    const bars = series.get(p.id);
    const row: SourceRow = {
      id: p.id,
      ...SOURCE_LABELS[p.id],
      available: true,
      isDefault: p === def,
      feed: registry.feed(instrument, now(), p === def ? undefined : p.id),
      price: p.price,
    };
    if (bars instanceof Error || !bars) return { ...row, error: bars ? describeError(bars) : "no data" };
    const last = bars[bars.length - 1];
    if (last) row.last = { time: last.time, close: last.close };
    if (p !== ref && Array.isArray(refBars)) row.diff = closeDifference(bars, refBars, nowSec, step);
    return row;
  });

  // the brokers that cannot be chosen are listed too, each with its reason: a missing source is a visible fact
  for (const id of BROKER_SOURCES) {
    if (rows.some((r) => r.id === id)) continue;
    const reason = registry.get(id) ? NO_SYMBOL : NOT_CONFIGURED;
    rows.push({ id, ...SOURCE_LABELS[id], available: false, isDefault: false, reason });
  }
  rows.push({ id: "fxcm", ...SOURCE_LABELS.fxcm, available: false, isDefault: false, reason: FXCM_PLANNED });
  // the default first, then the brokers in one fixed order whatever is configured
  const rank = (r: SourceRow) => (r.isDefault ? -1 : ORDER.indexOf(r.id) < 0 ? ORDER.length : ORDER.indexOf(r.id));
  rows.sort((x, y) => rank(x) - rank(y));

  return {
    symbol: instrument.symbol,
    timeframe,
    reference: ref.id,
    default: def.id,
    sources: rows,
    generatedAt: Math.floor(now() / 1000),
  };
}
