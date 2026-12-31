"use client";
import { useEffect, useState } from "react";
import type { Drawing, DrawingKind, DrawingPoint } from "@tradingworld/shared";
import { findInstrument } from "@tradingworld/shared";
import { errorText } from "@/lib/client";
import { useApp } from "@/store/useApp";
import { useChartData } from "@/hooks/useChartData";
import { useDrawings } from "@/hooks/useDrawings";
import { Icon } from "../Icon";
import { SymbolSelect } from "../ui/form";
import { useL } from "../ui/kit";
import { FeedBadge } from "../markets/MarketsView";
import type { Tool } from "./DrawingToolbar";
import type { ChartLink } from "./link";
import { TimeframeBar } from "./TimeframeBar";
import { TradingChart } from "./TradingChart";

/** A chart beside the main one: its own instrument and timeframe, the same drawing tools, its own drawings per instrument. */
export function ChartPane({
  symbol,
  frame,
  link,
  tool,
  onToolDone,
  onText,
  shared,
  onChange,
  onClose,
}: {
  symbol: string;
  frame: string;
  link?: ChartLink;
  tool: Tool;
  onToolDone: () => void;
  onText: (place: (text: string) => void) => void;
  /** the main chart's drawings when both show the same instrument, so an edit appears on both */
  shared?: ReturnType<typeof useDrawings>;
  onChange: (p: { symbol?: string; frame?: string }) => void;
  onClose: () => void;
}) {
  const { L, ar } = useL();
  const app = useApp();
  const own = useDrawings(symbol, app.token);
  const q = useChartData(symbol, frame, app.sources[symbol]);
  const [sel, setSel] = useState<string>();
  const sketch = shared ?? own;
  const p = findInstrument(symbol)?.pricePrecision ?? 2;
  const last = q.live?.close ?? q.candles.at(-1)?.close;
  useEffect(() => setSel(undefined), [symbol]);
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.key !== "Delete" || !sel || (e.target as HTMLElement | null)?.closest("input,textarea,select")) return;
      void sketch.remove(sel);
      setSel(undefined);
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, [sel, sketch]);
  const create = (kind: DrawingKind, points: DrawingPoint[]) => {
    const put = (text?: string) => void sketch.add(kind, points, text).then((d?: Drawing) => d && setSel(d.id));
    if (kind === "text") onText(put);
    else put();
  };
  return (
    <section className="flex min-h-[260px] min-w-0 flex-col bg-field" aria-label={`${symbol} ${frame}`}>
      <div className="flex items-center gap-2 border-b border-hair px-2 py-1">
        <div className="w-32">
          <SymbolSelect value={symbol} onChange={(s) => onChange({ symbol: s })} />
        </div>
        <TimeframeBar compact value={frame} onChange={(f) => onChange({ frame: f })} />
        <span className="num text-sm font-semibold">{last?.toFixed(p) ?? "—"}</span>
        <span className="flex-1" />
        {q.feed && <FeedBadge state={q.feed.state} provider={q.feed.provider} />}
        <button type="button" className="btn-icon" aria-label={L("إغلاق هذا الشارت", "Close this chart")} onClick={onClose}>
          <Icon name="close" size={15} />
        </button>
      </div>
      {q.error ? (
        <p className="p-4 text-sm text-down-ink">{errorText(new Error(q.error), ar)}</p>
      ) : (
        <div className="relative min-h-0 flex-1">
          <TradingChart
            candles={q.candles}
            liveCandle={q.live}
            precision={p}
            drawings={app.layers.drawings ? sketch.drawings : []}
            tool={tool}
            stepSeconds={q.frame.step}
            selectedDrawingId={sel}
            onSelectDrawing={setSel}
            onCreateDrawing={create}
            onUpdateDrawing={(id, pts) => void sketch.update(id, pts)}
            onToolDone={onToolDone}
            link={link}
            locale={app.locale}
          />
        </div>
      )}
    </section>
  );
}
