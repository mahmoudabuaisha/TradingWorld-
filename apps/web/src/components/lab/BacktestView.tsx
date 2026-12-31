"use client";
import { useEffect, useState } from "react";
import type { BacktestResult } from "@tradingworld/analysis-engine";
import type { StrategyRules } from "@tradingworld/shared";
import { call } from "@/lib/client";
import { useParam } from "@/hooks/useParam";
import { useRecords } from "@/hooks/useRecords";
import { useApp } from "@/store/useApp";
import { Icon } from "../Icon";
import { Card, Empty, Field, fmt, Loading, Note, PageHead, Private, signClass, Tabs, useAction, useDates, useL } from "../ui/kit";
import { IconBtn, RecordSelect } from "../work/parts";
import { DEFAULT_RULES, RuleBuilder } from "../work/RuleBuilder";
import { ResultPanel, SetupFields, START, testBody, type Setup, type TestAnswer } from "./shared";
import { ZoneTest } from "./ZoneTest";

function Rules() {
  const { L } = useL();
  const d = useDates();
  const app = useApp();
  const [strategy, setStrategy] = useParam("strategy");
  const [id, setId] = useParam("id");
  const strategies = useRecords("strategy");
  const tests = useRecords("backtest");
  const [setup, setSetup] = useState<Setup>({ ...START, symbol: app.symbol });
  const [rules, setRules] = useState<StrategyRules>(DEFAULT_RULES);
  const [ans, setAns] = useState<TestAnswer>();
  const [same, setSame] = useState<boolean>();
  const { busy, run } = useAction();
  const st = strategies.items.find((s) => s.id === strategy);
  const saved = tests.items.find((t) => t.id === id && t.data.kind === "trades");
  useEffect(() => {
    if (st?.data.rules) setRules(st.data.rules);
  }, [st?.id, st?.version]); // eslint-disable-line react-hooks/exhaustive-deps
  const go = () => {
    setId(undefined);
    setSame(undefined);
    void run(() => call<TestAnswer>("POST", "/backtest", testBody(setup, [{ name: st?.data.name ?? "rules", rules }]))).then(
      (r) => r && setAns(r),
    );
  };
  /** run a saved test again on the same window: the fingerprint tells whether the data is the same */
  const repeat = () => {
    const t = saved!.data;
    void run(() =>
      call<TestAnswer>("POST", "/backtest", {
        symbol: t.symbol,
        timeframe: t.timeframe,
        bars: Math.max(200, t.bars),
        from: t.from,
        to: t.to,
        costs: t.costs,
        split: t.split ?? 0,
        variants: [{ name: t.name, rules: t.rules }],
      }),
    ).then((r) => r && setSame(r.results[0]!.result.dataHash === t.dataHash));
  };
  const keep = () => {
    const x = ans!.results[0]!;
    const r = x.result;
    // the last 300 trades are enough to read; the totals cover all of them
    const result = { ...r, trades: r.trades.slice(-300) } as unknown as Record<string, unknown>;
    void run(
      () =>
        tests.save({
          name: `${st?.data.name ?? L("شروط", "Rules")} · ${ans!.symbol} ${ans!.timeframe}`,
          symbol: ans!.symbol,
          timeframe: ans!.timeframe,
          source: ans!.source,
          from: r.from,
          to: r.to,
          bars: r.bars,
          dataHash: r.dataHash,
          engineVersion: r.engineVersion,
          strategyId: st?.id,
          strategyVersion: st?.version,
          strategyName: st?.data.name ?? "",
          rules: x.rules,
          kind: "trades",
          costs: ans!.costs,
          split: setup.split,
          result,
          note: "",
        }),
      L("حُفظ الاختبار", "Test saved"),
    ).then((s) => s && setId(s.id));
  };
  const shown = saved
    ? { r: saved.data.result as unknown as BacktestResult, source: saved.data.source, rules: saved.data.rules }
    : ans && { r: ans.results[0]!.result, source: ans.source, rules: ans.results[0]!.rules };
  return (
    <div className="grid gap-4 xl:grid-cols-[400px_1fr]">
      <div className="space-y-4">
        <Card title={L("إعداد الاختبار", "Test setup")} icon="lab">
          <div className="space-y-4">
            <SetupFields value={setup} onChange={setSetup} />
            <Field label={L("الاستراتيجية", "Strategy")}>
              <RecordSelect kind="strategy" value={strategy} onChange={setStrategy} />
            </Field>
            <details open={!strategy}>
              <summary className="mb-3 cursor-pointer text-sm font-semibold">{L("الشروط", "Conditions")}</summary>
              <RuleBuilder value={rules} onChange={setRules} />
            </details>
            <button className="btn w-full" disabled={busy} onClick={go}>
              <Icon name="play" size={16} />
              {busy ? L("يعمل…", "Running…") : L("شغّل الاختبار", "Run test")}
            </button>
          </div>
        </Card>
        {tests.items.some((t) => t.data.kind === "trades") && (
          <Card title={L("اختبارات محفوظة", "Saved tests")} icon="history" pad={false}>
            <ul className="divide-y divide-hair">
              {tests.items
                .filter((t) => t.data.kind === "trades")
                .slice(0, 30)
                .map((t) => {
                  const p = (t.data.result as unknown as BacktestResult).all;
                  return (
                    <li key={t.id} className={`flex items-center gap-2 px-3 py-2 ${t.id === id ? "sel" : ""}`}>
                      <button className="min-w-0 flex-1 text-start" onClick={() => setId(t.id)}>
                        <span className="block truncate text-sm font-semibold">{t.data.name}</span>
                        <span className="text-xs text-ink-3">
                          {d.full(t.createdAt)} · n={p?.n}
                        </span>
                      </button>
                      <span className={`num text-sm ${signClass(p?.avgR)}`}>{fmt(p?.avgR)}R</span>
                      <IconBtn icon="trash" label={L("حذف", "Delete")} onClick={() => void run(() => tests.remove(t.id))} />
                    </li>
                  );
                })}
            </ul>
          </Card>
        )}
      </div>
      <div className="min-w-0">
        {shown ? (
          <>
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-semibold">{saved ? saved.data.name : L("النتيجة", "Result")}</h2>
              {saved ? (
                <button className="btn-line ms-auto" disabled={busy} onClick={repeat}>
                  <Icon name="refresh" size={15} />
                  {L("أعد نفس الاختبار", "Repeat this test")}
                </button>
              ) : (
                <button className="btn-line ms-auto" disabled={busy} onClick={keep}>
                  {L("حفظ النتيجة", "Save result")}
                </button>
              )}
            </div>
            {same !== undefined && (
              <Note className="mb-3" tone={same ? "up" : "warn"}>
                {same
                  ? L("نفس البيانات بالضبط، والنتيجة مطابقة.", "Exactly the same data; the result matches.")
                  : L(
                      "البيانات من المصدر تغيّرت منذ الحفظ (تصحيح أو مصدر مختلف)، فالنتيجة قد تختلف.",
                      "The source's data changed since it was saved (a correction or another source), so the result may differ.",
                    )}
              </Note>
            )}
            <ResultPanel r={shown.r} source={shown.source} rules={shown.rules} />
          </>
        ) : busy ? (
          <Loading rows={5} />
        ) : (
          <Card>
            <Empty
              icon="lab"
              title={L("اضبط الشروط وشغّل", "Set the conditions and run")}
              text={L(
                "الاختبار يعمل على شموع مغلقة، ولا يرى ما بعد لحظة القرار.",
                "The test uses closed bars and never sees past the moment of decision.",
              )}
            />
          </Card>
        )}
      </div>
    </div>
  );
}
export function BacktestView() {
  const { L } = useL();
  const [tab, setTab] = useParam("tab");
  return (
    <>
      <PageHead
        icon="lab"
        title={L("مختبر الاختبار التاريخي", "Backtesting lab")}
        sub={L(
          "اختبارات قابلة للتكرار: نفس البيانات والتكاليف تعطي نفس النتيجة، دون كشف المستقبل.",
          "Repeatable tests: the same data and costs give the same result, with no look-ahead.",
        )}
      />
      <Tabs
        value={tab === "zones" ? "zones" : "rules"}
        onChange={(t) => setTab(t === "rules" ? undefined : t)}
        items={[
          { id: "rules", label: L("اختبار شروط", "Test rules"), icon: "target" },
          { id: "zones", label: L("اختبار المناطق", "Test zones"), icon: "layers" },
        ]}
      />
      <div className="mt-4">
        {tab === "zones" ? (
          <ZoneTest />
        ) : (
          <Private>
            <Rules />
          </Private>
        )}
      </div>
    </>
  );
}
