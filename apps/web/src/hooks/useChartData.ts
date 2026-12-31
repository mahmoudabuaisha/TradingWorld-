"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Candle } from "@tradingworld/analysis-engine";
import { buildFrame, chartFrame, frameStart, type FeedStatus, type ProviderId } from "@tradingworld/shared";
import { api } from "@/lib/api";
import { subscribeMarket, type ServerMessage } from "@/lib/ws";

/**
 * The bars of one chart: loaded once, then kept live. A custom timeframe is built here from the source's own bars
 * (45m from 15m), so it moves with the same feed. `at` (s) opens the chart on a past moment instead of the last bar.
 */
export function useChartData(
  symbol: string,
  frameId: string,
  source: ProviderId | undefined,
  opts: {
    at?: number;
    token?: string;
    flags?: { includeLowQuality?: boolean; includeInvalidated?: boolean };
    onMessage?: (m: ServerMessage) => void;
  } = {},
) {
  const frame = useMemo(() => chartFrame(frameId) ?? chartFrame("5m")!, [frameId]);
  const { at, token } = opts;
  const low = opts.flags?.includeLowQuality,
    dead = opts.flags?.includeInvalidated;
  const [raw, setRaw] = useState<Candle[]>([]);
  const [live, setLive] = useState<Candle>();
  const [feed, setFeed] = useState<FeedStatus>();
  const [error, setError] = useState<string>();
  const [loading, setLoading] = useState(true);
  // only the answer to the latest request is shown: a slow reply for the previous chart is dropped
  const request = useRef(0);
  const cb = useRef(opts.onMessage);
  cb.current = opts.onMessage;

  const load = useCallback(async () => {
    const mine = ++request.current;
    setError(undefined);
    setLoading(true);
    try {
      const limit = Math.min(5000, 600 * frame.factor);
      const to = at ? Math.min(Math.floor(Date.now() / 1000) + frame.step, at + frame.step * 200) : undefined;
      const r = await api.candles(symbol, frame.base, limit, source, to);
      if (mine !== request.current) return;
      setRaw(r.candles);
      setLive(undefined);
      setFeed(r.feed);
    } catch (e) {
      if (mine !== request.current) return;
      setRaw([]);
      setLive(undefined);
      setError((e as Error).message);
    } finally {
      if (mine === request.current) setLoading(false);
    }
  }, [symbol, frame, source, at]);
  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (at) return;
    return subscribeMarket(
      symbol,
      frame.base,
      (m) => {
        if (m.type === "candle") {
          const c = m.update.candle;
          // a finished bar is appended, or replaces the copy we hold: a broker's final values can arrive after the next bar opened
          if (m.update.closed)
            setRaw((prev) => {
              const last = prev[prev.length - 1];
              if (!last) return prev;
              if (last.time < c.time) return [...prev, c];
              const i = prev.findIndex((x) => x.time === c.time);
              return i < 0 ? prev : [...prev.slice(0, i), c, ...prev.slice(i + 1)];
            });
          // the forming bar never steps back in time
          setLive((prev) => (!prev || c.time >= prev.time ? c : prev));
        } else if (m.type === "status" && m.feed) setFeed(m.feed);
        cb.current?.(m);
      },
      { includeLowQuality: low, includeInvalidated: dead, token, source },
    );
  }, [symbol, frame, source, token, at, low, dead]);

  const candles = useMemo(() => buildFrame(raw, frame), [raw, frame]);
  const liveCandle = useMemo(() => {
    if (!live || frame.factor === 1) return live;
    const start = frameStart(live.time, frame);
    return buildFrame([...raw.filter((c) => c.time >= start && c.time < live.time), live], frame).at(-1);
  }, [live, raw, frame]);
  return { frame, candles, live: liveCandle, feed, error, loading, load };
}
