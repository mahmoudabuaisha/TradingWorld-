"use client";
import { useState } from "react";
import Link from "next/link";
import { DEFAULT_INSTRUMENTS, type AssetClass, type FeedState } from "@tradingworld/shared";
import type { OverviewRow } from "@/lib/api";
import { useApi } from "@/hooks/useApi";
import { useApp } from "@/store/useApp";
import { Icon } from "../Icon";
import { AssetIcon } from "../ui/AssetIcon";
import { Spark } from "../ui/charts";
import { Badge, Card, Failed, fmt, Loading, PageHead, Segments, signClass, useDates, useL, type Tone } from "../ui/kit";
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
  return (
    <span className="flex flex-wrap items-center gap-1">
      <Badge tone={demo ? "warn" : f[2]}>{demo ? L("بيانات تجريبية", "Demo data") : L(f[0], f[1])}</Badge>
      {provider && !demo && <span className="text-[11px] text-ink-3">{provider}</span>}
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
  return (
    <>
      <PageHead
        icon="markets"
        title={L("نظرة الأسواق", "Market overview")}
        sub={L(
          "كل الأسواق في مراقبة واحدة، ومصدر كل سعر مكتوب بجانبه.",
          "Every market in one watch, with the source of each price beside it.",
        )}
        actions={q.data && <span className="text-xs text-ink-3">{d.time(q.data.generatedAt * 1000)}</span>}
      />
      <div className="mb-4 overflow-x-auto">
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
      </div>
      {!!q.error && <Failed error={q.error} retry={() => void q.reload()} />}
      {q.loading && !q.data ? (
        <Loading />
      ) : (
        <Card pad={false}>
          <div className="overflow-x-auto">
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
                    L("المصدر", "Source"),
                    "",
                  ].map((h, i) => (
                    <th key={i}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {list.map((i) => {
                  const r = q.data?.rows.find((x) => x.symbol === i.symbol);
                  const on = watchlist.includes(i.symbol);
                  return (
                    <tr key={i.symbol}>
                      <td>
                        <Link href="/chart" onClick={() => setSymbol(i.symbol)} className="flex items-center gap-2.5">
                          <AssetIcon symbol={i.symbol} size={34} />
                          <span>
                            <span className="block font-semibold">{i.symbol}</span>
                            <span className="block text-xs text-ink-3">{ar ? i.nameAr : i.name}</span>
                          </span>
                        </Link>
                      </td>
                      <td className="num font-semibold">{r?.price?.toFixed(i.pricePrecision) ?? "—"}</td>
                      <td className={`num ${signClass(r?.changePct)}`}>
                        {r?.changePct === undefined ? "—" : `${r.changePct > 0 ? "+" : ""}${fmt(r.changePct)}%`}
                      </td>
                      <td>{r?.spark?.length ? <Spark values={r.spark} /> : "—"}</td>
                      <td className="text-sm">{regimeText(r?.regime, ar)}</td>
                      <td className="text-sm">{regimeText(r?.volatility, ar)}</td>
                      <td>
                        {r?.htfBias ? (
                          <Badge tone={r.htfBias === "bullish" ? "up" : r.htfBias === "bearish" ? "down" : undefined}>
                            {r.htfBias === "bullish"
                              ? L("صاعد", "Bullish")
                              : r.htfBias === "bearish"
                                ? L("هابط", "Bearish")
                                : L("محايد", "Neutral")}
                          </Badge>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td>
                        <FeedBadge state={r?.feed?.state ?? (r?.error ? "OFFLINE" : undefined)} provider={r?.feed?.provider} />
                      </td>
                      <td>
                        <button
                          className={`btn-icon ${on ? "text-accent-ink" : ""}`}
                          aria-pressed={on}
                          aria-label={on ? L("إزالة من قائمتي", "Remove from watchlist") : L("أضف إلى قائمتي", "Add to watchlist")}
                          onClick={() => setWatchlist(on ? watchlist.filter((s) => s !== i.symbol) : [...watchlist, i.symbol])}
                        >
                          <Icon name="star" size={16} />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {!list.length && (
            <p className="p-6 text-center text-sm text-ink-3">
              {L("قائمتك فارغة. اضغط النجمة بجانب أي أصل.", "Your watchlist is empty. Press the star beside an instrument.")}
            </p>
          )}
        </Card>
      )}
    </>
  );
}
