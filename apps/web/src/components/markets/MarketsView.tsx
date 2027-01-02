"use client";
import { useState } from "react";
import Link from "next/link";
import { DEFAULT_INSTRUMENTS, type AssetClass, type FeedState } from "@tradingworld/shared";
import type { OverviewRow } from "@/lib/api";
import { useApi } from "@/hooks/useApi";
import { useApp } from "@/store/useApp";
import { Icon } from "../Icon";
import { Spark } from "../ui/charts";
import { Badge, Delta, DemoMark, Failed, Loading, PageHead, Segments, Stale, useDates, useL, type Tone } from "../ui/kit";
import type { Words } from "../ui/form";

export const CLASS: Record<AssetClass, Words> = {
  metal: ["المعادن", "Metals"],
  forex: ["العملات", "Forex"],
  crypto: ["العملات الرقمية", "Crypto"],
  index: ["المؤشرات", "Indices"],
  commodity: ["السلع", "Commodities"],
  stock: ["الأسهم", "Stocks"],
};
const FEED: Partial<Record<FeedState, [string, string, Tone | undefined]>> = {
  LIVE: ["مباشر", "Live", "up"],
  DELAYED: ["متأخر", "Delayed", "warn"],
  CLOSED: ["مغلق", "Closed", undefined],
};
/** A feed state in words */
export const feedText = (state: string | undefined, ar: boolean) => FEED[state as FeedState]?.[ar ? 0 : 1] ?? state ?? "";
export function FeedBadge({ state, provider }: { state?: string; provider?: string }) {
  const { L } = useL();
  const f = FEED[state as FeedState] ?? [state ?? "…", state ?? "…", "down" as Tone];
  const demo = provider === "demo" || provider === "synthetic";
  if (demo) return <DemoMark />;
  return (
    <span className="flex flex-wrap items-center gap-1">
      <Badge tone={f[2]}>{L(f[0], f[1])}</Badge>
      {provider && <span className="text-xs text-ink-3">{provider}</span>}
    </span>
  );
}
const REGIME: Record<string, Words> = {
  TRENDING: ["اتجاه", "Trending"],
  TREND: ["اتجاه", "Trending"],
  RANGING: ["عرضي", "Ranging"],
  RANGE: ["عرضي", "Ranging"],
  LOW: ["منخفض", "Low"],
  NORMAL: ["طبيعي", "Normal"],
  HIGH: ["مرتفع", "High"],
  TRENDING_UP: ["اتجاه صاعد", "Uptrend"],
  TRENDING_DOWN: ["اتجاه هابط", "Downtrend"],
  TREND_UP: ["اتجاه صاعد", "Uptrend"],
  TREND_DOWN: ["اتجاه هابط", "Downtrend"],
  TRANSITION: ["انتقالي", "Transition"],
};
export const regimeText = (r: string | undefined, ar: boolean) =>
  r ? (REGIME[r]?.[ar ? 0 : 1] ?? r.replace(/_/g, " ").toLowerCase()) : "—";
/** One watch over every market: price, change, state and, in plain words, where each price comes from. */
export function MarketsView() {
  const { L, ar } = useL();
  const d = useDates();
  const { setSymbol, watchlist, setWatchlist } = useApp();
  const [cls, setCls] = useState<AssetClass | "all" | "mine">("all");
  const q = useApi<{ rows: OverviewRow[]; generatedAt: number }>(
    `/overview?symbols=${DEFAULT_INSTRUMENTS.map((i) => i.symbol).join(",")}`,
    20_000,
  );
  const list = DEFAULT_INSTRUMENTS.filter((i) =>
    cls === "all" ? true : cls === "mine" ? watchlist.includes(i.symbol) : i.assetClass === cls,
  );
  const feedOf = (r?: OverviewRow) => ({ state: r?.feed?.state ?? (r?.error ? "OFFLINE" : undefined), provider: r?.feed?.provider });
  const key = (r?: OverviewRow) => Object.values(feedOf(r)).join();
  // one source behind every row is said once, in the head; a row that differs brings the column back
  const rows = q.data?.rows ?? [];
  const same = rows.length > 0 && rows.every((r) => key(r) === key(rows[0]));
  return (
    <>
      <PageHead
        title={L("نظرة الأسواق", "Market overview")}
        status={
          q.data && (
            <span className="flex items-center gap-3 text-xs text-ink-2">
              {same && <FeedBadge {...feedOf(rows[0])} />}
              <span>
                {L("آخر تحديث", "Updated")} <bdi className="num">{d.time(q.data.generatedAt * 1000)}</bdi>
              </span>
            </span>
          )
        }
        actions={
          <Segments
            label={L("الفئة", "Class")}
            value={cls}
            onChange={setCls}
            items={[
              { id: "all", label: L("الكل", "All") },
              { id: "mine", label: L("قائمتي", "Watchlist") },
              ...(Object.keys(CLASS) as AssetClass[])
                .filter((c) => DEFAULT_INSTRUMENTS.some((i) => i.assetClass === c))
                .map((c) => ({ id: c, label: L(...CLASS[c]) })),
            ]}
          />
        }
      />
      {!!q.error && (q.data ? <Stale retry={() => void q.reload()} /> : <Failed error={q.error} retry={() => void q.reload()} />)}
      {q.loading && !q.data ? (
        <Loading rows={10} h={40} />
      ) : (
        <div className="ledger">
          <table className="table">
            <thead>
              <tr>
                {[
                  L("الأصل", "Instrument"),
                  L("السعر", "Price"),
                  L("التغير 24 ساعة", "24h change"),
                  L("آخر 48 شمعة", "Last 48 bars"),
                  L("حالة السوق", "State"),
                  L("التقلب", "Volatility"),
                  L("الانحياز", "Bias"),
                  ...(same ? [] : [L("المصدر", "Source")]),
                ].map((h) => (
                  <th key={h}>{h}</th>
                ))}
                <th>
                  <span className="sr-only">{L("قائمتي", "Watchlist")}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {list.map((i) => {
                const r = rows.find((x) => x.symbol === i.symbol);
                const on = watchlist.includes(i.symbol);
                return (
                  <tr key={i.symbol}>
                    <td>
                      <Link
                        href="/chart"
                        onClick={() => setSymbol(i.symbol)}
                        className="inline-flex min-h-[32px] flex-wrap items-center gap-x-3 underline-offset-4 hover:underline"
                      >
                        <span className="w-[68px] font-semibold">{i.symbol}</span>
                        <span className="text-ink-2">{ar ? i.nameAr : i.name}</span>
                      </Link>
                    </td>
                    <td className="num text-base font-semibold">{r?.price?.toFixed(i.pricePrecision) ?? "—"}</td>
                    <td>{r?.changePct === undefined ? "—" : <Delta diff={r.changePct} pct={r.changePct} digits={2} short />}</td>
                    <td>{r?.spark?.length ? <Spark values={r.spark} w={120} h={26} /> : "—"}</td>
                    <td>{regimeText(r?.regime, ar)}</td>
                    <td>{regimeText(r?.volatility, ar)}</td>
                    <td className={r?.htfBias === "bullish" ? "text-up-ink" : r?.htfBias === "bearish" ? "text-down-ink" : "text-ink-2"}>
                      {r?.htfBias
                        ? r.htfBias === "bullish"
                          ? L("صاعد", "Bullish")
                          : r.htfBias === "bearish"
                            ? L("هابط", "Bearish")
                            : L("محايد", "Neutral")
                        : "—"}
                    </td>
                    {!same && (
                      <td>
                        <FeedBadge {...feedOf(r)} />
                      </td>
                    )}
                    <td className="w-12">
                      <button
                        className={`btn-icon ${on ? "!text-ink" : "!text-ink-3"}`}
                        aria-pressed={on}
                        aria-label={`${on ? L("إزالة من قائمتي", "Remove from watchlist") : L("أضف إلى قائمتي", "Add to watchlist")}: ${i.symbol}`}
                        onClick={() => setWatchlist(on ? watchlist.filter((s) => s !== i.symbol) : [...watchlist, i.symbol])}
                      >
                        <Icon name="star" size={16} className={on ? "fill-current" : ""} />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!list.length && (
            <p className="py-6 text-sm text-ink-2">
              {L("قائمتك فارغة. اضغط النجمة بجانب أي أصل.", "Your watchlist is empty. Press the star beside an instrument.")}
            </p>
          )}
        </div>
      )}
    </>
  );
}
