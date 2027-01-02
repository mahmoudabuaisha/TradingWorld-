"use client";
import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { errorText } from "@/lib/client";
import { useApp } from "@/store/useApp";
import { Icon } from "../Icon";
import { useL } from "../ui/kit";

const SUGGEST = {
  ar: ["لماذا هذه المنطقة؟", "ما الذي يبطلها؟", "ماذا على الفريمات الأعلى؟", "أين السيولة المهمة؟"],
  en: ["Why this zone?", "What invalidates it?", "What do higher timeframes show?", "Where is the key liquidity?"],
};

/** Questions about the chart on screen, answered from the engine's reading only. */
export function AiChat({ zoneId }: { zoneId?: string }) {
  const { L, ar } = useL();
  const { locale, symbol, timeframe } = useApp();
  const source = useApp((s) => s.sources[symbol]);
  const [msgs, setMsgs] = useState<{ role: "user" | "ai" | "error"; text: string }[]>([]);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => setMsgs([]), [symbol, timeframe]);
  useEffect(() => {
    if (msgs.length) end.current?.scrollIntoView({ block: "nearest" });
  }, [msgs]);

  const ask = async (question: string) => {
    if (!question.trim() || busy) return;
    setMsgs((m) => [...m, { role: "user", text: question }]);
    setQ("");
    setBusy(true);
    try {
      const r = await api.chat({ symbol, timeframe, question, locale, zoneId, source });
      setMsgs((m) => [...m, { role: "ai", text: r.answer }]);
    } catch (e) {
      setMsgs((m) => [...m, { role: "error", text: errorText(e, ar) }]);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex min-h-[180px] flex-1 flex-col">
      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-3 text-sm" aria-live="polite">
        {!msgs.length && (
          <div className="flex flex-wrap gap-1.5">
            {SUGGEST[locale].map((s) => (
              <button
                key={s}
                className="rounded border border-hair px-2 py-1 text-xs text-ink-2 hover:border-control hover:text-ink"
                onClick={() => void ask(s)}
              >
                {s}
              </button>
            ))}
          </div>
        )}
        {msgs.map((m, i) => (
          <div
            key={i}
            className={`whitespace-pre-wrap rounded px-3 py-2 leading-6 ${m.role === "user" ? "ms-6 bg-hover" : m.role === "error" ? "text-down-ink" : "me-3"}`}
          >
            {m.text}
          </div>
        ))}
        {busy && <p className="text-xs text-ink-3">{L("يقرأ الشارت…", "Reading the chart…")}</p>}
        <div ref={end} />
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void ask(q);
        }}
        className="flex gap-2 border-t border-hair p-2"
      >
        <input
          className="input"
          value={q}
          aria-label={L("سؤال عن الشارت", "A question about the chart")}
          onChange={(e) => setQ(e.target.value)}
          placeholder={L("اسأل عن هذا الشارت…", "Ask about this chart…")}
        />
        <button className="btn" disabled={busy || !q.trim()} aria-label={L("إرسال", "Send")}>
          <Icon name="send" size={16} />
        </button>
      </form>
    </div>
  );
}
