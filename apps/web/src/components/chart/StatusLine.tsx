"use client";
import type { AnalysisResult } from "@tradingworld/analysis-engine";
import type { FeedStatus } from "@tradingworld/shared";
import { regimeText, FeedBadge } from "../markets/MarketsView";
import { useDates, useL } from "../ui/kit";

/** What stands behind the picture: price source and its state, the last bar, the engine that read it. */
export function StatusLine({
  feed,
  last,
  daily,
  analysis,
}: {
  feed?: FeedStatus;
  last?: number;
  /** a trading date, not a moment */ daily?: boolean;
  analysis?: AnalysisResult;
}) {
  const { L, ar } = useL();
  const d = useDates();
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-1 border-t border-hair px-3 py-1.5 text-xs text-ink-3">
      <span className="flex items-center gap-1.5">
        {L("المصدر", "Source")} {feed ? <FeedBadge state={feed.state} provider={feed.provider} /> : "—"}
      </span>
      {last && (
        <span>
          {L("آخر شمعة", "Last bar")} {daily ? d.plain(new Date(last * 1000).toISOString().slice(0, 10)) : d.full(last * 1000)}
        </span>
      )}
      {analysis && (
        <>
          <span>
            {L("حالة السوق", "Market state")}: {regimeText(analysis.base.regime.trend, ar)}
          </span>
          <span>
            {L("محرك التحليل", "Engine")} <span className="num">{analysis.engineVersion}</span>
          </span>
        </>
      )}
      <span className="ms-auto">{L("تحليل وتعليم، وليس توصية تداول", "Analysis and learning, not trading advice")}</span>
    </div>
  );
}
