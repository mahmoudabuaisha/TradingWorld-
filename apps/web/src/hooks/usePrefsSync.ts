"use client";
import { useEffect } from "react";
import { useApp } from "@/store/useApp";
import { call, get } from "@/lib/client";

const KEYS = [
  "locale",
  "theme",
  "palette",
  "fontScale",
  "reduceMotion",
  "tz",
  "clock24",
  "symbol",
  "timeframe",
  "favoriteTimeframes",
] as const;
const pick = () => {
  const s = useApp.getState();
  return Object.fromEntries(KEYS.map((k) => [k, s[k]]));
};
/** Preferences follow the account: read once per session, and every later change on this device is saved to it. */
export function usePrefsSync() {
  const token = useApp((s) => s.token);
  useEffect(() => {
    if (!token) return;
    let last = "";
    let timer: ReturnType<typeof setTimeout> | undefined;
    let off = () => {};
    let on = true;
    get<{ settings: Record<string, unknown> }>("/settings").then(
      ({ settings }) => {
        if (!on) return;
        const known = Object.fromEntries(KEYS.filter((k) => settings[k] !== undefined).map((k) => [k, settings[k]]));
        // accounts opened before the day/night names were stored as "dark" or "light"
        if (known.theme === "dark") known.theme = "night";
        if (known.theme === "light") known.theme = "day";
        const s = useApp.getState();
        useApp.setState(known as Partial<typeof s>);
        s.setPrefs({});
        last = JSON.stringify(pick());
        off = useApp.subscribe(() => {
          const now = pick();
          if (JSON.stringify(now) === last) return;
          clearTimeout(timer);
          timer = setTimeout(() => {
            last = JSON.stringify(now);
            void call("PATCH", "/settings", now).catch(() => undefined);
          }, 800);
        });
      },
      () => undefined,
    );
    return () => {
      on = false;
      clearTimeout(timer);
      off();
    };
  }, [token]);
}
