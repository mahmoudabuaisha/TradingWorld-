"use client";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { AnalysisResult, Candle, Zone } from "@tradingworld/analysis-engine";
import {
  DEFAULT_INSTRUMENTS,
  TIMEFRAMES,
  findInstrument,
  type Timeframe,
  type ProviderStatus,
  type FeedStatus,
  TIMEFRAME_SECONDS,
} from "@tradingworld/shared";
import { api, apiOrigin } from "@/lib/api";
import { subscribeMarket } from "@/lib/ws";
import { useApp } from "@/store/useApp";
import { t } from "@/i18n/dictionary";
import { TradingChart, type ChartTrade } from "./TradingChart";
import { SidePanel } from "./SidePanel";
import { ZoneDetails } from "./ZoneDetails";
import { AiChat } from "./AiChat";
import { TitleBlock } from "./TitleBlock";
import { SourceBar } from "./SourceBar";
import { DrawingToolbar, type Tool } from "./DrawingToolbar";
import { useDrawings } from "@/hooks/useDrawings";
import { SessionDial } from "../marks/SessionDial";
import { INBOX_EVENT } from "../NotificationInbox";
import { Icon } from "../Icon";

function pipPrice(p: number | undefined, precision: number) {
  if (p === undefined) return null;
  const s = p.toFixed(precision);
  if (precision < 2) return <>{Number(s).toLocaleString("en-US")}</>;
  const [i, f] = s.split(".");
  return (
    <>
      {Number(i).toLocaleString("en-US")}.{f!.slice(0, -2)}
      <span className="pip">{f!.slice(-2)}</span>
    </>
  );
}

/** SHEET 02 — the analysis workspace: ribbon, field, legend, assistant, title block. */
export function ChartWorkspace() {
  const { locale, symbol, timeframe, setSymbol, setTimeframe, mode, setMode, showLowQuality, showInvalidated, token } = useApp();
  // DATA-03: the price source this symbol's chart is pinned to (none: the platform's default for it)
  const pinned = useApp((s) => s.sources[symbol]);
  const setSource = useApp((s) => s.setSource);
  const [candles, setCandles] = useState<Candle[]>([]);
  const [live, setLive] = useState<Candle>();
  const [analysis, setAnalysis] = useState<AnalysisResult>();
  const [provider, setProvider] = useState<ProviderStatus>();
  const [feed, setFeed] = useState<FeedStatus>();
  const [selected, setSelected] = useState<Zone>();
  const [trades, setTrades] = useState<ChartTrade[]>([]);
  const [anchor, setAnchor] = useState<{ x: number; y: number }>();
  const [toast, setToast] = useState<string>();
  // UI-01: the human's drawings for this symbol (all timeframes), the active tool and the selected drawing
  const [tool, setTool] = useState<Tool>("select");
  const [selDrawing, setSelDrawing] = useState<string>();
  const sketch = useDrawings(symbol, token ?? undefined);
  const [error, setError] = useState<string>();
  const hostRef = useRef<HTMLDivElement>(null);
  const calloutRef = useRef<HTMLDivElement>(null);
  const instrument = useMemo(() => findInstrument(symbol) ?? DEFAULT_INSTRUMENTS[0]!, [symbol]);
  const price = live?.close ?? candles[candles.length - 1]?.close;

  // only the answer to the latest request is shown: a slow reply for the previous symbol, timeframe or source is dropped
  const request = useRef(0);
  const load = useCallback(async () => {
    const mine = ++request.current;
    setError(undefined);
    try {
      const [c, a] = await Promise.all([
        api.candles(symbol, timeframe, 600, pinned),
        api.analysis(symbol, timeframe, showLowQuality, showInvalidated, pinned),
      ]);
      if (mine !== request.current) return;
      setCandles(c.candles);
      setLive(undefined);
      setProvider(c.status);
      setFeed(c.feed);
      setAnalysis(a);
      setSelected(undefined);
    } catch (e) {
      if (mine !== request.current) return;
      // the pinned source was switched off on the server: back to the default, and say so
      if (pinned && (e as Error).message === "SOURCE_UNAVAILABLE") {
        setSource(symbol, undefined);
        setToast(
          locale === "ar"
            ? "المصدر المختار غير متاح الآن: عُدنا للمصدر الافتراضي"
            : "That source is not available now: back to the default",
        );
        setTimeout(() => setToast(undefined), 8000);
        return;
      }
      setError((e as Error).message);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [symbol, timeframe, showLowQuality, showInvalidated, pinned]);
  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const off = subscribeMarket(
      symbol,
      timeframe,
      (m) => {
        if (m.type === "candle") {
          const c = m.update.candle;
          // a finished bar is appended, or replaces the copy we hold: a broker's final values can arrive after the next bar opened
          if (m.update.closed)
            setCandles((prev) => {
              const last = prev[prev.length - 1];
              if (!last) return prev;
              if (last.time < c.time) return [...prev, c];
              const at = prev.findIndex((x) => x.time === c.time);
              return at < 0 ? prev : [...prev.slice(0, at), c, ...prev.slice(at + 1)];
            });
          // the forming bar never steps back in time
          setLive((prev) => (!prev || c.time >= prev.time ? c : prev));
        } else if (m.type === "analysis") {
          if (mode === "ai") setAnalysis(m.result);
        } else if (m.type === "status") {
          setProvider(m.provider);
          if (m.feed) setFeed(m.feed);
        } else if (m.type === "alert") {
          setToast(m.event.message[locale]);
          setTimeout(() => setToast(undefined), 8000);
        } else if (m.type === "notification") window.dispatchEvent(new Event(INBOX_EVENT));
      },
      { includeLowQuality: showLowQuality, includeInvalidated: showInvalidated, token: token ?? undefined, source: pinned },
    );
    return off;
  }, [symbol, timeframe, mode, locale, showLowQuality, showInvalidated, token, pinned]);

  // deep links from notifications: /chart?symbol=XAUUSD
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get("symbol");
    if (q && findInstrument(q) && q.toUpperCase() !== symbol) setSymbol(q.toUpperCase());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // open trades on this instrument → dimension lines on the chart
  useEffect(() => {
    if (!token) {
      setTrades([]);
      return;
    }
    api
      .journal(token)
      .then((j) =>
        setTrades(
          j.trades
            .filter((x) => x.exitPrice === undefined && x.symbol === symbol)
            .map((x) => ({ id: x.id, entry: x.entry, stopLoss: x.stopLoss, takeProfit: x.takeProfit, direction: x.direction })),
        ),
      )
      .catch(() => setTrades([]));
  }, [token, symbol]);

  useEffect(() => {
    setSelDrawing(undefined);
    setTool("select");
  }, [symbol]);

  // keyboard: V T H R F pick a tool, Esc cancels, Delete removes the selected drawing (never while typing)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (e.metaKey || e.ctrlKey || e.altKey || (el && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName))))
        return;
      const map: Record<string, Tool> = { v: "select", t: "trendline", h: "hline", r: "rect", f: "fib" };
      const k = e.key.toLowerCase();
      if (map[k]) {
        setTool(map[k]!);
        e.preventDefault();
      } else if (e.key === "Escape") {
        setTool("select");
        setSelDrawing(undefined);
      } else if ((e.key === "Delete" || e.key === "Backspace") && selDrawing) {
        void sketch.remove(selDrawing);
        setSelDrawing(undefined);
        e.preventDefault();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selDrawing, sketch]);

  // keep the selected zone in sync with fresh analysis results
  useEffect(() => {
    if (!selected || !analysis) return;
    const fresh = analysis.zones.find((z) => z.id === selected.id);
    if (fresh && fresh !== selected) setSelected(fresh);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [analysis]);

  // measure the callout so the overlay can draw the leader line
  useLayoutEffect(() => {
    const host = hostRef.current,
      box = calloutRef.current;
    if (!host || !box || !selected) {
      setAnchor(undefined);
      return;
    }
    const measure = () => {
      const h = host.getBoundingClientRect(),
        b = box.getBoundingClientRect();
      setAnchor({ x: b.left + b.width / 2 - h.left, y: b.top - h.top });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(host);
    ro.observe(box);
    return () => ro.disconnect();
  }, [selected]);

  return (
    <div className="-mx-4 -my-4 flex h-[calc(100vh-var(--bar-h))] flex-col md:-mx-6 md:-my-5">
      {/* ribbon */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-hair px-4 py-2 md:px-6">
        <select
          id="symbol"
          className="input w-auto py-1 font-mono text-base font-semibold"
          value={symbol}
          onChange={(e) => setSymbol(e.target.value)}
          style={{ direction: "ltr" }}
        >
          {DEFAULT_INSTRUMENTS.map((i) => (
            <option key={i.symbol} value={i.symbol}>
              {i.symbol}
            </option>
          ))}
        </select>
        <span className="mono text-xl">{pipPrice(price, instrument.pricePrecision)}</span>
        <div className="flex flex-wrap gap-0.5" style={{ direction: "ltr" }}>
          {TIMEFRAMES.map((tf) => (
            <button
              key={tf}
              onClick={() => setTimeframe(tf as Timeframe)}
              aria-pressed={tf === timeframe}
              className={`mono min-h-[32px] rounded px-2 py-1 text-xs ${tf === timeframe ? "sel" : "text-ink-3 hover:bg-raised hover:text-ink"}`}
            >
              {tf}
            </button>
          ))}
        </div>
        <div className="flex overflow-hidden rounded-full border border-hair text-xs">
          <button
            onClick={() => setMode("manual")}
            aria-pressed={mode === "manual"}
            className={`px-3 py-1 ${mode === "manual" ? "sel" : "text-ink-3"}`}
          >
            {t(locale, "chart", "manual")}
          </button>
          <button
            onClick={() => setMode("ai")}
            aria-pressed={mode === "ai"}
            className={`px-3 py-1 ${mode === "ai" ? "sel" : "text-ink-3"}`}
          >
            {t(locale, "chart", "ai")}
          </button>
        </div>
        <span className="flex-1" />
        <span className="hidden text-xs text-ink-3 lg:inline">{locale === "ar" ? instrument.nameAr : instrument.name}</span>
        <span title={t(locale, "chart", "session")} className="hidden sm:inline-flex">
          <SessionDial size={24} labels={false} />
        </span>
        <button className="btn-ghost px-2" onClick={() => void load()} aria-label="refresh">
          <Icon name="refresh" size={15} />
        </button>
      </div>
      <SourceBar
        symbol={symbol}
        timeframe={timeframe}
        precision={instrument.pricePrecision}
        locale={locale}
        pinned={pinned}
        onPick={(source) => setSource(symbol, source)}
      />
      {error && (
        <div className="border-b border-stamp/40 bg-sheet px-4 py-2 text-xs text-stamp md:px-6">
          {error} · {locale === "ar" ? "تأكد من تشغيل الـ API على" : "make sure the API is running at"} {apiOrigin()}
        </div>
      )}
      {toast && (
        <div role="status" className="border-b border-hair bg-raised px-4 py-2 text-xs md:px-6">
          <Icon name="bell" size={13} className="me-1 inline" />
          {toast}
        </div>
      )}

      {/* field + legend */}
      <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[1fr_300px]">
        <div ref={hostRef} className="relative min-h-[360px]">
          <TradingChart
            candles={candles}
            liveCandle={live}
            analysis={mode === "ai" ? analysis : undefined}
            precision={instrument.pricePrecision}
            selectedZoneId={selected?.id}
            onSelectZone={setSelected}
            calloutAnchor={anchor}
            trades={trades}
            drawings={sketch.drawings}
            tool={tool}
            stepSeconds={TIMEFRAME_SECONDS[timeframe]}
            selectedDrawingId={selDrawing}
            onSelectDrawing={setSelDrawing}
            onCreateDrawing={(kind, points) => {
              void sketch.add(kind, points).then((d) => d && setSelDrawing(d.id));
            }}
            onUpdateDrawing={(id, points) => void sketch.update(id, points)}
            onToolDone={() => setTool("select")}
          />
          {/* the wrapper spans the palette's height and the hint's width: it must not swallow chart clicks */}
          <div
            className="pointer-events-none absolute left-2 top-2 z-[6] flex items-start gap-2 [&>*]:pointer-events-auto"
            style={{ direction: "ltr" }}
          >
            <DrawingToolbar
              tool={tool}
              setTool={setTool}
              selected={!!selDrawing}
              count={sketch.drawings.length}
              locale={locale}
              onDelete={() => {
                if (selDrawing) {
                  void sketch.remove(selDrawing);
                  setSelDrawing(undefined);
                }
              }}
              onClear={() => {
                if (window.confirm(locale === "ar" ? `مسح كل الرسوم على ${symbol}؟` : `Clear all drawings on ${symbol}?`)) {
                  void sketch.clear();
                  setSelDrawing(undefined);
                }
              }}
            />
            {(tool !== "select" || sketch.error) && (
              <span
                role="status"
                className="sheet px-2 py-1 text-2xs text-ink-2 shadow-sheet"
                style={{ direction: locale === "ar" ? "rtl" : "ltr" }}
              >
                {sketch.error ? (
                  <span className="text-stamp">
                    {sketch.error === "TOO_MANY_DRAWINGS"
                      ? locale === "ar"
                        ? "بلغت الحد الأقصى للرسوم على هذا الأصل"
                        : "Drawing limit reached for this instrument"
                      : sketch.error}
                  </span>
                ) : tool === "hline" ? (
                  locale === "ar" ? (
                    "انقر على السعر · Esc للإلغاء"
                  ) : (
                    "Click a price · Esc to cancel"
                  )
                ) : locale === "ar" ? (
                  "انقر النقطة الأولى ثم الثانية · Esc للإلغاء"
                ) : (
                  "Click the first point, then the second · Esc to cancel"
                )}
              </span>
            )}
          </div>
          {selected && mode === "ai" && (
            <div ref={calloutRef} className="absolute bottom-3 end-3 z-10 w-[min(440px,calc(100%-1.5rem))]">
              <ZoneDetails
                zone={selected}
                precision={instrument.pricePrecision}
                onClose={() => setSelected(undefined)}
                track={
                  analysis
                    ? {
                        symbol: analysis.symbol,
                        timeframe: analysis.timeframe,
                        engineVersion: analysis.engineVersion,
                        scoringVersion: analysis.scoringVersion,
                      }
                    : undefined
                }
              />
            </div>
          )}
        </div>
        <div className="grid min-h-0 grid-rows-[minmax(0,1fr)_230px]">
          <SidePanel
            analysis={mode === "ai" ? analysis : undefined}
            precision={instrument.pricePrecision}
            selected={selected?.id}
            onSelect={setSelected}
            provider={provider && { ...provider, state: feed?.state ?? provider.state }}
          />
          <AiChat zoneId={selected?.id} />
        </div>
      </div>
      <TitleBlock analysis={mode === "ai" ? analysis : undefined} provider={provider} feed={feed} symbol={symbol} timeframe={timeframe} />
    </div>
  );
}
