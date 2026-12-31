"use client";
import { useState } from "react";
import type { Zone } from "@tradingworld/analysis-engine";
import { useApp } from "@/store/useApp";
import { t, type Dict } from "@/i18n/dictionary";
import { api } from "@/lib/api";
import { Icon } from "../Icon";
import { ConfluenceStack } from "./ConfluenceStack";
import { ZONE_STATUS } from "./SidePanel";
import { ZoneFeedback, type TrackContext } from "./ZoneFeedback";
import { zoneTrackKey } from "@tradingworld/shared";

/** The card of a chosen zone, tied to it on the chart by a line: reasons, the score's make-up, weaknesses, invalidation. */
export function ZoneDetails({
  zone,
  precision,
  onClose,
  track,
}: {
  zone: Zone;
  precision: number;
  onClose: () => void;
  track?: TrackContext;
}) {
  const { locale, token, symbol } = useApp();
  const [alertState, setAlertState] = useState<"idle" | "ok" | "err">("idle");
  const L = (k: keyof Dict["chart"]) => t(locale, "chart", k);
  const ar = locale === "ar";
  const dir = zone.direction === "bullish" ? (ar ? "طلب" : "Demand") : ar ? "عرض" : "Supply";
  const dead = zone.status === "INVALIDATED";
  return (
    <div className="sheet flex max-h-[56vh] flex-col overflow-hidden shadow-sheet">
      <div className="flex items-start justify-between gap-3 border-b border-hair px-4 py-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className={`chip ${zone.direction === "bullish" ? "text-up-ink" : "text-down-ink"}`}>{dir}</span>
            <span className="num text-xs text-ink-3">{zone.timeframe}</span>
            {dead && <span className="stamp">{ar ? "ملغاة" : "Invalidated"}</span>}
          </div>
          <div className={`font-semibold leading-snug ${dead ? "text-ink-2" : ""}`}>{locale === "ar" ? zone.nameAr : zone.name}</div>
          <div className="text-xs text-ink-3">
            <bdi className="num">{zone.score} / 100</bdi> · {ZONE_STATUS[zone.status][ar ? 0 : 1]}
            {zone.tests ? ` · ${ar ? "اختبارات" : "tests"} ${zone.tests}` : ""} ·{" "}
            <bdi className="num">{`${zone.bottom.toFixed(precision)} – ${zone.top.toFixed(precision)}`}</bdi>
          </div>
        </div>
        <button onClick={onClose} className="btn-ghost px-2" aria-label={ar ? "إغلاق" : "Close"}>
          <Icon name="close" size={16} />
        </button>
      </div>
      <div className="space-y-3 overflow-y-auto px-4 py-3 text-sm">
        {dead && (
          <p className="text-stamp">
            {locale === "ar"
              ? "أُبطلت هذه المنطقة بإغلاق شمعة خلف حدها البعيد. تبقى معروضة للتعلم منها ولا تدخل في العدّ."
              : "This zone was invalidated by a candle close beyond its far edge. It stays visible to learn from and is not counted."}
          </p>
        )}
        <p className="text-ink-2">{zone.explanation.summary[locale]}</p>
        <div>
          <h4 className="font-semibold">{L("why")}</h4>
          <ol className="mt-1 list-decimal space-y-1 ps-5">
            {zone.explanation.reasons.map((r, i) => (
              <li key={i}>{r[locale]}</li>
            ))}
          </ol>
        </div>
        <div>
          <h4 className="font-semibold">{ar ? "مكوّنات الدرجة" : "What makes the score"}</h4>
          <div className="mt-2">
            <ConfluenceStack
              factors={zone.factors}
              score={zone.score}
              direction={zone.direction}
              locale={locale}
              scale={1.8}
              minH={20}
              offH={14}
            />
          </div>
        </div>
        {zone.explanation.weaknesses.length > 0 && (
          <div>
            <h4 className="font-semibold">{L("weakens")}</h4>
            <ul className="mt-1 list-disc space-y-1 ps-5 text-ink-2">
              {zone.explanation.weaknesses.map((w, i) => (
                <li key={i}>{w[locale]}</li>
              ))}
            </ul>
          </div>
        )}
        <div>
          <h4 className="font-semibold text-stamp">{L("invalidation")}</h4>
          <p className="text-stamp">{zone.explanation.invalidation[locale]}</p>
        </div>
        {zone.htfContext.length > 0 && (
          <p className="text-xs text-ink-3">
            {ar ? "الفريمات الأعلى" : "Higher timeframes"}: <bdi className="num">{zone.htfContext.join(" · ")}</bdi>
          </p>
        )}
        {!dead && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              disabled={!token || alertState === "ok"}
              className="btn"
              onClick={async () => {
                try {
                  await api.createAlert(token!, {
                    symbol,
                    kind: "zone_enter",
                    zoneId: track ? zoneTrackKey(track, zone) : zone.id,
                    zoneTop: zone.top,
                    zoneBottom: zone.bottom,
                    note: zone.name,
                  });
                  setAlertState("ok");
                } catch {
                  setAlertState("err");
                }
              }}
            >
              <Icon name="bell" size={15} />
              {L("setAlert")} {alertState === "ok" ? "✓" : alertState === "err" ? "!" : ""}
            </button>
            {!token && (
              <span className="text-[11px] text-ink-3">{locale === "ar" ? "سجّل الدخول لإنشاء تنبيه" : "Sign in to create alerts"}</span>
            )}
          </div>
        )}
        {!dead && track && <ZoneFeedback zone={zone} ctx={track} />}
      </div>
    </div>
  );
}
