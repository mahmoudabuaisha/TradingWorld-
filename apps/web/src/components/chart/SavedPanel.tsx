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
      <Empty
        icon="lock"
        title={L("سجّل الدخول لحفظ تحليلاتك", "Sign in to save analyses")}
        action={
          <Link className="btn" href="/login">
            {L("دخول", "Sign in")}
          </Link>
        }
      />
    );
  return (
    <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-3">
      <button className="btn w-full" onClick={onSave}>
        <Icon name="bookmark" size={16} />
        {L("حفظ التحليل الحالي", "Save the current analysis")}
      </button>
      {list.map((a) => (
        <button
          key={a.id}
          type="button"
          aria-pressed={current === a.id}
          onClick={() => onOpen(current === a.id ? undefined : a.id)}
          className={`block w-full rounded-lg border p-2.5 text-start text-sm transition-colors ${current === a.id ? "border-accent bg-accent-wash" : "border-hair hover:bg-hover"}`}
        >
          <span className="flex items-center gap-2">
            <b className="min-w-0 flex-1 truncate">{a.data.title}</b>
            <Badge tone={a.data.bias === "bullish" ? "up" : a.data.bias === "bearish" ? "down" : undefined}>
              {a.data.bias === "bullish" ? L("صاعد", "Bullish") : a.data.bias === "bearish" ? L("هابط", "Bearish") : L("محايد", "Neutral")}
            </Badge>
          </span>
          <span className="mt-0.5 block text-xs text-ink-3">
            <span className="num">{a.data.timeframe}</span> · {d.full(a.createdAt)}
          </span>
        </button>
      ))}
      {!list.length && (
        <p className="py-4 text-center text-sm text-ink-3">
          {L("لا تحليلات محفوظة على هذا الأصل.", "No saved analyses on this instrument.")}
        </p>
      )}
      <Link className="block py-1 text-center text-sm text-accent-ink underline" href="/snapshots">
        {L("كل اللقطات والتحليلات", "All snapshots and analyses")}
      </Link>
    </div>
  );
}
