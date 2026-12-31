"use client";
import { useEffect } from "react";
import { saveRecord } from "@/hooks/useRecords";
import { useApp } from "@/store/useApp";
import { useTimer } from "@/store/useTimer";
import { toast, useL } from "../ui/kit";
import type { Words } from "../ui/form";
import type { Activity } from "@/store/useTimer";

export const ACTIVITY: Record<Activity, Words> = {
  analysis: ["تحليل", "Analysis"],
  learning: ["دراسة", "Study"],
  backtest: ["اختبار", "Backtesting"],
  review: ["مراجعة", "Review"],
  break: ["راحة", "Break"],
  other: ["أخرى", "Other"],
};
function chime() {
  try {
    const c = new AudioContext();
    [0, 0.28, 0.56].forEach((t, i) => {
      const o = c.createOscillator();
      const g = c.createGain();
      o.frequency.value = [660, 880, 990][i]!;
      g.gain.setValueAtTime(0.0001, c.currentTime + t);
      g.gain.exponentialRampToValueAtTime(0.25, c.currentTime + t + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + t + 0.26);
      o.connect(g).connect(c.destination);
      o.start(c.currentTime + t);
      o.stop(c.currentTime + t + 0.3);
    });
    setTimeout(() => void c.close(), 1500);
  } catch {
    /* no sound allowed: the message still shows */
  }
}
/** Ends a countdown on whatever page the user is, records the time once, and starts the next phase. */
export function TimerHost() {
  const { L } = useL();
  const endsAt = useTimer((s) => s.endsAt);
  useEffect(() => {
    if (!endsAt) return;
    const end = () => {
      const s = useTimer.getState();
      if (s.endsAt !== endsAt) return;
      const p = s.phases[s.at]!;
      const next = s.phases[s.at + 1];
      const now = Date.now();
      useTimer.setState(
        next
          ? { at: s.at + 1, endsAt: now + next.seconds * 1000, startedAt: now }
          : { at: 0, endsAt: undefined, left: undefined, startedAt: undefined },
      );
      chime();
      toast(
        next
          ? `${L("انتهت مرحلة", "Finished")} ${L(...ACTIVITY[p.activity])}. ${L("التالي", "Next")}: ${L(...ACTIVITY[next.activity])}`
          : L("انتهى المؤقت", "Time is up"),
        "gold",
      );
      if (useApp.getState().token)
        void saveRecord("timer", {
          kind: "timer",
          activity: p.activity,
          label: s.label,
          plannedSeconds: p.seconds,
          seconds: p.seconds,
          laps: [],
          startedAt: s.startedAt ?? now - p.seconds * 1000,
          links: [],
        }).catch(() => undefined);
    };
    const t = setTimeout(end, Math.max(0, endsAt - Date.now()));
    return () => clearTimeout(t);
  }, [endsAt, L]);
  return null;
}
