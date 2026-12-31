"use client";
import { useEffect, useRef, useState } from "react";
import { TIMEFRAME_SECONDS, type ProviderId, type SourceRow, type SourcesResponse, type Timeframe } from "@tradingworld/shared";
import { api } from "@/lib/api";
import { feedText } from "../markets/MarketsView";

const signed = (n: number, precision: number) => `${n > 0 ? "+" : n < 0 ? "−" : "±"}${Math.abs(n).toFixed(precision)}`;
const pct = (n: number) => (n < 0.001 ? "<0.001%" : `${n.toFixed(3)}%`);

/**
 * DATA-03 — the strip under the ribbon: which broker's prices this chart is drawn from, the other sources one click
 * away, and how far each of them is from the one on screen (the difference of their closes over the bars they share).
 * A source that cannot be chosen stays listed with its reason, so what is missing is a visible fact.
 */
export function SourceBar({
  symbol,
  timeframe,
  precision,
  locale,
  pinned,
  onPick,
}: {
  symbol: string;
  timeframe: Timeframe;
  precision: number;
  locale: "ar" | "en";
  pinned?: ProviderId;
  onPick: (source?: ProviderId) => void;
}) {
  const [data, setData] = useState<SourcesResponse>();
  // differences are measured on bars every source cuts the same way: up to one hour (a day starts at a different hour per broker)
  const compareTf: Timeframe = TIMEFRAME_SECONDS[timeframe] <= 3600 ? timeframe : "1h";
  const L = (ar: string, en: string) => (locale === "ar" ? ar : en);

  useEffect(() => {
    let alive = true;
    const load = () =>
      api
        .sources(symbol, compareTf, pinned)
        .then((d) => alive && setData(d))
        .catch(() => {
          /* the chart reports a down API; the strip keeps its last reading */
        });
    void load();
    const id = setInterval(() => void load(), 20_000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [symbol, compareTf, pinned]);

  // on a narrow screen the strip scrolls: the source on screen is brought into view
  const activeRef = useRef<HTMLButtonElement>(null);
  const shown = data?.symbol === symbol ? data.reference : undefined;
  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [shown]);

  if (!data || data.symbol !== symbol) return <div className="h-[41px] border-b border-hair" aria-hidden="true" />;

  const reference = data.sources.find((s) => s.id === data.reference);
  const others = data.sources.filter((s) => s.available && s.id !== data.reference && s.diff);
  const worst = others.reduce<SourceRow | undefined>((w, s) => (!w || s.diff!.meanAbsPct > w.diff!.meanAbsPct ? s : w), undefined);
  const brokers = data.sources.filter((s) => s.available && s.id !== "demo").length;

  return (
    <div
      className="flex items-center gap-3 overflow-x-auto whitespace-nowrap border-b border-hair px-4 py-1.5 md:px-6"
      data-testid="source-bar"
    >
      <span className="shrink-0 text-xs text-ink-3">{L("مصدر السعر", "Price source")}</span>
      <div className="flex gap-1" role="group" aria-label={L("مصدر السعر", "Price source")}>
        {data.sources.map((s) => {
          const active = s.id === data.reference;
          if (!s.available)
            return (
              <span
                key={s.id}
                title={s.reason?.[locale]}
                dir="ltr"
                className="mono inline-flex min-h-[28px] items-center gap-1.5 rounded border border-dashed border-hair px-2 text-xs text-ink-3"
              >
                {s.name}
                <span className="text-2xs" style={{ direction: locale === "ar" ? "rtl" : "ltr" }}>
                  {s.id === "fxcm" ? L("لاحقًا", "Later") : L("غير مفعّل", "Off")}
                </span>
              </span>
            );
          return (
            <button
              key={s.id}
              type="button"
              aria-pressed={active}
              dir="ltr"
              ref={active ? activeRef : undefined}
              onClick={() => onPick(s.isDefault ? undefined : (s.id as ProviderId))}
              title={s.error ?? s.feed?.message ?? (s.ticker ? `${s.ticker}:${symbol}` : s.name)}
              className={`mono inline-flex min-h-[28px] items-center gap-1.5 rounded border px-2 text-xs ${
                active ? "sel border-transparent" : "border-hair text-ink-2 hover:bg-raised hover:text-ink"
              }`}
            >
              <span className="font-semibold">{s.name}</span>
              {active ? (
                <span>
                  {s.id === "demo" ? L("تجريبي", "Demo") : feedText(s.feed?.state, locale === "ar")}
                  {s.feed?.state === "DELAYED" && s.feed.delaySeconds ? ` ${s.feed.delaySeconds}s` : ""}
                </span>
              ) : s.error ? (
                <span className="text-down-ink">!</span>
              ) : s.diff ? (
                <span className="text-ink-3">{signed(s.diff.last, precision)}</span>
              ) : (
                <span className="text-ink-3">—</span>
              )}
            </button>
          );
        })}
      </div>
      <span className="flex-1" />
      <span className="mono shrink-0 text-2xs text-ink-3">
        {worst && reference ? (
          <>
            {L("متوسط الفارق عن", "Mean gap to")} {reference.name}: <bdi className="text-ink-2">{pct(worst.diff!.meanAbsPct)}</bdi> ·{" "}
            {L("أقصاه", "Largest")} <bdi className="text-ink-2">{worst.diff!.maxAbs.toFixed(precision)}</bdi> · {worst.diff!.bars}{" "}
            {L("شمعة", "bars of")} {compareTf}
            {reference.price ? ` · ${reference.price.toUpperCase()}` : ""}
          </>
        ) : brokers === 0 ? (
          L("بيانات تجريبية: لم يُفعَّل أي مصدر على الخادم بعد", "Demo data: no source is set up on the server yet")
        ) : reference?.price ? (
          `${L("شموع", "Candles")} ${reference.price.toUpperCase()}`
        ) : null}
      </span>
    </div>
  );
}
