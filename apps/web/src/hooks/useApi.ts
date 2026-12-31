"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { get } from "@/lib/client";
import { useApp } from "@/store/useApp";

/** True after the first browser paint: what depends on the stored session or the clock waits for it. */
export function useMounted() {
  const [m, set] = useState(false);
  useEffect(() => set(true), []);
  return m;
}

/** Reads one address and keeps it. `null` = not now. The answer of an older address never replaces a newer one. */
export function useApi<T>(path: string | null, everyMs?: number) {
  const token = useApp((s) => s.token);
  const [state, setState] = useState<{ path?: string; data?: T; error?: unknown; loading: boolean }>({ loading: true });
  const run = useRef(0);
  const load = useCallback(async () => {
    if (!path) return;
    const id = ++run.current;
    try {
      const data = await get<T>(path);
      if (id === run.current) setState({ path, data, loading: false });
    } catch (error) {
      if (id === run.current) setState((s) => ({ path, data: s.path === path ? s.data : undefined, error, loading: false }));
    }
    // a new session reads again
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, token]);
  useEffect(() => {
    setState((s) => ({ ...s, error: undefined, loading: !!path }));
    void load();
    if (!everyMs || !path) return;
    const t = setInterval(() => document.visibilityState === "visible" && void load(), everyMs);
    return () => clearInterval(t);
  }, [load, everyMs, path]);
  const setData = useCallback((f: (d: T | undefined) => T | undefined) => setState((s) => ({ ...s, data: f(s.data) })), []);
  return { data: state.data, error: state.error, loading: state.loading, reload: load, setData };
}
