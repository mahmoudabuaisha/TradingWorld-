"use client";
import { useCallback, useEffect, useState } from "react";
import type { DrawStep, ReviewNote } from "@tradingworld/analysis-engine";
import type { Drawing } from "@tradingworld/shared";
import { get } from "@/lib/client";
import { blank, saveRecord } from "@/hooks/useRecords";
import { Icon, type IconName } from "../Icon";
import { Note, useAction, useL } from "../ui/kit";
import { AiChat } from "./AiChat";
import { TOOLS } from "./DrawingToolbar";

interface Plan {
  steps: DrawStep[];
  notes: ReviewNote[];
  enough: boolean;
  bars: number;
  time: number;
}
/** The assistant's own layer. It is drawn step by step, can be stopped or wiped, and never touches the user's drawings. */
export function useAssistant(symbol: string, frame: string, source?: string) {
  const [plan, setPlan] = useState<Plan>();
  const [shown, setShown] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [active, setActive] = useState<string>();
  const [review, setReview] = useState(false);
  const clear = useCallback(() => {
    setPlan(undefined);
    setShown(0);
    setPlaying(false);
    setActive(undefined);
    setReview(false);
  }, []);
  useEffect(clear, [symbol, frame, clear]);
  useEffect(() => {
    if (!playing || !plan) return;
    if (shown >= plan.steps.length) return setPlaying(false);
    const t = setTimeout(
      () => {
        setActive(plan.steps[shown]!.id);
        setShown(shown + 1);
      },
      shown ? 1600 : 150,
    );
    return () => clearTimeout(t);
  }, [playing, plan, shown]);
  const fetchPlan = () => get<Plan>(`/ai/draw?symbol=${symbol}&timeframe=${frame}${source ? `&source=${source}` : ""}`);
  return {
    plan,
    playing,
    active,
    setActive,
    setPlaying,
    clear,
    shown,
    review,
    draw: async () => {
      const p = await fetchPlan();
      setPlan(p);
      setShown(0);
      setPlaying(p.enough);
    },
    check: async () => {
      const p = await fetchPlan();
      setPlan((old) => ({ ...p, steps: old?.steps ?? p.steps }));
      setReview(true);
    },
    steps: plan?.steps.slice(0, shown) ?? [],
    notes: review ? (plan?.notes ?? []) : [],
  };
}
const KIND: Record<DrawStep["kind"], IconName> = {
  structure: "trend",
  level: "hline",
  zone: "rect",
  invalidation: "warning",
  scenario: "ray",
};
const TONE = { ok: ["check", "text-up-ink"], check: ["warning", "text-accent-ink"], nodata: ["info", "text-ink-3"] } as const;

export function AssistPanel({
  a,
  symbol,
  frame,
  drawings,
  signedIn,
  supported,
  zoneId,
  onSelectDrawing,
}: {
  a: ReturnType<typeof useAssistant>;
  symbol: string;
  frame: string;
  drawings: Drawing[];
  signedIn: boolean;
  /** the engine reads the served timeframes only */
  supported: boolean;
  zoneId?: string;
  onSelectDrawing: (id: string) => void;
}) {
  const { L, T } = useL();
  const { busy, run } = useAction();
  const save = () => {
    const line = (s: DrawStep) => `- **${T(s.title)}**: ${T(s.explain)}`;
    const body = [
      `${symbol} · ${frame} · ${new Date((a.plan?.time ?? 0) * 1000).toISOString().slice(0, 16)} UTC`,
      ...(a.steps.length ? [`## ${L("ما رسمه المساعد", "What the assistant drew")}`, ...a.steps.map(line)] : []),
      ...(a.notes.length ? [`## ${L("مراجعة رسوماتي", "Review of my drawings")}`, ...a.notes.map((n) => `- ${T(n.text)}`)] : []),
    ].join("\n");
    return saveRecord(
      "note",
      blank("note", { title: L(`تقرير المساعد: ${symbol} ${frame}`, `Assistant report: ${symbol} ${frame}`), body, tags: ["AI", symbol] }),
    );
  };
  if (!supported)
    return (
      <div className="p-3">
        <Note icon="info">
          {L(
            "المساعد يقرأ الفريمات القياسية. انتقل إلى فريم مثل 15m أو 1h ليرسم ويشرح.",
            "The assistant reads the standard timeframes. Switch to one such as 15m or 1h.",
          )}
        </Note>
      </div>
    );
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="max-h-[60%] flex-none space-y-3 overflow-y-auto border-b border-hair p-3">
        <div className="grid grid-cols-2 gap-2">
          <button className="btn" disabled={busy} onClick={() => void run(a.draw)}>
            <Icon name="spark" size={16} />
            {L("ارسم واشرح", "Draw and explain")}
          </button>
          <button className="btn-line" disabled={busy || !signedIn || !drawings.length} onClick={() => void run(a.check)}>
            <Icon name="check" size={16} />
            {L("راجع رسوماتي", "Review my drawings")}
          </button>
        </div>
        {!signedIn && (
          <p className="text-xs text-ink-3">{L("مراجعة رسوماتك تحتاج تسجيل الدخول.", "Reviewing your drawings needs you to sign in.")}</p>
        )}
        {signedIn && !drawings.length && (
          <p className="text-xs text-ink-3">
            {L("ارسم على الشارت أولًا ليراجع المساعد رسمك.", "Draw on the chart first, then ask for a review.")}
          </p>
        )}
        {a.plan && !a.plan.enough && !a.review && (
          <Note tone="warn">
            {L("عدد الشموع لا يكفي لتحليل موثوق", "Too few bars for a reliable reading")} (<span className="num">{a.plan.bars}</span>).
          </Note>
        )}
        {a.shown > 0 && a.plan && (
          <ol className="space-y-1" aria-live="polite">
            {a.steps.map((s, i) => (
              <li key={s.id}>
                <button
                  type="button"
                  onClick={() => (a.setPlaying(false), a.setActive(a.active === s.id ? undefined : s.id))}
                  aria-expanded={a.active === s.id}
                  className={`w-full rounded-lg border p-2.5 text-start text-sm transition-colors ${a.active === s.id ? "border-accent bg-accent-wash" : "border-hair hover:bg-hover"}`}
                >
                  <span className="flex items-center gap-2 font-medium">
                    <span className="num text-xs text-ink-3">{i + 1}</span>
                    <Icon name={KIND[s.kind]} size={15} className="text-accent" />
                    {T(s.title)}
                  </span>
                  {a.active === s.id && <span className="mt-1 block leading-6 text-ink-2">{T(s.explain)}</span>}
                </button>
              </li>
            ))}
          </ol>
        )}
        {a.review && (
          <div className="space-y-1.5">
            <p className="text-xs text-ink-3">
              {L("ملاحظات على رسوماتك. رسوماتك لم تتغير.", "Notes on your drawings. Nothing of yours was changed.")}
            </p>
            {a.notes.map((n) => {
              const d = drawings.find((x) => x.id === n.drawingId);
              const t = TOOLS.find((x) => x.id === d?.kind);
              return (
                <button
                  key={n.drawingId}
                  type="button"
                  onClick={() => onSelectDrawing(n.drawingId)}
                  className="flex w-full gap-2 rounded-lg border border-hair p-2.5 text-start text-sm hover:bg-hover"
                >
                  <Icon name={TONE[n.tone][0]} size={16} className={`mt-1 flex-none ${TONE[n.tone][1]}`} />
                  <span>
                    {t && <b className="block text-xs text-ink-3">{L(t.ar, t.en)}</b>}
                    {T(n.text)}
                  </span>
                </button>
              );
            })}
            {!a.notes.length && <p className="text-sm text-ink-3">{L("لا ملاحظات.", "No notes.")}</p>}
          </div>
        )}
        {a.plan && (
          <div className="flex flex-wrap gap-2">
            {a.plan.enough && a.shown > 0 && a.shown < a.plan.steps.length && (
              <button className="btn-line" onClick={() => a.setPlaying(!a.playing)}>
                <Icon name={a.playing ? "pause" : "play"} size={14} />
                {a.playing ? L("إيقاف الرسم", "Stop drawing") : L("متابعة", "Continue")}
              </button>
            )}
            <button className="btn-ghost" onClick={a.clear}>
              {L("مسح طبقة المساعد", "Clear the assistant's layer")}
            </button>
            {signedIn && (a.steps.length > 0 || a.notes.length > 0) && (
              <button
                className="btn-ghost"
                disabled={busy}
                onClick={() => void run(save, L("حُفظ التقرير في ملاحظاتك", "Report saved to your notes"))}
              >
                {L("حفظ كتقرير", "Save as a report")}
              </button>
            )}
          </div>
        )}
      </div>
      <AiChat zoneId={zoneId} />
    </div>
  );
}
