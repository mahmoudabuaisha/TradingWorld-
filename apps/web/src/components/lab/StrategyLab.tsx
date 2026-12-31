"use client";
import { useEffect, useState } from "react";
import { describeCondition, type RecordData, type StrategyRules } from "@tradingworld/shared";
import type { BacktestResult } from "@tradingworld/analysis-engine";
import { call } from "@/lib/client";
import { useApi } from "@/hooks/useApi";
import { useParam } from "@/hooks/useParam";
import { useRecords } from "@/hooks/useRecords";
import { useApp } from "@/store/useApp";
import { Card, Checks, Empty, Field, fmt, Loading, Note, PageHead, Private, signClass, Tabs, useAction, useDates, useL } from "../ui/kit";
import { RecordSelect } from "../work/parts";
import { ResultPanel, SetupFields, START, testBody, type Setup, type TestAnswer } from "./shared";

const same = (a?: StrategyRules, b?: StrategyRules) => JSON.stringify(a) === JSON.stringify(b);
function Inner() {
  const { L, T } = useL();
  const d = useDates();
  const app = useApp();
  const [id, setId] = useParam("strategy");
  const strategies = useRecords("strategy");
  const st = strategies.items.find((s) => s.id === id);
  const vq = useApi<{ versions: { version: number; at: number; data: RecordData<"strategy"> }[] }>(
    id ? `/records/strategy/${id}/versions` : null,
  );
  const [pick, setPick] = useState<string[]>([]);
  const [setup, setSetup] = useState<Setup>({ ...START, symbol: app.symbol });
  const [ans, setAns] = useState<TestAnswer>();
  const [tab, setTab] = useState("0");
  const { busy, run } = useAction();
  const versions = [
    ...new Map(
      [...(vq.data?.versions ?? []), ...(st ? [{ version: st.version, at: st.updatedAt, data: st.data }] : [])]
        .filter((v) => v.data.rules)
        .map((v) => [v.version, v]),
    ).values(),
  ].sort((a, b) => b.version - a.version);
  useEffect(() => {
    setPick(versions.slice(0, 2).map((v) => String(v.version)));
    setAns(undefined);
  }, [id, versions.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const go = () =>
    void run(() =>
      call<TestAnswer>(
        "POST",
        "/backtest",
        testBody(
          setup,
          versions.filter((v) => pick.includes(String(v.version))).map((v) => ({ name: `v${v.version}`, rules: v.data.rules! })),
        ),
      ),
    ).then((r) => r && (setAns(r), setTab("0")));
  const rows: [string, (r: BacktestResult) => number | null | undefined, string, boolean][] = [
    [L("صفقات", "Trades"), (r) => r.all.n, "", false],
    [L("نسبة النجاح", "Win rate"), (r) => (r.all.winRate === null ? null : r.all.winRate * 100), "%", true],
    [L("متوسط R", "Average R"), (r) => r.all.avgR, "R", true],
    [L("مجموع R", "Total R"), (r) => r.all.totalR, "R", true],
    [L("أقصى تراجع", "Drawdown"), (r) => (r.all.maxDrawdownR === null ? null : -r.all.maxDrawdownR), "R", true],
    [L("داخل العينة", "In sample"), (r) => r.inSample?.avgR, "R", true],
    [L("خارج العينة", "Out of sample"), (r) => r.outOfSample?.avgR, "R", true],
  ];
  return (
    <>
      <PageHead
        icon="layers"
        title={L("مختبر الاستراتيجية", "Strategy lab")}
        sub={L(
          "قارن إصدارات استراتيجيتك على نفس الشموع ونفس التكاليف، مع جزء لم تُصمَّم عليه.",
          "Compare versions of your strategy on the same bars and costs, with a part they were not designed on.",
        )}
      />
      <div className="grid gap-4 xl:grid-cols-[380px_1fr]">
        <Card title={L("المقارنة", "Comparison")} icon="scale">
          <div className="space-y-4">
            <Field label={L("الاستراتيجية", "Strategy")}>
              <RecordSelect kind="strategy" value={id} onChange={setId} />
            </Field>
            {id && (
              <div>
                <span className="label">{L("الإصدارات (حتى 4)", "Versions (up to 4)")}</span>
                {versions.length ? (
                  <Checks
                    options={versions.map((v) => ({ id: String(v.version), label: `v${v.version} · ${d.date(v.at)}` }))}
                    value={pick}
                    onChange={(v) => v.length <= 4 && setPick(v)}
                  />
                ) : (
                  <p className="text-sm text-ink-3">
                    {vq.loading
                      ? "…"
                      : L("لا شروط قابلة للاختبار في هذه الاستراتيجية بعد.", "This strategy has no testable conditions yet.")}
                  </p>
                )}
              </div>
            )}
            <SetupFields value={setup} onChange={setSetup} />
            <button className="btn w-full" disabled={busy || !pick.length || !st} onClick={go}>
              {busy ? L("يعمل…", "Running…") : L("قارن", "Compare")}
            </button>
            {setup.split === 0 && (
              <Note tone="warn">
                {L(
                  "بلا جزء خارج العينة لا تعرف هل النتيجة مفصّلة على الماضي.",
                  "Without an out-of-sample part you can't tell a real edge from a fitted one.",
                )}
              </Note>
            )}
          </div>
        </Card>
        <div className="min-w-0 space-y-4">
          {!ans ? (
            busy ? (
              <Loading rows={4} />
            ) : (
              <Card>
                <Empty
                  icon="layers"
                  title={L("اختر استراتيجية وإصداراتها", "Choose a strategy and versions")}
                  text={L(
                    "كل تعديل على الاستراتيجية يُحفظ كإصدار يمكن اختباره هنا.",
                    "Every change to a strategy is kept as a version you can test here.",
                  )}
                />
              </Card>
            )
          ) : (
            <>
              <Card pad={false}>
                <div className="overflow-x-auto">
                  <table className="table">
                    <thead>
                      <tr>
                        <th />
                        {ans.results.map((r) => (
                          <th key={r.name}>{r.name}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map(([name, f, unit, best]) => {
                        const v = ans.results.map((r) => f(r.result));
                        const top = Math.max(...v.map((x) => x ?? -Infinity));
                        return (
                          <tr key={name}>
                            <td>{name}</td>
                            {v.map((x, i) => (
                              <td
                                key={i}
                                className={`num ${best && v.length > 1 && x === top ? "font-semibold text-accent-ink" : unit === "R" ? signClass(x) : ""}`}
                              >
                                {x === null || x === undefined ? "—" : `${fmt(x, unit === "%" ? 1 : unit ? 2 : 0)}${unit}`}
                              </td>
                            ))}
                          </tr>
                        );
                      })}
                      <tr>
                        <td>{L("ما تغيّر", "What changed")}</td>
                        {ans.results.map((r, i) => {
                          const prev = ans.results[i + 1];
                          const add = prev
                            ? r.rules.all.filter((c) => !prev.rules.all.some((x) => JSON.stringify(x) === JSON.stringify(c)))
                            : [];
                          const gone = prev
                            ? prev.rules.all.filter((c) => !r.rules.all.some((x) => JSON.stringify(x) === JSON.stringify(c)))
                            : [];
                          return (
                            <td key={r.name} className="text-xs text-ink-2">
                              {!prev
                                ? L("الأساس", "Baseline")
                                : same(r.rules, prev.rules)
                                  ? L("لا تغيير", "Nothing")
                                  : [
                                      ...add.map((c) => `+ ${T(describeCondition(c))}`),
                                      ...gone.map((c) => `− ${T(describeCondition(c))}`),
                                    ].join(" · ") || L("الخروج أو الموانع", "Exits or blockers")}
                            </td>
                          );
                        })}
                      </tr>
                    </tbody>
                  </table>
                </div>
              </Card>
              {new Set(ans.results.map((r) => r.result.dataHash)).size === 1 && (
                <Note tone="up">{L("كل الإصدارات اختُبرت على نفس الشموع بالضبط.", "Every version ran on exactly the same bars.")}</Note>
              )}
              <Tabs value={tab} onChange={setTab} items={ans.results.map((r, i) => ({ id: String(i), label: r.name }))} />
              <ResultPanel r={ans.results[Number(tab)]!.result} rules={ans.results[Number(tab)]!.rules} source={ans.source} />
            </>
          )}
        </div>
      </div>
    </>
  );
}
export const StrategyLab = () => (
  <Private>
    <Inner />
  </Private>
);
