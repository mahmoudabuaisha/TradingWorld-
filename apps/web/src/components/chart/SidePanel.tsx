"use client";
import type { AnalysisResult, Zone } from "@tradingworld/analysis-engine";
import { biasLabel, describeRegime, levelName } from "@tradingworld/analysis-engine";
import { useApp } from "@/store/useApp";
import { Badge, useL } from "../ui/kit";

export const ZONE_STATUS: Record<Zone["status"], [string, string]> = {
  DETECTED: ["مكتشفة", "Detected"],
  CONFIRMED: ["مؤكدة", "Confirmed"],
  ACTIVE: ["نشطة", "Active"],
  TESTED: ["مختبرة", "Tested"],
  REACTED: ["تفاعلت", "Reacted"],
  WEAKENED: ["ضعفت", "Weakened"],
  INVALIDATED: ["ملغاة", "Invalidated"],
};
function ZoneItem({ z, precision, selected, onSelect }: { z: Zone; precision: number; selected?: string; onSelect: (z: Zone) => void }) {
  const { L } = useL();
  const dead = z.status === "INVALIDATED";
  return (
    <li>
      <button
        onClick={() => onSelect(z)}
        aria-pressed={selected === z.id}
        className={`flex w-full items-center gap-2.5 border-b border-hair px-2 py-2 text-start transition-colors ${selected === z.id ? "bg-hover" : "hover:bg-hover"} ${dead ? "opacity-60" : ""}`}
      >
        <span className={`h-8 w-0.5 flex-none ${z.direction === "bullish" ? "bg-up" : "bg-down"}`} />
        <span className="min-w-0 flex-1">
          <span className={`block truncate text-sm ${dead ? "line-through" : ""}`}>{L(z.nameAr, z.name)}</span>
          <span className="block text-xs text-ink-3">
            {L(...ZONE_STATUS[z.status])} <bdi className="num">{`${z.bottom.toFixed(precision)} – ${z.top.toFixed(precision)}`}</bdi>
          </span>
        </span>
        {!dead && <span className="num text-base font-semibold">{z.score}</span>}
      </button>
    </li>
  );
}
/** What the engine reads on this chart: context, higher timeframes, zones, key levels. */
export function SidePanel({
  analysis,
  precision,
  selected,
  onSelect,
  empty,
}: {
  analysis?: AnalysisResult;
  precision: number;
  selected?: string;
  onSelect: (z: Zone) => void;
  empty: string;
}) {
  const { L, T, ar } = useL();
  const { showLowQuality, toggleLowQuality, showInvalidated, toggleInvalidated } = useApp();
  if (!analysis) return <p className="px-4 py-2 text-sm leading-7 text-ink-2">{empty}</p>;
  const sweep = analysis.base.sweeps.filter((s) => s.reclaimed).at(-1);
  const event = analysis.base.structure.events.at(-1);
  const zones = [...analysis.zones].sort(
    (a, b) => Number(a.status === "INVALIDATED") - Number(b.status === "INVALIDATED") || b.score - a.score,
  );
  const rows: [string, string][] = [
    [L("حالة السوق", "Market state"), T(describeRegime(analysis.base.regime))],
    [L("الهيكل", "Structure"), T(biasLabel(analysis.base.bias)) + (event ? ` · ${event.kind}` : "")],
    [
      L("آخر سحب سيولة", "Last liquidity sweep"),
      sweep
        ? `${sweep.side === "sell-side" ? L("سيولة البيع", "Sell-side") : L("سيولة الشراء", "Buy-side")} ${sweep.level.toFixed(precision)}`
        : "—",
    ],
  ];
  const head = "mb-2 text-sm font-semibold";
  return (
    <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-4 pb-4">
      <dl className="space-y-1.5 text-sm">
        {rows.map(([k, v]) => (
          <div key={k} className="flex justify-between gap-3">
            <dt className="text-ink-3">{k}</dt>
            <dd className="text-end">{v}</dd>
          </div>
        ))}
      </dl>
      <section>
        <h3 className={head}>{L("الفريمات الأعلى", "Higher timeframes")}</h3>
        <div className="flex flex-wrap gap-1.5">
          {analysis.htf.map((h) => (
            <Badge key={h.timeframe} tone={h.bias === "bullish" ? "up" : h.bias === "bearish" ? "down" : undefined}>
              <span className="num">{h.timeframe}</span> {T(biasLabel(h.bias))}
            </Badge>
          ))}
        </div>
      </section>
      <section>
        <h3 className={head}>
          {L("المناطق", "Zones")} <span className="num text-ink-3">{analysis.zones.length}</span>
        </h3>
        <ul className="-mx-2 border-t border-hair">
          {zones.map((z) => (
            <ZoneItem key={z.id} z={z} precision={precision} selected={selected} onSelect={onSelect} />
          ))}
        </ul>
        {!zones.length && (
          <p className="text-sm text-ink-3">{L("لا منطقة تتجاوز حد الجودة الآن.", "No zone is above the quality threshold now.")}</p>
        )}
        <div className="mt-3 space-y-1.5 text-xs text-ink-2">
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={showLowQuality} onChange={toggleLowQuality} />
            <span>
              {L("أظهر المناطق منخفضة الجودة", "Show low-quality zones")} <bdi className="num">({analysis.hiddenLowQuality})</bdi>
            </span>
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={showInvalidated} onChange={toggleInvalidated} />
            {L("أظهر الملغاة حديثًا", "Show recently invalidated")}
          </label>
        </div>
      </section>
      <section>
        <h3 className={head}>{L("مستويات مهمة", "Key levels")}</h3>
        <ul className="space-y-1.5 text-sm">
          {analysis.keyLevels.slice(0, 6).map((k) => (
            <li key={k.id} className="flex justify-between gap-2">
              <span className="truncate text-ink-2" dir={ar ? undefined : "ltr"}>
                {levelName(k.label, ar)}
              </span>
              <span className="num">{k.price.toFixed(precision)}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
