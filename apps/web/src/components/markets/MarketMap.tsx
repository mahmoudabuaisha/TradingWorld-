"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import type { AssetClass } from "@tradingworld/shared";
import { useApi } from "@/hooks/useApi";
import { useApp } from "@/store/useApp";
import { Card, Checks, Failed, fmt, Loading, Note, PageHead, Segments, signed, useDates, useL } from "../ui/kit";
import { SymbolSelect } from "../ui/form";
import { CLASS, FeedBadge } from "./MarketsView";

interface Cell {
  symbol: string;
  name: string;
  nameAr: string;
  assetClass: AssetClass;
  precision: number;
  market: { open: boolean };
  feed: { provider: string; state: string };
  available: boolean;
  price?: number;
  change?: number;
  volatility?: number;
  correlation?: { value: number; n: number };
}
type Metric = "change" | "volatility" | "correlation";
/** diverging red → surface → green; volatility uses one grey scale because "more" is not "better" */
const tint = (m: Metric, v: number | undefined, max: number) => {
  if (v === undefined) return "var(--field)";
  const k = Math.min(1, Math.abs(v) / (max || 1)) * 62 + 8;
  return `color-mix(in srgb, ${m === "volatility" ? "var(--ink-3)" : v >= 0 ? "var(--up)" : "var(--down)"} ${k.toFixed(0)}%, var(--field))`;
};
export function MarketMapView() {
  const { L, ar } = useL();
  const d = useDates();
  const router = useRouter();
  const setSymbol = useApp((s) => s.setSymbol);
  const [period, setPeriod] = useState<"1h" | "4h" | "1d" | "1w">("1d");
  const [metric, setMetric] = useState<Metric>("change");
  const [ref, setRef] = useState("XAUUSD");
  const [pick, setPick] = useState(["XAUUSD", "EURUSD", "GBPUSD", "USDJPY", "BTCUSD"]);
  const q = useApi<{ cells: Cell[]; timeframe: string; generatedAt: number }>(
    `/market-map?period=${period}${metric === "correlation" ? `&correlate=${ref}` : ""}`,
    60_000,
  );
  const m = useApi<{ symbols: string[]; matrix: ({ value: number; n: number } | null)[][] }>(
    pick.length > 1 ? `/correlation?symbols=${pick.join(",")}&timeframe=1h` : null,
  );
  const val = (c: Cell) => (metric === "correlation" ? c.correlation?.value : c[metric]);
  const cells = q.data?.cells ?? [];
  const max = metric === "correlation" ? 1 : Math.max(0.01, ...cells.map((c) => Math.abs(val(c) ?? 0)));
  const text = (c: Cell) => {
    const v = val(c);
    return v === undefined ? "—" : metric === "change" ? `${signed(v, 2)}%` : metric === "volatility" ? `${fmt(v, 2)}%` : fmt(v, 2);
  };
  return (
    <>
      <PageHead
        title={L("خريطة الأسواق", "Market map")}
        status={
          q.data && (
            <span className="flex items-center gap-3 text-xs text-ink-2">
              {cells[0] && <FeedBadge {...cells[0].feed} />}
              <span>
                {L("آخر تحديث", "Updated")} <bdi className="num">{d.time(q.data.generatedAt)}</bdi>
              </span>
            </span>
          )
        }
      />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Segments
          label={L("المقياس", "Measure")}
          value={metric}
          onChange={setMetric}
          items={[
            { id: "change", label: L("التغير", "Change") },
            { id: "volatility", label: L("التقلب", "Volatility") },
            { id: "correlation", label: L("الارتباط", "Correlation") },
          ]}
        />
        <Segments
          label={L("الفترة", "Period")}
          value={period}
          onChange={setPeriod}
          items={[
            { id: "1h", label: L("ساعة", "1 hour") },
            { id: "4h", label: L("4 ساعات", "4 hours") },
            { id: "1d", label: L("يوم", "Day") },
            { id: "1w", label: L("أسبوع", "Week") },
          ]}
        />
        {metric === "correlation" && (
          <label className="flex items-center gap-2 text-sm text-ink-2">
            {L("مقارنة مع", "Compared with")}
            <span className="w-52">
              <SymbolSelect value={ref} onChange={setRef} />
            </span>
          </label>
        )}
      </div>
      {q.error ? (
        <Failed error={q.error} retry={() => void q.reload()} />
      ) : !q.data ? (
        <Loading />
      ) : (
        <>
          <div className="space-y-0.5">
            {(Object.keys(CLASS) as AssetClass[])
              .filter((k) => cells.some((c) => c.assetClass === k))
              .map((k) => (
                <section key={k} className="grid gap-x-4 gap-y-1 lg:grid-cols-[96px_minmax(0,1fr)]">
                  <h2 className="pt-2 text-sm text-ink-2">{L(...CLASS[k])}</h2>
                  <div className="grid grid-cols-2 gap-0.5 sm:flex">
                    {cells
                      .filter((c) => c.assetClass === k)
                      .map((c) => (
                        <button
                          key={c.symbol}
                          className="heat min-h-[92px] min-w-0 flex-1 p-3 text-start sm:max-w-[360px]"
                          style={{ background: tint(metric, val(c), max) }}
                          onClick={() => (setSymbol(c.symbol), router.push("/chart"))}
                        >
                          <span className="flex items-baseline justify-between gap-2 text-sm">
                            <span className="font-semibold">{c.symbol}</span>
                            <span className="num text-xs">{c.available ? c.price?.toFixed(c.precision) : L("لا بيانات", "No data")}</span>
                          </span>
                          <span className="num mt-2 block text-xl font-semibold">{text(c)}</span>
                          {!c.market.open && <span className="text-xs">{L("السوق مغلق", "Market closed")}</span>}
                          <span className="sr-only">{ar ? c.nameAr : c.name}</span>
                        </button>
                      ))}
                  </div>
                </section>
              ))}
          </div>
          <p className="mt-3 text-sm text-ink-2">
            {metric === "volatility"
              ? L("كلما كان المربع أفتح زاد مدى الحركة نسبة للسعر.", "A lighter square means a wider range relative to price.")
              : metric === "correlation"
                ? L("+1 يتحركان معًا، −1 عكس بعض، 0 لا علاقة.", "+1 moves together, −1 opposite, 0 unrelated.")
                : L("الأخضر صعود والأحمر هبوط خلال الفترة.", "Green rose, red fell over the period.")}{" "}
            {L("اضغط أي مربع لفتح شارته.", "Press a square to open its chart.")}
          </p>
        </>
      )}
      <Card className="mt-8" title={L("مصفوفة الارتباط (ساعة)", "Correlation matrix (1h)")}>
        <Checks
          options={cells.map((c) => ({ id: c.symbol, label: c.symbol }))}
          value={pick}
          onChange={(v) => v.length <= 12 && setPick(v)}
        />
        {m.data && (
          <div className="mt-4 overflow-x-auto" dir="ltr">
            <table className="num text-center text-xs">
              <thead>
                <tr>
                  <th />
                  {m.data.symbols.map((s) => (
                    <th key={s} className="px-2 py-1 font-semibold">
                      {s}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {m.data.matrix.map((row, y) => (
                  <tr key={y}>
                    <th className="pe-2 text-start font-semibold">{m.data!.symbols[y]}</th>
                    {row.map((c, x) => (
                      <td
                        key={x}
                        className="h-10 min-w-[64px] border border-hair"
                        style={{ background: x === y ? "var(--raised)" : tint("correlation", c?.value, 1) }}
                        title={c ? `n=${c.n}` : undefined}
                      >
                        {c ? fmt(c.value, 2) : "—"}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Note className="mt-3">
          {L(
            "الارتباط يصف الماضي القريب وقد يتغير. لا يعني أن أحدهما يسبب الآخر.",
            "Correlation describes the recent past and can change. It doesn't mean one causes the other.",
          )}
        </Note>
      </Card>
    </>
  );
}
