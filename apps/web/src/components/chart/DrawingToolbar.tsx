"use client";
import type { DrawingKind } from "@tradingworld/shared";
import { Icon, type IconName } from "../Icon";
import { useL } from "../ui/kit";

export type Tool = "select" | DrawingKind;

export const TOOLS: { id: Tool; icon: IconName; key: string; ar: string; en: string }[] = [
  { id: "select", icon: "cursor", key: "V", ar: "تحديد وتحريك", en: "Select and move" },
  { id: "trendline", icon: "trendline", key: "T", ar: "خط اتجاه", en: "Trend line" },
  { id: "ray", icon: "ray", key: "Y", ar: "شعاع", en: "Ray" },
  { id: "hline", icon: "hline", key: "H", ar: "خط أفقي", en: "Horizontal line" },
  { id: "vline", icon: "vline", key: "L", ar: "خط عمودي", en: "Vertical line" },
  { id: "rect", icon: "rect", key: "R", ar: "منطقة", en: "Zone" },
  { id: "fib", icon: "fib", key: "F", ar: "فيبوناتشي", en: "Fibonacci" },
  { id: "arrow", icon: "arrow", key: "A", ar: "سهم", en: "Arrow" },
  { id: "measure", icon: "measure", key: "M", ar: "قياس", en: "Measure" },
  { id: "text", icon: "text", key: "X", ar: "نص", en: "Text" },
];

/** Drawing tools: a column at the chart's left edge, or a scrolling row on a phone. */
export function DrawingToolbar({
  tool,
  setTool,
  selected,
  onDelete,
  onClear,
  count,
  visible,
  onVisible,
  className = "",
}: {
  tool: Tool;
  setTool: (t: Tool) => void;
  selected: boolean;
  onDelete: () => void;
  onClear: () => void;
  count: number;
  visible: boolean;
  onVisible: () => void;
  className?: string;
}) {
  const { L } = useL();
  const cell = "grid h-9 w-9 flex-none place-items-center rounded-md transition-colors";
  const btn = (icon: IconName, label: string, on: () => void, off?: boolean) => (
    <button
      type="button"
      className={`${cell} text-ink-2 hover:bg-hover hover:text-ink disabled:opacity-30`}
      aria-label={label}
      title={label}
      disabled={off}
      onClick={on}
    >
      <Icon name={icon} size={17} />
    </button>
  );
  return (
    <div role="toolbar" aria-label={L("أدوات الرسم", "Drawing tools")} className={`flex gap-0.5 ${className}`} dir="ltr">
      {TOOLS.map((t) => (
        <button
          key={t.id}
          type="button"
          onClick={() => setTool(t.id)}
          aria-pressed={tool === t.id}
          aria-label={`${L(t.ar, t.en)} (${t.key})`}
          title={`${L(t.ar, t.en)} · ${t.key}`}
          className={`${cell} ${tool === t.id ? "sel" : "text-ink-2 hover:bg-hover hover:text-ink"}`}
        >
          <Icon name={t.icon} size={18} />
        </button>
      ))}
      <span className="m-1 flex-none border-s border-t border-hair" />
      {btn(
        visible ? "eye" : "eye-off",
        visible ? L("إخفاء رسوماتي", "Hide my drawings") : L("إظهار رسوماتي", "Show my drawings"),
        onVisible,
      )}
      {btn("trash", L("حذف المحدد (Delete)", "Delete selected (Delete)"), onDelete, !selected)}
      {btn("close", L("مسح كل رسومات هذا الأصل", "Clear every drawing on this instrument"), onClear, !count)}
    </div>
  );
}
