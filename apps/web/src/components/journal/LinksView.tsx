"use client";
import Link from "next/link";
import { useState } from "react";
import { useApi } from "@/hooks/useApi";
import { useRecords } from "@/hooks/useRecords";
import { useApp } from "@/store/useApp";
import { Icon, type IconName } from "../Icon";
import { AssetIcon } from "../ui/AssetIcon";
import { Bar, Card, Empty, Loading, PageHead, Private, useDates, useL } from "../ui/kit";
import { SideBadge, TradeDialog, type Trade } from "./trades";

/** The chain of a decision: analysis → scenario → trade → review, with the missing links shown and fixable. */
function Inner() {
  const { L } = useL();
  const d = useDates();
  const token = useApp((s) => s.token);
  const q = useApi<{ trades: Trade[] }>(token ? "/journal?mode=all" : null);
  const reviews = useRecords("review");
  const analyses = useRecords("analysis");
  const scenarios = useRecords("scenario");
  const strategies = useRecords("strategy");
  const lessons = useRecords("lesson");
  const [edit, setEdit] = useState<Trade>();
  if (q.loading && !q.data) return <Loading />;
  const trades = [...(q.data?.trades ?? [])].sort((a, b) => b.openedAt - a.openedAt);
  const steps = (t: Trade): { icon: IconName; name: string; label?: string; url?: string }[] => {
    const an = analyses.items.find((x) => x.id === t.meta.analysisId);
    const sc = scenarios.items.find((x) => x.id === t.meta.scenarioId);
    const st = strategies.items.find((x) => x.id === t.meta.strategyId);
    const rv = reviews.items.find((x) => x.data.tradeId === t.id);
    const ls = lessons.items.find((x) => x.data.links.some((l) => l.id === t.id));
    return [
      {
        icon: "layers",
        name: L("الاستراتيجية", "Strategy"),
        label: st && `${st.data.name} v${t.meta.strategyVersion ?? st.version}`,
        url: st && `/strategies?id=${st.id}`,
      },
      {
        icon: "analysis",
        name: L("التحليل", "Analysis"),
        label: an && `${an.data.title} v${t.meta.analysisVersion ?? an.version}`,
        url: an && `/snapshots?tab=analysis&id=${an.id}`,
      },
      {
        icon: "trend",
        name: L("السيناريو", "Scenario"),
        label: sc && `${sc.data.title} v${t.meta.scenarioVersion ?? sc.version}`,
        url: sc && `/scenarios?id=${sc.id}`,
      },
      {
        icon: "camera",
        name: L("اللقطات", "Snapshots"),
        label:
          [t.meta.snapshotBefore && L("قبل", "before"), t.meta.snapshotAfter && L("بعد", "after")].filter(Boolean).join(" + ") || undefined,
        url: `/snapshots?id=${t.meta.snapshotBefore ?? t.meta.snapshotAfter}`,
      },
      {
        icon: "spark",
        name: L("المراجعة", "Review"),
        label: rv && `${rv.data.process ?? "—"}/100`,
        url: rv && `/journal/review?trade=${t.id}`,
      },
      { icon: "learn", name: L("الدرس", "Lesson"), label: ls?.data.title, url: ls && `/journal/lessons?id=${ls.id}` },
    ];
  };
  return (
    <>
      <PageHead
        icon="link"
        title={L("ربط الصفقة", "Trade links")}
        sub={L(
          "من التحليل إلى السيناريو إلى الصفقة إلى المراجعة، بالإصدار الذي كان وقت القرار.",
          "From analysis to scenario to trade to review, each at the version it had at the decision.",
        )}
      />
      {!trades.length ? (
        <Card>
          <Empty
            icon="link"
            title={L("لا صفقات لربطها", "No trades to link")}
            action={
              <Link className="btn" href="/journal">
                {L("سجّل صفقة", "Record a trade")}
              </Link>
            }
          />
        </Card>
      ) : (
        <ul className="space-y-3">
          {trades.slice(0, 100).map((t) => {
            const s = steps(t);
            const n = s.filter((x) => x.label).length;
            return (
              <li key={t.id} className="card p-4">
                <div className="flex flex-wrap items-center gap-2.5">
                  <AssetIcon symbol={t.symbol} size={30} />
                  <Link className="font-semibold hover:text-accent-ink" href={`/journal?id=${t.id}`}>
                    {t.symbol}
                  </Link>
                  <SideBadge side={t.direction} />
                  <span className="text-xs text-ink-3">{d.full(t.openedAt * 1000)}</span>
                  <span className="ms-auto flex items-center gap-2 text-xs text-ink-2">
                    <span className="num">
                      {n}/{s.length}
                    </span>
                    <span className="w-20">
                      <Bar value={(n / s.length) * 100} />
                    </span>
                  </span>
                  <button className="btn-ghost" onClick={() => setEdit(t)}>
                    <Icon name="link" size={14} />
                    {L("إكمال الربط", "Complete links")}
                  </button>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-6">
                  {s.map((x) => {
                    const body = (
                      <>
                        <span className="flex items-center gap-1.5 text-xs text-ink-3">
                          <Icon name={x.icon} size={13} />
                          {x.name}
                        </span>
                        <span className={`mt-0.5 block truncate text-sm ${x.label ? "" : "text-ink-3"}`}>
                          {x.label ?? L("غير مربوط", "Not linked")}
                        </span>
                      </>
                    );
                    return x.label && x.url ? (
                      <Link key={x.name} href={x.url} className="tile !border-accent-line !p-2.5">
                        {body}
                      </Link>
                    ) : (
                      <div key={x.name} className="tile border-dashed !p-2.5">
                        {body}
                      </div>
                    );
                  })}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {edit && <TradeDialog trade={edit} onClose={() => setEdit(undefined)} onSaved={() => void q.reload()} />}
    </>
  );
}
export const LinksView = () => (
  <Private>
    <Inner />
  </Private>
);
