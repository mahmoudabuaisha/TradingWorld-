"use client";
import { useState } from "react";
import { analyze, resolveOutcome, OUTCOME_VERSION, type Candle, type Zone } from "@tradingworld/analysis-engine";
import { findInstrument, type Timeframe } from "@tradingworld/shared";
import { api } from "@/lib/api";
import { Card, Failed, Field, fmt, Note, NumInput, Stat, useL } from "../ui/kit";
import { SymbolSelect, TimeframeSelect } from "../ui/form";

/** One zone followed for `horizon` bars. `outcome` is what happened first; `invalidated` is whether it was eventually closed through. */
interface Outcome {
  zone: Zone;
  detectedAt: number;
  outcome: "REACTED" | "INVALIDATED" | "TESTED" | "UNTOUCHED";
  invalidated: boolean;
  mfeAtr?: number;
  maeAtr?: number;
}

/**
 * Basic walk-forward zone backtest, executed in the browser with the SAME engine as production.
 * At every step the engine only sees candles[0..i] (no future data), then each new HIGH/MEDIUM zone is
 * followed for `horizon` bars to record its outcome, MFE and MAE in ATR units.
 */
const ZONE_WORDS: Record<string, [string, string]> = {
  HIGH: ["مرتفعة", "High"],
  MEDIUM: ["متوسطة", "Medium"],
  LOW: ["منخفضة", "Low"],
  ORDER_BLOCK: ["كتلة أوامر", "Order block"],
  FVG: ["فجوة قيمة عادلة", "Fair value gap"],
  SWEEP_RECLAIM: ["سحب سيولة ثم رجوع", "Sweep and reclaim"],
  HTF_LEVEL: ["مستوى فريم أعلى", "Higher timeframe level"],
};
export function ZoneTest() {
  const { L } = useL();
  const [symbol, setSymbol] = useState("XAUUSD");
  const [timeframe, setTimeframe] = useState<Timeframe>("15m");
  const [bars, setBars] = useState(2000);
  const [step, setStep] = useState(20);
  const [horizon, setHorizon] = useState(60);
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<Outcome[]>();
  const [error, setError] = useState<unknown>();

  const run = async () => {
    setBusy(true);
    setError(undefined);
    // let the button repaint: the loop below holds the main thread
    await new Promise((r) => setTimeout(r, 30));
    try {
      const { candles } = await api.candles(symbol, timeframe, bars);
      const inst = findInstrument(symbol)!;
      const seen = new Set<string>();
      const out: Outcome[] = [];
      for (let i = 400; i < candles.length - horizon; i += step) {
        const window = candles.slice(0, i);
        const r = analyze({ symbol, timeframe, candles: window, pricePrecision: inst.pricePrecision, now: window[i - 1]!.time });
        const atr = r.base.atr;
        for (const z of r.zones) {
          const key = `${z.origin}:${z.createdTime}:${z.direction}`;
          if (seen.has(key) || z.quality === "LOW") continue;
          seen.add(key);
          const future: Candle[] = candles.slice(i, i + horizon);
          // the same labelling rules as the live outcome tracker (engine resolveOutcome, OUTCOME_VERSION)
          const r = resolveOutcome(z, future, atr, horizon);
          const touched = r.firstTestIndex !== undefined;
          out.push({
            zone: z,
            detectedAt: window[i - 1]!.time,
            outcome: r.label,
            invalidated: r.invalidatedIndex !== undefined,
            mfeAtr: touched ? r.mfeAtr : undefined,
            maeAtr: touched ? r.maeAtr : undefined,
          });
        }
      }
      setRes(out);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  const group = (f: (o: Outcome) => string) => {
    const g: Record<string, Outcome[]> = {};
    for (const o of res ?? []) (g[f(o)] ??= []).push(o);
    return Object.entries(g).map(([k, v]) => {
      const touched = v.filter((o) => o.mfeAtr !== undefined);
      const avg = (f: (o: Outcome) => number) => (touched.length ? touched.reduce((s, o) => s + f(o), 0) / touched.length : undefined);
      return {
        k,
        n: v.length,
        touched: touched.length,
        reacted: v.filter((o) => o.outcome === "REACTED").length / v.length,
        invalid: v.filter((o) => o.invalidated).length / v.length,
        mfe: avg((o) => o.mfeAtr!),
        mae: avg((o) => o.maeAtr!),
      };
    });
  };
  const table = (title: string, rows: ReturnType<typeof group>) => (
    <Card key={title} title={title} pad={false}>
      <div className="overflow-x-auto">
        <table className="table">
          <thead>
            <tr>
              {[
                "",
                L("العدد", "Count"),
                L("لُمست", "Touched"),
                L("تفاعلت", "Reacted"),
                L("أُلغيت", "Invalidated"),
                "MFE (ATR)",
                "MAE (ATR)",
              ].map((h, i) => (
                <th key={i}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.k}>
                <td>{ZONE_WORDS[r.k] ? L(...ZONE_WORDS[r.k]!) : r.k}</td>
                <td className="num">{r.n}</td>
                <td className="num">{r.touched}</td>
                <td className="num text-up-ink">{Math.round(r.reacted * 100)}%</td>
                <td className="num text-down-ink">{Math.round(r.invalid * 100)}%</td>
                <td className="num">{fmt(r.mfe)}</td>
                <td className="num">{fmt(r.mae)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
  const pct = (f: (o: Outcome) => boolean) => `${Math.round(((res ?? []).filter(f).length / Math.max(1, res?.length ?? 0)) * 100)}%`;
  const num = (value: number, set: (n: number) => void, a: string, e: string, min: number, max: number) => (
    <Field label={L(a, e)}>
      <NumInput value={value} min={min} max={max} onChange={(v) => v && set(Math.min(max, Math.max(min, Math.round(v))))} />
    </Field>
  );
  return (
    <div className="space-y-4">
      <Card title={L("كيف تصرف السعر عند مناطق المحرك؟", "How did price behave at the engine's zones?")} icon="lab">
        <div className="grid grid-cols-2 items-end gap-3 md:grid-cols-6">
          <Field label={L("الأصل", "Instrument")}>
            <SymbolSelect value={symbol} onChange={setSymbol} />
          </Field>
          <Field label={L("الفريم", "Timeframe")}>
            <TimeframeSelect value={timeframe} onChange={(t) => setTimeframe(t as Timeframe)} />
          </Field>
          {num(bars, setBars, "عدد الشموع", "Bars", 500, 5000)}
          {num(step, setStep, "الخطوة", "Step", 1, 200)}
          {num(horizon, setHorizon, "مدى المتابعة", "Horizon", 5, 500)}
          <button className="btn" disabled={busy} onClick={() => void run()}>
            {busy ? L("يعمل…", "Running…") : L("تشغيل", "Run")}
          </button>
        </div>
        <Note className="mt-3">
          {L(
            "عند كل خطوة يرى المحرك الشموع السابقة فقط، ثم نتابع المنطقة لمعرفة ما حدث بعدها.",
            "At each step the engine sees only past bars; the zone is then followed to learn what happened.",
          )}
        </Note>
      </Card>
      {!!error && <Failed error={error} retry={() => void run()} />}
      {res && (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat label={L("مناطق", "Zones")} value={<span className="num">{res.length}</span>} sub={OUTCOME_VERSION} />
            <Stat
              label={L("تفاعلت", "Reacted")}
              value={<span className="num">{pct((o) => o.outcome === "REACTED")}</span>}
              sub={L("إغلاق 1 ATR بعيدًا بعد اللمس", "A close 1 ATR away after a touch")}
            />
            <Stat
              label={L("أُلغيت", "Invalidated")}
              value={<span className="num">{pct((o) => o.invalidated)}</span>}
              sub={L("إغلاق خلف حدها البعيد", "A close through the far edge")}
            />
            <Stat label={L("لم تُلمس", "Untouched")} value={<span className="num">{pct((o) => o.outcome === "UNTOUCHED")}</span>} />
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            {table(
              L("حسب الجودة", "By quality"),
              group((o) => o.zone.quality),
            )}
            {table(
              L("حسب النوع", "By origin"),
              group((o) => o.zone.origin),
            )}
          </div>
        </>
      )}
    </div>
  );
}
