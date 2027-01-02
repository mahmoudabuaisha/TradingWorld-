"use client";
import { useEffect, useRef, useState } from "react";
import {
  TIMEFRAME_SECONDS,
  type FeedStatus,
  type ProviderId,
  type SourceRow,
  type SourcesResponse,
  type Timeframe,
} from "@tradingworld/shared";
import { api } from "@/lib/api";
import { useDismiss } from "@/hooks/useDismiss";
import { Icon } from "../Icon";
import { FeedBadge, feedText } from "../markets/MarketsView";

const signed = (n: number, precision: number) => `${n > 0 ? "+" : n < 0 ? "−" : "±"}${Math.abs(n).toFixed(precision)}`;
const pct = (n: number) => (n < 0.001 ? "<0.001%" : `${n.toFixed(3)}%`);

/**
 * DATA-03: which broker's prices this chart is drawn from, as one mark in the chart's head. It opens the other sources,
 * how far each is from the one on screen (the difference of their closes over the bars they share), and the reason a
 * source cannot be chosen: what is missing is a visible fact.
 */
export function SourceBar({
  symbol,
  timeframe,
  precision,
  locale,
  pinned,
  feed,
  onPick,
}: {
  symbol: string;
  timeframe: Timeframe;
  precision: number;
  locale: "ar" | "en";
  pinned?: ProviderId;
  feed?: FeedStatus;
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
          /* the chart reports a down API; the list keeps its last reading */
        });
    void load();
    const id = setInterval(() => void load(), 20_000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [symbol, compareTf, pinned]);

  const box = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  useDismiss(box, open, () => setOpen(false));
  const ready = data?.symbol === symbol ? data : undefined;
  const reference = ready?.sources.find((s) => s.id === ready.reference);
  const others = ready?.sources.filter((s) => s.available && s.id !== ready.reference && s.diff) ?? [];
  const worst = others.reduce<SourceRow | undefined>((w, s) => (!w || s.diff!.meanAbsPct > w.diff!.meanAbsPct ? s : w), undefined);
  const real = ready?.sources.some((s) => s.available && s.id !== "demo");
  const row = "flex min-h-[40px] w-full items-center justify-between gap-3 rounded px-2 text-start text-sm";

  return (
    <div ref={box} data-testid="source-bar">
      <button
        type="button"
        className="btn-ghost !px-1.5"
        aria-expanded={open}
        aria-label={`${L("مصدر السعر", "Price source")}: ${reference?.name ?? ""}`}
        onClick={() => setOpen(!open)}
      >
        {/* the chart's own feed says it first; the list of sources follows */}
        {feed ? <FeedBadge state={feed.state} provider={feed.provider} /> : L("مصدر السعر", "Price source")}
        <Icon name="down" size={14} />
      </button>
      {open && (
        <div className="float absolute inset-x-3 top-full z-40 mt-1 p-2 sm:inset-x-auto sm:w-[400px]">
          <p className="px-2 pb-1 pt-0.5 text-sm font-semibold">{L("مصدر السعر", "Price source")}</p>
          {!ready ? (
            <p className="px-2 py-3 text-sm text-ink-2">{L("يقرأ المصادر…", "Reading the sources…")}</p>
          ) : (
            <ul role="group" aria-label={L("مصدر السعر", "Price source")}>
              {ready.sources.map((s) => {
                const active = s.id === ready.reference;
                return (
                  <li key={s.id}>
                    {s.available ? (
                      <button
                        type="button"
                        aria-pressed={active}
                        onClick={() => (onPick(s.isDefault ? undefined : (s.id as ProviderId)), setOpen(false))}
                        title={s.error ?? s.feed?.message ?? (s.ticker ? `${s.ticker}:${symbol}` : s.name)}
                        className={`${row} ${active ? "sel" : "hover:bg-hover"}`}
                      >
                        <bdi className="font-medium">{s.name}</bdi>
                        {active ? (
                          <span className="text-ink-2">
                            {s.id === "demo" ? L("تجريبي", "Demo") : feedText(s.feed?.state, locale === "ar")}
                            {s.feed?.state === "DELAYED" && s.feed.delaySeconds ? ` ${s.feed.delaySeconds}s` : ""}
                          </span>
                        ) : s.error ? (
                          <span className="text-down-ink">{L("لا يستجيب", "Not answering")}</span>
                        ) : s.diff ? (
                          <span className="num text-ink-2">{signed(s.diff.last, precision)}</span>
                        ) : (
                          <span className="text-ink-3">{L("لا فارق مقاسًا", "No gap measured")}</span>
                        )}
                      </button>
                    ) : (
                      <div className={row}>
                        <bdi className="text-ink-2">{s.name}</bdi>
                        <span className="text-end text-xs text-ink-3">
                          {s.reason?.[locale] ?? (s.id === "fxcm" ? L("لاحقًا", "Later") : L("غير مفعّل", "Off"))}
                        </span>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          {ready && (
            <p className="mt-1 border-t border-hair px-2 pb-1 pt-2 text-xs text-ink-2">
              {worst && reference ? (
                <>
                  {L("متوسط الفارق عن", "Mean gap to")} <bdi>{reference.name}</bdi> <bdi className="num">{pct(worst.diff!.meanAbsPct)}</bdi>
                  {L("، وأقصاه", ", largest")} <bdi className="num">{worst.diff!.maxAbs.toFixed(precision)}</bdi> {L("على", "over")}{" "}
                  <bdi className="num">{worst.diff!.bars}</bdi> {L("شمعة", "bars of")} <bdi>{compareTf}</bdi>.{" "}
                </>
              ) : !real ? (
                L("بيانات تجريبية: لم يُفعَّل أي مصدر على الخادم بعد. ", "Demo data: no source is set up on the server yet. ")
              ) : null}
              {reference?.price && (
                <>
                  {L("الشموع بسعر", "Candles use")} <bdi>{reference.price.toUpperCase()}</bdi>.
                </>
              )}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
