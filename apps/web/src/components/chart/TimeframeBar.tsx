"use client";
import { useEffect, useRef, useState } from "react";
import { chartFrame, isTimeframe, TIMEFRAME_GROUPS } from "@tradingworld/shared";
import { useApp } from "@/store/useApp";
import { Icon } from "../Icon";
import { useL } from "../ui/kit";

/** Pinned timeframes in a row, every group in a menu, and a box to build a custom one from the source's real bars. */
export function TimeframeBar({ value, onChange, compact }: { value: string; onChange: (id: string) => void; compact?: boolean }) {
  const { L } = useL();
  const { favoriteTimeframes, customTimeframes, setPrefs } = useApp();
  const [open, setOpen] = useState(false);
  const [n, setN] = useState("45");
  const [unit, setUnit] = useState("m");
  const [bad, setBad] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const off = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !box.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener("pointerdown", off);
    window.addEventListener("keydown", off);
    return () => {
      window.removeEventListener("pointerdown", off);
      window.removeEventListener("keydown", off);
    };
  }, [open]);
  const pinned = [...favoriteTimeframes, ...customTimeframes];
  const row = compact ? [value] : pinned.includes(value) ? pinned : [...pinned, value];
  const pin = (id: string) => {
    if (isTimeframe(id))
      setPrefs({
        favoriteTimeframes: favoriteTimeframes.includes(id) ? favoriteTimeframes.filter((x) => x !== id) : [...favoriteTimeframes, id],
      });
    else
      setPrefs({
        customTimeframes: customTimeframes.includes(id) ? customTimeframes.filter((x) => x !== id) : [...customTimeframes, id].slice(-8),
      });
  };
  const pick = (id: string) => {
    onChange(id);
    setOpen(false);
  };
  const add = () => {
    const id = `${Number(n)}${unit}`;
    if (!chartFrame(id)) return setBad(true);
    if (!isTimeframe(id) && !customTimeframes.includes(id)) pin(id);
    pick(id);
  };
  return (
    <div ref={box} className="relative flex items-center gap-0.5" dir="ltr">
      {row.map((id) => (
        <button
          key={id}
          type="button"
          onClick={() => (compact ? setOpen(!open) : onChange(id))}
          aria-pressed={id === value}
          className={`num min-h-[34px] rounded-md px-2 text-sm ${id === value ? "sel" : "text-ink-2 hover:bg-hover hover:text-ink"} ${compact ? "" : id === value ? "" : "hidden sm:block"}`}
        >
          {id}
        </button>
      ))}
      <button
        type="button"
        className="btn-icon"
        aria-expanded={open}
        aria-label={L("كل الفريمات", "All timeframes")}
        onClick={() => setOpen(!open)}
      >
        <Icon name="down" size={15} />
      </button>
      {open && (
        <div className="card absolute left-0 top-full z-40 mt-1 w-[320px] max-w-[calc(100vw-24px)] p-3 shadow-sheet" dir={L("rtl", "ltr")}>
          <div className="max-h-[50vh] space-y-3 overflow-y-auto">
            {TIMEFRAME_GROUPS.map((g) => (
              <div key={g.id}>
                <p className="mb-1 text-xs text-ink-3">{L(g.ar, g.en)}</p>
                {g.items.length ? (
                  <div className="flex flex-wrap gap-1" dir="ltr">
                    {[...g.items].map((id) => (
                      <span
                        key={id}
                        className={`flex items-center rounded-md border ${id === value ? "border-accent bg-accent-wash" : "border-hair"}`}
                      >
                        <button type="button" className="num min-h-[32px] px-2 text-sm hover:text-accent-ink" onClick={() => pick(id)}>
                          {id}
                        </button>
                        <button
                          type="button"
                          className={`px-1.5 py-2 ${pinned.includes(id) ? "text-accent" : "text-ink-3"}`}
                          aria-pressed={pinned.includes(id)}
                          aria-label={`${L("تثبيت", "Pin")} ${id}`}
                          onClick={() => pin(id)}
                        >
                          <Icon name="star" size={12} />
                        </button>
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-ink-3">
                    {L("لا يوفرها مصدر الأسعار الحالي.", "The current price source doesn't serve them.")}
                  </p>
                )}
              </div>
            ))}
          </div>
          <form
            className="mt-3 border-t border-hair pt-3"
            onSubmit={(e) => {
              e.preventDefault();
              add();
            }}
          >
            <p className="mb-1.5 text-sm">{L("فريم مخصص", "Custom timeframe")}</p>
            <div className="flex gap-2">
              <input
                className="input num w-20"
                inputMode="numeric"
                aria-label={L("العدد", "Number")}
                aria-invalid={bad}
                value={n}
                onChange={(e) => (setN(e.target.value.replace(/\D/g, "").slice(0, 4)), setBad(false))}
              />
              <select
                className="input flex-1"
                aria-label={L("الوحدة", "Unit")}
                value={unit}
                onChange={(e) => (setUnit(e.target.value), setBad(false))}
              >
                <option value="m">{L("دقيقة", "minutes")}</option>
                <option value="h">{L("ساعة", "hours")}</option>
                <option value="d">{L("يوم", "days")}</option>
                <option value="w">{L("أسبوع", "weeks")}</option>
                <option value="M">{L("شهر", "months")}</option>
                <option value="Y">{L("سنة", "years")}</option>
              </select>
              <button className="btn">{L("عرض", "Show")}</button>
            </div>
            <p className={`mt-1.5 text-xs ${bad ? "text-down-ink" : "text-ink-3"}`}>
              {bad
                ? L("لا يمكن بناء هذا الفريم من شموع المصدر.", "That can't be built from the source's bars.")
                : L("يُجمَّع من شموع المصدر الحقيقية.", "Built from the source's real bars.")}
            </p>
          </form>
        </div>
      )}
    </div>
  );
}
