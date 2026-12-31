"use client";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { Locale, ProviderId, Timeframe } from "@tradingworld/shared";

export interface User {
  id: string;
  email: string;
  displayName: string;
  role: string;
  username?: string;
  member?: string;
  plan?: string;
  status?: string;
  createdAt?: number;
  twoFactor?: boolean;
}
export type ChartLayer = "zones" | "structure" | "levels" | "drawings" | "trades";
export type Theme = "night" | "day" | "system";
/** gold = green/red engine colours (default); kharita = verdigris/amber, colourblind-safe */
export type Palette = "gold" | "kharita";

interface AppState {
  locale: Locale;
  theme: Theme;
  palette: Palette;
  /** the side menu: labels, or icons only */
  rail: "full" | "mini";
  fontScale: number;
  reduceMotion: boolean;
  /** the user's time zone; empty = the device's */
  tz: string;
  clock24: boolean;
  /** pinned timeframes on the chart's bar */
  favoriteTimeframes: Timeframe[];
  /** timeframes the user built (45m, 6h…), shown next to the pinned ones */
  customTimeframes: string[];
  /** the charts beside the main one, and what they follow */
  panes: { symbol: string; frame: string }[];
  paneSync: { symbol: boolean; frame: boolean; time: boolean };
  /** what the chart draws */
  layers: Record<ChartLayer, boolean>;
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
  /** look and preferences that need no logic of their own */
  setPrefs: (
    p: Partial<
      Pick<
        AppState,
        | "rail"
        | "fontScale"
        | "reduceMotion"
        | "tz"
        | "clock24"
        | "favoriteTimeframes"
        | "customTimeframes"
        | "panes"
        | "paneSync"
        | "layers"
      >
    >,
  ) => void;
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

export function applyPrefs(s: Pick<AppState, "rail" | "fontScale" | "reduceMotion">) {
  if (typeof document === "undefined") return;
  const r = document.documentElement;
  if (s.rail === "mini") r.setAttribute("data-rail", "mini");
  else r.removeAttribute("data-rail");
  r.style.setProperty("--text", String(s.fontScale));
  if (s.reduceMotion) r.setAttribute("data-motion", "off");
  else r.removeAttribute("data-motion");
}
/** the time zone every clock and date on the platform uses */
export const zoneOf = (s: Pick<AppState, "tz">) =>
  s.tz || (typeof Intl === "undefined" ? "UTC" : Intl.DateTimeFormat().resolvedOptions().timeZone);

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
      rail: "full",
      fontScale: 1,
      reduceMotion: false,
      tz: "",
      clock24: true,
      favoriteTimeframes: ["1m", "5m", "15m", "1h", "4h", "1d"],
      customTimeframes: [],
      panes: [],
      paneSync: { symbol: true, frame: false, time: true },
      layers: { zones: true, structure: true, levels: true, drawings: true, trades: true },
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
      setPrefs: (p) => {
        set(p);
        applyPrefs(useApp.getState());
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
