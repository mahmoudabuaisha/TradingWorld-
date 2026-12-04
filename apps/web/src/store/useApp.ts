"use client";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { Locale, ProviderId, Timeframe } from "@tradingworld/shared";

interface User {
  id: string;
  email: string;
  displayName: string;
  role: string;
}
export type Theme = "night" | "day" | "system";
/** gold = green/red engine colours (default); kharita = verdigris/amber, colourblind-safe */
export type Palette = "gold" | "kharita";

interface AppState {
  locale: Locale;
  theme: Theme;
  palette: Palette;
  token?: string;
  user?: User;
  /** "Remember me" at the last sign-in. Off = the session lives in this browser tab only (sessionStorage) */
  remember: boolean;
  symbol: string;
  timeframe: Timeframe;
  mode: "manual" | "ai";
  showLowQuality: boolean;
  showInvalidated: boolean;
  watchlist: string[];
  /** DATA-03: the price source each symbol's chart is pinned to (none: the platform's default for it) */
  sources: Record<string, ProviderId>;
  /** routine checklist completion per day: dateKey → task ids */
  routineDone: Record<string, string[]>;
  setLocale: (l: Locale) => void;
  setTheme: (t: Theme) => void;
  setPalette: (p: Palette) => void;
  /** Signs in (or out, with no arguments). `remember: false` keeps the session out of localStorage. */
  setAuth: (token?: string, user?: User, remember?: boolean) => void;
  setSymbol: (s: string) => void;
  setTimeframe: (t: Timeframe) => void;
  setMode: (m: "manual" | "ai") => void;
  toggleLowQuality: () => void;
  toggleInvalidated: () => void;
  setWatchlist: (w: string[]) => void;
  setSource: (symbol: string, source?: ProviderId) => void;
  toggleRoutine: (dateKey: string, taskId: string) => void;
}

export function applyPalette(palette: Palette) {
  if (typeof document === "undefined") return;
  const r = document.documentElement;
  if (palette === "kharita") r.setAttribute("data-palette", "kharita");
  else r.removeAttribute("data-palette");
}

export function applyTheme(theme: Theme) {
  if (typeof document === "undefined") return;
  const r = document.documentElement;
  if (theme === "night") r.setAttribute("data-theme", "dark");
  else if (theme === "day") r.setAttribute("data-theme", "light");
  else r.removeAttribute("data-theme");
}

/** A session that is not remembered lives here, for this tab only. */
const TAB_SESSION = "tw-auth";
function tabSession(value?: { token: string; user: User }) {
  try {
    if (value) sessionStorage.setItem(TAB_SESSION, JSON.stringify(value));
    else sessionStorage.removeItem(TAB_SESSION);
  } catch {
    /* storage blocked: the session then lasts until the page is closed */
  }
}

/** Persists the trader's last state: chart, timeframe, watchlist, locale, theme, routine. */
export const useApp = create<AppState>()(
  persist(
    (set) => ({
      locale: "ar",
      theme: "night",
      palette: "gold",
      remember: true,
      symbol: "XAUUSD",
      timeframe: "5m",
      mode: "ai",
      showLowQuality: false,
      showInvalidated: false,
      watchlist: ["XAUUSD", "EURUSD", "BTCUSD", "US100"],
      sources: {},
      routineDone: {},
      setLocale: (locale) => set({ locale }),
      setTheme: (theme) => {
        applyTheme(theme);
        set({ theme });
      },
      setPalette: (palette) => {
        applyPalette(palette);
        set({ palette });
      },
      setAuth: (token, user, remember = true) => {
        tabSession(token && user && !remember ? { token, user } : undefined);
        set(token ? { token, user, remember } : { token: undefined, user: undefined });
      },
      setSymbol: (symbol) => set({ symbol }),
      setTimeframe: (timeframe) => set({ timeframe }),
      setMode: (mode) => set({ mode }),
      toggleLowQuality: () => set((s) => ({ showLowQuality: !s.showLowQuality })),
      toggleInvalidated: () => set((s) => ({ showInvalidated: !s.showInvalidated })),
      setWatchlist: (watchlist) => set({ watchlist }),
      setSource: (symbol, source) =>
        set((s) => {
          const sources = { ...s.sources };
          if (source) sources[symbol] = source;
          else delete sources[symbol];
          return { sources };
        }),
      toggleRoutine: (dateKey, taskId) =>
        set((s) => {
          const cur = s.routineDone[dateKey] ?? [];
          const next = cur.includes(taskId) ? cur.filter((t) => t !== taskId) : [...cur, taskId];
          return { routineDone: { ...s.routineDone, [dateKey]: next } };
        }),
    }),
    {
      name: "tw-app",
      version: 3,
      // v3 (the gold skin): everyone starts on the new default engine colours; verdigris/amber stays one setting away
      migrate: (persisted, version) => (version < 3 ? { ...(persisted as object), palette: "gold" } : persisted) as AppState,
      // a session that is not remembered never reaches localStorage
      partialize: (s) => (s.remember ? s : { ...s, token: undefined, user: undefined }),
    },
  ),
);

// in the browser, once localStorage has been read: pick up a session that was kept for this tab only
if (typeof window !== "undefined" && !useApp.getState().token) {
  try {
    const saved = JSON.parse(sessionStorage.getItem(TAB_SESSION) ?? "null") as { token: string; user: User } | null;
    if (saved?.token) useApp.setState({ token: saved.token, user: saved.user, remember: false });
  } catch {
    /* nothing saved */
  }
}
