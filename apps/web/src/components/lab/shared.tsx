"use client";
import { useState } from "react";
import { TEST_WARNINGS, type BacktestResult } from "@tradingworld/analysis-engine";
import { costsSchema, describeCondition, findInstrument, type StrategyRules, type TestCosts, type Timeframe } from "@tradingworld/shared";
import { LineChart } from "../ui/charts";
import { Card, Field, fmt, Note, NumInput, Rows, signClass, signed, signTone, Stat, Stats, useDates, useL } from "../ui/kit";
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
/** as many decimals as the size of the price calls for */
const price = (v: number) => +v.toFixed(v >= 500 ? 2 : v >= 20 ? 3 : 5);
export function ResultPanel({ r, source, rules }: { r: BacktestResult; source: string; rules?: StrategyRules }) {
  const { L, T } = useL();
  const d = useDates();
  const [all, setAll] = useState(false);
  const p = r.all;
  let run = 0;
  const curve = r.trades.map((t) => ({ t: t.closedAt * 1000, value: +(run += t.r).toFixed(2) }));
  const cutAt = r.trades.findIndex((t) => t.sample === "out");
  const pc = (x: number | null) => (x === null ? "—" : `${fmt(x * 100, 1)}%`);
  return (
    <div className="space-y-6">
      {r.warnings.map((w) => (
        <Note key={w} tone="warn">
          {T(TEST_WARNINGS[w])}
        </Note>
      ))}
      <Stats>
        <Stat label={L("مجموع R", "Total R")} tone={signTone(p.totalR)} value={<span className="num">{signed(p.totalR)}</span>} />
        <Stat label={L("متوسط R", "Average R")} tone={signTone(p.avgR)} value={<span className="num">{signed(p.avgR)}</span>} />
        <Stat label={L("نسبة النجاح", "Win rate")} value={<span className="num">{pc(p.winRate)}</span>} />
        <Stat label={L("معامل الربح", "Profit factor")} value={<span className="num">{fmt(p.profitFactor)}</span>} />
        <Stat label={L("أقصى تراجع", "Drawdown")} value={<span className="num">{fmt(p.maxDrawdownR)}R</span>} />
        <Stat label={L("صفقات", "Trades")} value={<span className="num">{p.n}</span>} sub={`${r.signals} ${L("إشارة", "signals")}`} />
      </Stats>
      {curve.length > 1 && (
        <LineChart
          points={curve}
          height={320}
          unit="R"
          zero
          label={L("تراكم R", "Cumulative R")}
          from={cutAt > 0 ? { at: cutAt, label: L("خارج العينة", "Out of sample") } : undefined}
        />
      )}
      {(r.inSample || r.outOfSample) && (
        <div className="grid grid-cols-2 divide-x divide-hair border-y border-hair rtl:divide-x-reverse">
          {(
            [
              [r.inSample, L("داخل العينة", "In sample"), L("بيانات رأتها الشروط", "Data the rules were shaped on")],
              [r.outOfSample, L("خارج العينة", "Out of sample"), L("بيانات لم ترها", "Data they never saw")],
            ] as const
          ).map(([x, name, what], i) => (
            <section key={name} className={`min-w-0 py-3 ${i ? "ps-4 md:ps-6" : "pe-4 md:pe-6"}`}>
              <h3 className="font-semibold">{name}</h3>
              <p className="text-xs text-ink-2">{what}</p>
              {x ? (
                <>
                  <p className={`num mt-2 text-2xl font-semibold ${signClass(x.avgR)}`}>{signed(x.avgR)}R</p>
                  <p className="text-xs text-ink-2">{L("متوسط الصفقة", "per trade")}</p>
                  <Rows
                    className="mt-1"
                    rows={[
                      [L("صفقات", "Trades"), x.n],
                      [L("نسبة النجاح", "Win rate"), pc(x.winRate)],
                      [L("مجموع R", "Total R"), signed(x.totalR)],
                      [L("أقصى تراجع", "Drawdown"), `${fmt(x.maxDrawdownR)}R`],
                    ]}
                  />
                </>
              ) : (
                <p className="mt-2 text-sm text-ink-2">{L("لا صفقات هنا.", "No trades here.")}</p>
              )}
            </section>
          ))}
        </div>
      )}
      <Card title={L("بصمة الاختبار", "Test fingerprint")}>
        <p className="text-sm text-ink-2">
          {L("من", "From")} {d.full(r.from * 1000)} {L("إلى", "to")} {d.full(r.to * 1000)}, <span className="num">{r.bars}</span>{" "}
          {L("شمعة من", "bars from")} {source}
        </p>
        <p className="num mt-1 text-xs text-ink-3" dir="ltr">
          data {r.dataHash} engine {r.engineVersion}
        </p>
        <p className="mt-1 text-xs text-ink-3">
          {L(
            "نفس البصمة تعني نفس الشموع، فإعادة الاختبار تعطي نفس النتيجة. القرار على إغلاق الشمعة والدخول على افتتاح التالية.",
            "The same fingerprint means the same bars, so running again gives the same result. Decisions use a bar's close; entry is the next bar's open.",
          )}
        </p>
        {rules && <p className="mt-2 text-xs text-ink-2">{rules.all.map((c) => T(describeCondition(c))).join(L("، ", ", "))}</p>}
      </Card>
      {r.trades.length > 0 && (
        <Card
          title={L("الصفقات الافتراضية", "Simulated trades")}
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
                    <td className="num">{price(t.entry)}</td>
                    <td className="num">{price(t.stop)}</td>
                    <td className="num">{price(t.target)}</td>
                    <td className="num">
                      {price(t.exit)}{" "}
                      <span className="text-xs text-ink-3">
                        {{ stop: L("وقف", "stop"), target: L("هدف", "target"), time: L("وقت", "time"), end: L("نهاية", "end") }[t.reason]}
                      </span>
                    </td>
                    <td className={`num ${signClass(t.r)}`}>{signed(t.r)}</td>
                    <td className="text-xs">{SESSION_WORDS[t.session] ? L(...SESSION_WORDS[t.session]!) : t.session}</td>
                    <td className="text-xs text-ink-3">{t.sample === "in" ? L("داخل", "in") : L("خارج", "out")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
      <p className="text-xs text-ink-2">
        {L("النتائج التاريخية لا تضمن أداء المستقبل.", "Past results don't guarantee future performance.")}
      </p>
    </div>
  );
}
