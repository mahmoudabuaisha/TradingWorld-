"use client";
import { useEffect, useState } from "react";
import type { StrategyRules, Timeframe } from "@tradingworld/shared";
import { call } from "@/lib/client";
import { useParam } from "@/hooks/useParam";
import { useRecords } from "@/hooks/useRecords";
import { useApp } from "@/store/useApp";
import { Icon } from "../Icon";
import { AssetIcon } from "../ui/AssetIcon";
import { Badge, Card, Empty, Field, Note, PageHead, useAction, useDates, useL } from "../ui/kit";
import { SymbolSelect, TimeframeSelect } from "../ui/form";
import { RecordSelect } from "../work/parts";
import { CheckRows, DEFAULT_RULES, RuleBuilder, type CheckSheet } from "../work/RuleBuilder";
import { FeedBadge } from "./MarketsView";

interface Sheet {
  time?: number;
  price?: number;
  feed: { provider: string; state: string };
  results: (CheckSheet & { conflicts: number; unknown: number })[];
}
export function ConfluenceView() {
  const { L } = useL();
  const d = useDates();
  const app = useApp();
  const [symbol, setSymbol] = useParam("symbol");
  const [tf, setTf] = useState<Timeframe>(app.timeframe);
  const [strategy, setStrategy] = useParam("strategy");
  const st = useRecords("strategy").items.find((s) => s.id === strategy);
  const [rules, setRules] = useState<StrategyRules>(DEFAULT_RULES);
  const [res, setRes] = useState<Sheet>();
  const { busy, run } = useAction();
  const sym = symbol ?? app.symbol;
  useEffect(() => {
    if (st?.data.rules) setRules(st.data.rules);
  }, [st?.id, st?.version]); // eslint-disable-line react-hooks/exhaustive-deps
  const go = () => void run(() => call<Sheet>("POST", "/confluence", { symbol: sym, timeframe: tf, rules })).then((r) => r && setRes(r));
  return (
    <>
      <PageHead
        icon="layers"
        title={L("توافق التحليل", "Confluence")}
        sub={L(
          "النتيجة بالأدلة: ما توافق، ما تعارض، وما لا تكفي بياناته. لا رقم سحري واحد.",
          "The result with its evidence: what agrees, what conflicts, and what lacks data. No single magic number.",
        )}
      />
      <div className="grid gap-4 xl:grid-cols-[400px_1fr]">
        <Card title={L("ما نفحصه", "What to check")} icon="filter">
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <Field label={L("الأصل", "Instrument")}>
                <SymbolSelect value={sym} onChange={(s) => (setSymbol(s), setRes(undefined))} />
              </Field>
              <Field label={L("الفريم", "Timeframe")}>
                <TimeframeSelect value={tf} onChange={(t) => (setTf(t as Timeframe), setRes(undefined))} />
              </Field>
            </div>
            {app.token && (
              <Field label={L("شروط استراتيجية", "A strategy's conditions")}>
                <RecordSelect kind="strategy" value={strategy} onChange={setStrategy} />
              </Field>
            )}
            <RuleBuilder value={rules} onChange={(r) => (setRules(r), setRes(undefined))} exits={false} />
            <button className="btn w-full" disabled={busy} onClick={go}>
              <Icon name="layers" size={16} />
              {L("افحص التوافق", "Check confluence")}
            </button>
          </div>
        </Card>
        {!res ? (
          <Card>
            <Empty
              icon="layers"
              title={L("اختر الشروط ثم افحص", "Choose conditions, then check")}
              text={L("تظهر كل نتيجة مع قيمتها ووقتها.", "Every result shows its value and time.")}
            />
          </Card>
        ) : (
          <div className="space-y-4">
            <div className="card flex flex-wrap items-center gap-3 p-4">
              <AssetIcon symbol={sym} size={36} />
              <span className="font-semibold">
                {sym} <span className="num text-ink-2">{tf}</span>
              </span>
              <span className="num text-lg">{res.price}</span>
              <FeedBadge {...res.feed} />
              {res.time && (
                <span className="ms-auto text-xs text-ink-3">
                  {L("آخر شمعة مغلقة", "Last closed bar")} {d.full(res.time * 1000)}
                </span>
              )}
            </div>
            <div className="grid gap-4 lg:grid-cols-2">
              {res.results.map((r) => (
                <Card
                  key={r.dir}
                  title={r.dir === 1 ? L("جهة الشراء", "Long side") : L("جهة البيع", "Short side")}
                  icon={r.dir === 1 ? "trend" : "down"}
                >
                  <div className="mb-2 flex flex-wrap gap-1.5">
                    <Badge tone="up">
                      {r.met}/{r.total} {L("متحقق", "met")}
                    </Badge>
                    {r.conflicts > 0 && (
                      <Badge tone="down">
                        {r.conflicts} {L("متعارض", "conflicting")}
                      </Badge>
                    )}
                    {r.unknown > 0 && (
                      <Badge tone="warn">
                        {r.unknown} {L("ناقص البيانات", "without data")}
                      </Badge>
                    )}
                    {r.pass && <Badge tone="gold">{L("توافق كامل", "All agree")}</Badge>}
                  </div>
                  <CheckRows r={r} />
                </Card>
              ))}
            </div>
            <Note>
              {L(
                "التوافق يصف الشروط الآن، ولا يتنبأ بالنتيجة ولا يغني عن الوقف.",
                "Confluence describes the conditions now. It doesn't predict the outcome or replace a stop.",
              )}
            </Note>
          </div>
        )}
      </div>
    </>
  );
}
