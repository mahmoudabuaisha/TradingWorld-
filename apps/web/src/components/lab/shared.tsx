"use client";
import { useState } from "react";
import { TEST_WARNINGS, type BacktestResult } from "@tradingworld/analysis-engine";
import { costsSchema, describeCondition, findInstrument, type StrategyRules, type TestCosts, type Timeframe } from "@tradingworld/shared";
import { Icon } from "../Icon";
import { LineChart } from "../ui/charts";
import { Card, Field, fmt, Note, NumInput, signClass, signTone, Stat, useDates, useL } from "../ui/kit";
import { SymbolSelect, TimeframeSelect } from "../ui/form";
import { SESSION_WORDS } from "../journal/trades";

export interface Setup {
  symbol: string;
  timeframe: Timeframe;
  bars: number;
  split: number;
  costs: TestCosts;
}
export const START: Setup = { symbol: "XAUUSD", timeframe: "1h", bars: 2000, split: 0.3, costs: costsSchema.parse({}) };
export interface TestAnswer {
  symbol: string;
  timeframe: Timeframe;
  source: string;
  costs: TestCosts;
  results: { name: string; rules: StrategyRules; result: BacktestResult }[];
  ms: number;
}
/** Market, history, costs and the share of history kept unseen: one form, used by every test. */
export function SetupFields({ value: v, onChange }: { value: Setup; onChange: (s: Setup) => void }) {
  const { L } = useL();
  const pip = findInstrument(v.symbol)?.pipSize ?? 1;
  const cost = (k: keyof TestCosts, a: string, e: string) => (
    <Field label={L(a, e)}>
      <NumInput
        value={+(v.costs[k] / pip).toFixed(4)}
        min={0}
        onChange={(x) => onChange({ ...v, costs: { ...v.costs, [k]: (x ?? 0) * pip } })}
      />
    </Field>
  );
  return (
    <div className="grid grid-cols-2 gap-3">
      <Field label={L("الأصل", "Instrument")}>
        <SymbolSelect value={v.symbol} onChange={(symbol) => onChange({ ...v, symbol, costs: costsSchema.parse({}) })} />
      </Field>
      <Field label={L("الفريم", "Timeframe")}>
        <TimeframeSelect value={v.timeframe} onChange={(t) => onChange({ ...v, timeframe: t as Timeframe })} />
      </Field>
      <Field label={L("عدد الشموع", "Bars")}>
        <NumInput value={v.bars} min={200} max={5000} onChange={(x) => x && onChange({ ...v, bars: Math.round(x) })} />
      </Field>
      <Field label={L("خارج العينة %", "Out of sample %")}>
        <NumInput
          value={Math.round(v.split * 100)}
          min={0}
          max={90}
          onChange={(x) => onChange({ ...v, split: Math.min(90, Math.max(0, x ?? 0)) / 100 })}
        />
      </Field>
      {cost("spread", "السبريد (نقاط)", "Spread (pips)")}
      {cost("slippage", "الانزلاق (نقاط)", "Slippage (pips)")}
      {cost("commission", "العمولة (نقاط)", "Commission (pips)")}
    </div>
  );
}
export const testBody = (s: Setup, variants: { name: string; rules: StrategyRules }[]) => ({
  ...s,
  bars: Math.min(5000, Math.max(200, s.bars)),
  variants,
});
export function ResultPanel({ r, source, rules }: { r: BacktestResult; source: string; rules?: StrategyRules }) {
  const { L, T } = useL();
  const d = useDates();
  const [all, setAll] = useState(false);
  const p = r.all;
  let run = 0;
  const curve = r.trades.map((t) => ({ t: t.closedAt * 1000, value: +(run += t.r).toFixed(2) }));
  const pc = (x: number | null) => (x === null ? "—" : `${fmt(x * 100, 1)}%`);
  return (
    <div className="space-y-4">
      {r.warnings.map((w) => (
        <Note key={w} tone="warn">
          {T(TEST_WARNINGS[w])}
        </Note>
      ))}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label={L("صفقات", "Trades")} value={<span className="num">{p.n}</span>} sub={`${r.signals} ${L("إشارة", "signals")}`} />
        <Stat label={L("نسبة النجاح", "Win rate")} value={<span className="num">{pc(p.winRate)}</span>} />
        <Stat label={L("متوسط R", "Average R")} tone={signTone(p.avgR)} value={<span className="num">{fmt(p.avgR)}</span>} />
        <Stat label={L("مجموع R", "Total R")} tone={signTone(p.totalR)} value={<span className="num">{fmt(p.totalR)}</span>} />
        <Stat label={L("أقصى تراجع", "Drawdown")} value={<span className="num">{fmt(p.maxDrawdownR)}R</span>} />
        <Stat label={L("معامل الربح", "Profit factor")} value={<span className="num">{fmt(p.profitFactor)}</span>} />
        <Stat
          label={L("داخل العينة", "In sample")}
          tone={signTone(r.inSample?.avgR)}
          value={<span className="num">{r.inSample ? `${fmt(r.inSample.avgR)}R` : "—"}</span>}
          sub={r.inSample && `n=${r.inSample.n}`}
        />
        <Stat
          label={L("خارج العينة", "Out of sample")}
          tone={signTone(r.outOfSample?.avgR)}
          value={<span className="num">{r.outOfSample ? `${fmt(r.outOfSample.avgR)}R` : "—"}</span>}
          sub={r.outOfSample && `n=${r.outOfSample.n}`}
        />
      </div>
      {curve.length > 1 && (
        <Card title={L("تراكم R", "Cumulative R")} icon="trend">
          <LineChart points={curve} unit="R" zero label={L("تراكم R", "Cumulative R")} />
        </Card>
      )}
      <Card title={L("بصمة الاختبار", "Test fingerprint")} icon="lock">
        <p className="text-sm text-ink-2">
          {d.full(r.from * 1000)} ← {d.full(r.to * 1000)} · <span className="num">{r.bars}</span> {L("شمعة", "bars")} · {source}
        </p>
        <p className="num mt-1 text-xs text-ink-3" dir="ltr">
          data {r.dataHash} · engine {r.engineVersion}
        </p>
        <p className="mt-1 text-xs text-ink-3">
          {L(
            "نفس البصمة تعني نفس الشموع، فإعادة الاختبار تعطي نفس النتيجة. القرار على إغلاق الشمعة والدخول على افتتاح التالية.",
            "The same fingerprint means the same bars, so running again gives the same result. Decisions use a bar's close; entry is the next bar's open.",
          )}
        </p>
        {rules && <p className="mt-2 text-xs text-ink-2">{rules.all.map((c) => T(describeCondition(c))).join(" · ")}</p>}
      </Card>
      {r.trades.length > 0 && (
        <Card
          title={L("الصفقات الافتراضية", "Simulated trades")}
          icon="journal"
          pad={false}
          actions={
            r.trades.length > 15 && (
              <button className="btn-ghost" onClick={() => setAll(!all)}>
                {all ? L("أقل", "Fewer") : L("الكل", "All")}
              </button>
            )
          }
        >
          <div className="max-h-[480px] overflow-auto">
            <table className="table">
              <thead>
                <tr>
                  {[
                    L("الدخول", "Entered"),
                    L("الاتجاه", "Side"),
                    L("السعر", "Entry"),
                    L("الوقف", "Stop"),
                    L("الهدف", "Target"),
                    L("الخروج", "Exit"),
                    "R",
                    L("الجلسة", "Session"),
                    L("العينة", "Sample"),
                  ].map((h) => (
                    <th key={h}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {(all ? r.trades : r.trades.slice(-15)).map((t) => (
                  <tr key={`${t.openedAt}${t.dir}`}>
                    <td className="whitespace-nowrap text-xs">{d.full(t.openedAt * 1000)}</td>
                    <td className={t.dir === 1 ? "text-up-ink" : "text-down-ink"}>{t.dir === 1 ? L("شراء", "Long") : L("بيع", "Short")}</td>
                    <td className="num">{+t.entry.toFixed(5)}</td>
                    <td className="num">{+t.stop.toFixed(5)}</td>
                    <td className="num">{+t.target.toFixed(5)}</td>
                    <td className="num">
                      {+t.exit.toFixed(5)}{" "}
                      <span className="text-xs text-ink-3">
                        {{ stop: L("وقف", "stop"), target: L("هدف", "target"), time: L("وقت", "time"), end: L("نهاية", "end") }[t.reason]}
                      </span>
                    </td>
                    <td className={`num ${signClass(t.r)}`}>{fmt(t.r)}</td>
                    <td className="text-xs">{SESSION_WORDS[t.session] ? L(...SESSION_WORDS[t.session]!) : t.session}</td>
                    <td className="text-xs text-ink-3">{t.sample === "in" ? L("داخل", "in") : L("خارج", "out")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
      <p className="flex items-center gap-1.5 text-xs text-ink-3">
        <Icon name="info" size={13} />
        {L("النتائج التاريخية لا تضمن أداء المستقبل.", "Past results don't guarantee future performance.")}
      </p>
    </div>
  );
}
