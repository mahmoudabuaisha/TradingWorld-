"use client";
import { useMemo, useState } from "react";
import { MIN_SAMPLE, type Bucket, type Performance } from "@tradingworld/shared";
import { useApi } from "@/hooks/useApi";
import { useApp } from "@/store/useApp";
import { LineChart } from "../ui/charts";
import { Card, Empty, Failed, fmt, Loading, money, Note, PageHead, Private, Segments, signClass, signTone, Stat, useL } from "../ui/kit";
import { ModeTabs, type Mode } from "./JournalView";
import { SESSION_WORDS, type DemoAcc } from "./trades";

export type Range = "day" | "week" | "month" | "year" | "all";
export function RangeTabs({ value, onChange }: { value: Range; onChange: (r: Range) => void }) {
  const { L } = useL();
  return (
    <Segments
      label={L("الفترة", "Period")}
      value={value}
      onChange={onChange}
      items={[
        { id: "day", label: L("يوم", "Day") },
        { id: "week", label: L("أسبوع", "Week") },
        { id: "month", label: L("شهر", "Month") },
        { id: "year", label: L("سنة", "Year") },
        { id: "all", label: L("الكل", "All") },
      ]}
    />
  );
}
const DAYS: Record<Range, number | undefined> = { day: 1, week: 7, month: 30, year: 365, all: undefined };
/** s, rounded to the hour so the address does not change on every render */
export const since = (r: Range) => (DAYS[r] ? Math.floor((Date.now() / 1000 - DAYS[r]! * 86400) / 3600) * 3600 : undefined);
function Table({ rows, name, unit }: { rows: Bucket[]; name: string; unit: string }) {
  const { L } = useL();
  if (!rows.length) return <p className="p-4 text-sm text-ink-3">{L("لا بيانات", "No data")}</p>;
  return (
    <div className="overflow-x-auto">
      <table className="table">
        <thead>
          <tr>
            <th>{name}</th>
            <th>{L("العدد", "Trades")}</th>
            <th>{L("النجاح", "Win rate")}</th>
            <th>{L("متوسط R", "Avg R")}</th>
            <th>{L("الصافي", "Net")}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((b) => (
            <tr key={b.key} className={b.n < 5 ? "text-ink-3" : ""}>
              <td>{SESSION_WORDS[b.key] ? L(...SESSION_WORDS[b.key]!) : b.key || "—"}</td>
              <td className="num">{b.n}</td>
              <td className="num">{b.winRate === null ? "—" : `${fmt(b.winRate * 100, 0)}%`}</td>
              <td className={`num ${signClass(b.avgR)}`}>{fmt(b.avgR)}</td>
              <td className={`num ${signClass(b.net)}`}>{b.net === null ? "—" : money(b.net, unit, true)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
export function PerformancePanel({ compact }: { compact?: boolean }) {
  const { L } = useL();
  const token = useApp((s) => s.token);
  const [mode, setMode] = useState<Mode>("demo");
  const [range, setRange] = useState<Range>("all");
  const [f, setF] = useState({ symbol: "", strategy: "", session: "", timeframe: "", accountId: "" });
  const accounts = useApi<{ accounts: DemoAcc[] }>(token && mode === "demo" ? "/demo/accounts" : null);
  const path = useMemo(() => {
    const p = new URLSearchParams({ mode });
    const from = since(range);
    if (from) p.set("from", String(from));
    for (const [k, v] of Object.entries(f)) if (v && (k !== "accountId" || mode === "demo")) p.set(k, v);
    return `/performance?${p.toString()}`;
  }, [mode, range, f]);
  const q = useApi<{ performance: Performance; options: { symbols: string[]; strategies: string[]; timeframes: string[] } }>(
    token ? path : null,
  );
  const p = q.data?.performance;
  const unit =
    (mode === "demo" && accounts.data?.accounts.find((a) => a.id === f.accountId)?.currency) ||
    accounts.data?.accounts[0]?.currency ||
    "USD";
  const pick = (k: keyof typeof f, name: string, list: [string, string][]) => (
    <select className="input w-auto min-w-[130px]" aria-label={name} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })}>
      <option value="">{name}</option>
      {list.map(([id, t]) => (
        <option key={id} value={id}>
          {t}
        </option>
      ))}
    </select>
  );
  const same = (l: string[] = []) => l.map((x): [string, string] => [x, x]);
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <ModeTabs value={mode} onChange={setMode} />
        <RangeTabs value={range} onChange={setRange} />
        {mode === "demo" &&
          pick(
            "accountId",
            L("كل الحسابات", "All accounts"),
            (accounts.data?.accounts ?? []).map((a) => [a.id, a.name]),
          )}
        {pick("symbol", L("كل الأصول", "All instruments"), same(q.data?.options.symbols))}
        {pick("strategy", L("كل الاستراتيجيات", "All strategies"), same(q.data?.options.strategies))}
        {pick(
          "session",
          L("كل الجلسات", "All sessions"),
          Object.entries(SESSION_WORDS).map(([k, w]) => [k, L(...w)]),
        )}
        {pick("timeframe", L("كل الفريمات", "All timeframes"), same(q.data?.options.timeframes))}
      </div>
      {q.error ? (
        <Failed error={q.error} retry={() => void q.reload()} />
      ) : !p ? (
        <Loading />
      ) : !p.n ? (
        <Card>
          <Empty
            icon="trend"
            title={L("لا صفقات مغلقة هنا", "No closed trades here")}
            text={L(
              "تظهر الأرقام بعد أول صفقة مغلقة. لا نعرض أرقامًا افتراضية.",
              "Numbers appear after the first closed trade. Nothing is shown before that.",
            )}
          />
        </Card>
      ) : (
        <div className="space-y-4">
          {p.smallSample && (
            <Note tone="warn">
              {L(
                `العينة ${p.n} صفقة. أقل من ${MIN_SAMPLE} لا تكفي لحكم على الأداء.`,
                `${p.n} trades. Fewer than ${MIN_SAMPLE} are too few to judge.`,
              )}
            </Note>
          )}
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat
              label={L("عدد الصفقات", "Trades")}
              value={<span className="num">{p.n}</span>}
              sub={<span className="num">{`${p.wins} / ${p.losses} / ${p.breakeven}`}</span>}
            />
            <Stat
              label={L("نسبة النجاح", "Win rate")}
              value={<span className="num">{p.winRate === null ? "—" : `${fmt(p.winRate * 100, 1)}%`}</span>}
            />
            <Stat
              label={L("صافي النتائج", "Net result")}
              tone={signTone(p.net)}
              value={<span className="num">{money(p.net, unit, true)}</span>}
              sub={`${L("الرسوم", "Fees")} ${fmt(p.fees)}`}
            />
            <Stat
              label={L("مجموع R", "Total R")}
              tone={signTone(p.totalR)}
              value={<span className="num">{fmt(p.totalR)}</span>}
              sub={`${L("متوسط", "Average")} ${fmt(p.avgR)}`}
            />
            <Stat label={L("متوسط الربح", "Average win")} value={<span className="num">{money(p.avgWin, unit)}</span>} />
            <Stat label={L("متوسط الخسارة", "Average loss")} value={<span className="num">{money(p.avgLoss, unit)}</span>} />
            <Stat
              label={L("أقصى تراجع", "Largest drawdown")}
              value={
                <span className="num">
                  {p.maxDrawdown ? money(p.maxDrawdown.amount, unit) : p.maxDrawdownR !== null ? `${fmt(p.maxDrawdownR)}R` : "—"}
                </span>
              }
              sub={p.maxDrawdown?.percent != null ? <span className="num">{fmt(p.maxDrawdown.percent * 100, 1)}%</span> : undefined}
            />
            <Stat
              label={L("الالتزام بالخطة", "Plan followed")}
              value={<span className="num">{p.planRate === null ? "—" : `${fmt(p.planRate * 100, 0)}%`}</span>}
              sub={`${p.planSample} ${L("مقيّمة", "judged")}`}
            />
            {!compact && (
              <>
                <Stat label={L("معامل الربح", "Profit factor")} value={<span className="num">{fmt(p.profitFactor)}</span>} />
                <Stat
                  label={L("التوقع لكل صفقة", "Expectancy")}
                  tone={signTone(p.expectancyR)}
                  value={<span className="num">{p.expectancyR === null ? "—" : `${fmt(p.expectancyR)}R`}</span>}
                />
                <Stat
                  label={L("متوسط المدة", "Average hold")}
                  value={<span className="num">{p.avgHoldSeconds === null ? "—" : `${fmt(p.avgHoldSeconds / 3600, 1)}h`}</span>}
                />
                <Stat
                  label={L("أطول سلسلة خسائر", "Longest losing run")}
                  value={<span className="num">{p.streak.losses}</span>}
                  sub={`${L("أرباح", "Wins")} ${p.streak.wins}`}
                />
              </>
            )}
          </div>
          {p.curve.length > 1 && (
            <Card title={L("منحنى النتائج", "Result curve")} icon="trend">
              <LineChart
                points={p.curve.map((c) => ({ t: c.t * 1000, value: c.value }))}
                unit={p.curveUnit === "R" ? "R" : unit}
                zero
                height={compact ? 180 : 240}
                label={L("منحنى النتائج", "Result curve")}
              />
            </Card>
          )}
          <div className="grid gap-4 lg:grid-cols-2">
            {(
              [
                [p.bySymbol, L("حسب الأصل", "By instrument")],
                [p.byStrategy, L("حسب الاستراتيجية", "By strategy")],
                [p.bySession, L("حسب الجلسة", "By session")],
                [p.byTimeframe, L("حسب الفريم", "By timeframe")],
              ] as const
            ).map(([rows, name]) => (
              <Card key={name} title={name} pad={false}>
                <Table rows={rows} name={name} unit={unit} />
              </Card>
            ))}
          </div>
          {p.mistakes.length > 0 && (
            <Card title={L("الأخطاء المتكررة", "Repeated mistakes")} icon="warning">
              <div className="flex flex-wrap gap-2">
                {p.mistakes.map((m) => (
                  <span key={m.key} className="chip">
                    {m.key} <span className="num">{m.n}</span>
                  </span>
                ))}
              </div>
            </Card>
          )}
        </div>
      )}
    </>
  );
}
export function PerformanceView() {
  const { L } = useL();
  return (
    <Private>
      <PageHead
        icon="trend"
        title={L("الأداء", "Performance")}
        sub={L(
          "صافي النتائج وR والتراجع والالتزام، محسوبة من سجلك مباشرة. الحقيقي والتجريبي لا يُجمعان أبدًا.",
          "Net, R, drawdown and discipline, worked out from your journal. Real and demo are never added together.",
        )}
      />
      <PerformancePanel />
    </Private>
  );
}
