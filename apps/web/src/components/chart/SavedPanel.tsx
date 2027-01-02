"use client";
import Link from "next/link";
import { useApp } from "@/store/useApp";
import { useRecords } from "@/hooks/useRecords";
import { Icon } from "../Icon";
import { Badge, Empty, useDates, useL } from "../ui/kit";

/** Analyses the user saved on this instrument; opening one lays it over the chart as it was. */
export function SavedPanel({
  symbol,
  current,
  onOpen,
  onSave,
}: {
  symbol: string;
  current?: string;
  onOpen: (id: string | undefined) => void;
  onSave: () => void;
}) {
  const { L } = useL();
  const d = useDates();
  const token = useApp((s) => s.token);
  const q = useRecords("analysis");
  const list = q.items.filter((a) => a.data.symbol === symbol);
  if (!token)
    return (
      <div className="px-4">
        <Empty
          title={L("سجّل الدخول لحفظ تحليلاتك", "Sign in to save analyses")}
          action={
            <Link className="btn" href="/login">
              {L("دخول", "Sign in")}
            </Link>
          }
        />
      </div>
    );
  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
      <button className="btn mb-3 w-full" onClick={onSave}>
        <Icon name="bookmark" size={16} />
        {L("حفظ التحليل الحالي", "Save the current analysis")}
      </button>
      {list.map((a) => (
        <button
          key={a.id}
          type="button"
          aria-pressed={current === a.id}
          onClick={() => onOpen(current === a.id ? undefined : a.id)}
          className={`block w-full border-t border-hair px-2 py-2.5 text-start text-sm transition-colors ${current === a.id ? "bg-hover" : "hover:bg-hover"}`}
        >
          <span className="flex items-center gap-2">
            <b className="min-w-0 flex-1 truncate">{a.data.title}</b>
            <Badge tone={a.data.bias === "bullish" ? "up" : a.data.bias === "bearish" ? "down" : undefined}>
              {a.data.bias === "bullish" ? L("صاعد", "Bullish") : a.data.bias === "bearish" ? L("هابط", "Bearish") : L("محايد", "Neutral")}
            </Badge>
          </span>
          <span className="mt-0.5 block text-xs text-ink-3">
            <span className="num">{a.data.timeframe}</span> {d.full(a.createdAt)}
          </span>
        </button>
      ))}
      {!list.length && (
        <p className="py-2 text-sm text-ink-2">{L("لا تحليلات محفوظة على هذا الأصل.", "No saved analyses on this instrument.")}</p>
      )}
      <Link className="block border-t border-hair pt-3 text-sm text-ink underline underline-offset-4" href="/snapshots">
        {L("كل اللقطات والتحليلات", "All snapshots and analyses")}
      </Link>
    </div>
  );
}
