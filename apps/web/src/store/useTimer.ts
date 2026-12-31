"use client";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { RecordData } from "@tradingworld/shared";

export type Activity = RecordData<"timer">["activity"];
export interface Phase {
  activity: Activity;
  seconds: number;
}
interface State {
  /** the countdown: phases run one after the other (focus, break, focus…) */
  phases: Phase[];
  at: number;
  label: string;
  /** ms when the running phase ends; the clock is read, never counted, so a sleeping tab stays right */
  endsAt?: number;
  /** ms left while paused */
  left?: number;
  startedAt?: number;
  watch: { startedAt?: number; runningFrom?: number; before: number; laps: number[]; activity: Activity; label: string };
}
const START: State = {
  phases: [{ activity: "analysis", seconds: 25 * 60 }],
  at: 0,
  label: "",
  watch: { before: 0, laps: [], activity: "analysis", label: "" },
};
export const useTimer = create<State>()(persist(() => START, { name: "tw-timer" }));
export const watchMs = (w: State["watch"], now: number) => w.before + (w.runningFrom ? now - w.runningFrom : 0);
export const timer = {
  set: (phases: Phase[], label = "") =>
    useTimer.setState({ phases, label, at: 0, endsAt: undefined, left: undefined, startedAt: undefined }),
  start: () => {
    const s = useTimer.getState();
    const now = Date.now();
    useTimer.setState({ endsAt: now + (s.left ?? s.phases[s.at]!.seconds * 1000), left: undefined, startedAt: s.startedAt ?? now });
  },
  pause: () => {
    const s = useTimer.getState();
    if (s.endsAt) useTimer.setState({ left: Math.max(0, s.endsAt - Date.now()), endsAt: undefined });
  },
  reset: () => useTimer.setState({ at: 0, endsAt: undefined, left: undefined, startedAt: undefined }),
};
export const watch = {
  toggle: () =>
    useTimer.setState(({ watch: w }) => {
      const now = Date.now();
      return {
        watch: w.runningFrom
          ? { ...w, before: watchMs(w, now), runningFrom: undefined }
          : { ...w, runningFrom: now, startedAt: w.startedAt ?? now },
      };
    }),
  lap: () => useTimer.setState(({ watch: w }) => ({ watch: { ...w, laps: [...w.laps, watchMs(w, Date.now()) / 1000].slice(-500) } })),
  reset: () => useTimer.setState(({ watch: w }) => ({ watch: { before: 0, laps: [], activity: w.activity, label: w.label } })),
  set: (p: Partial<State["watch"]>) => useTimer.setState(({ watch: w }) => ({ watch: { ...w, ...p } })),
};
export const hms = (s: number, tenths = false) => {
  const t = Math.max(0, s);
  const p = (n: number) => String(Math.floor(n)).padStart(2, "0");
  return `${p(t / 3600)}:${p((t % 3600) / 60)}:${p(t % 60)}${tenths ? `.${Math.floor((t * 10) % 10)}` : ""}`;
};
