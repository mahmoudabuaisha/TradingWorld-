"use client";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { AnalysisResult, Zone } from "@tradingworld/analysis-engine";
import {
  chartFrame,
  DEFAULT_INSTRUMENTS,
  findInstrument,
  isTimeframe,
  type Drawing,
  type DrawingKind,
  type DrawingPoint,
  type Timeframe,
} from "@tradingworld/shared";
import { api } from "@/lib/api";
import { errorText } from "@/lib/client";
import type { ServerMessage } from "@/lib/ws";
import { useApp, type ChartLayer } from "@/store/useApp";
import { useApi } from "@/hooks/useApi";
import { useChartData } from "@/hooks/useChartData";
import { useDrawings } from "@/hooks/useDrawings";
import { useParam } from "@/hooks/useParam";
import type { Rec } from "@/hooks/useRecords";
import { INBOX_EVENT } from "../NotificationInbox";
import { Icon, type IconName } from "../Icon";
import type { Trade } from "../journal/trades";
import { SymbolSelect } from "../ui/form";
import { confirm, Dialog, Field, Note, signClass, signed, Tabs, toast, useDates, useL } from "../ui/kit";
import { AssistPanel, useAssistant } from "./AssistPanel";
import { ChartPane } from "./ChartPane";
import { AlertDialog, DemoDialog, SaveAnalysisDialog, SnapshotDialog, type ChartNow } from "./dialogs";
import { DrawingToolbar, TOOLS, type Tool } from "./DrawingToolbar";
import { ChartLink } from "./link";
import { SavedPanel } from "./SavedPanel";
import { SidePanel } from "./SidePanel";
import { SourceBar } from "./SourceBar";
import { useDismiss } from "@/hooks/useDismiss";
import { StatusLine } from "./StatusLine";
import { TimeframeBar } from "./TimeframeBar";
import { TradingChart, type ChartHandle } from "./TradingChart";
import { ZoneDetails } from "./ZoneDetails";

type Panel = "zones" | "ai" | "saved";
const LAYERS: [ChartLayer, string, string][] = [
  ["zones", "المناطق", "Zones"],
  ["structure", "الهيكل", "Structure"],
  ["levels", "المستويات", "Levels"],
  ["drawings", "رسوماتي", "My drawings"],
  ["trades", "صفقاتي المفتوحة", "My open trades"],
];
const HINT: Partial<Record<Tool, [string, string]>> = {
  hline: ["انقر على السعر", "Click a price"],
  vline: ["انقر على الوقت", "Click a moment"],
  text: ["انقر مكان النص", "Click where the text goes"],
};

/** 02 and 04 — the analysis centre: the chart, its drawings and layers, the assistant, charts side by side, saved work. */
export function ChartWorkspace() {
  const { L, ar } = useL();
  const d = useDates();
  const app = useApp();
  const {
    symbol,
    timeframe,
    setSymbol,
    setTimeframe,
    mode,
    setMode,
    showLowQuality,
    showInvalidated,
    token,
    layers,
    setPrefs,
    panes,
    paneSync,
  } = app;
  // DATA-03: the price source this symbol's chart is pinned to (none: the platform's default for it)
  const pinned = app.sources[symbol];
  const { setSource } = app;
  const [custom, setCustom] = useState<string>();
  const [at, setAt] = useState<number>();
  const [panel, setPanel] = useParam("panel");
  const [savedId, setSavedId] = useParam("analysis");
  const [side, setSide] = useState(true);
  const [analysis, setAnalysis] = useState<AnalysisResult>();
  const [unread, setUnread] = useState(false);
  const [selected, setSelected] = useState<Zone>();
  const [anchor, setAnchor] = useState<{ x: number; y: number }>();
  const [tool, setTool] = useState<Tool>("select");
  const [selDrawing, setSelDrawing] = useState<string>();
  const [dialog, setDialog] = useState<"save" | "snapshot" | "alert" | "demo">();
  const [textFor, setTextFor] = useState<{ place: (t: string) => void; text: string }>();
  const [menu, setMenu] = useState<"layers" | "layout">();
  const tools = useRef<HTMLDivElement>(null);
  const [full, setFull] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const calloutRef = useRef<HTMLDivElement>(null);
  const handle = useRef<ChartHandle>(null);
  const [link] = useState(() => new ChartLink());

  const frameId = custom ?? timeframe;
  const engine = isTimeframe(frameId);
  const instrument = useMemo(() => findInstrument(symbol) ?? DEFAULT_INSTRUMENTS[0]!, [symbol]);
  const p = instrument.pricePrecision;
  const sketch = useDrawings(symbol, token);
  const ai = useAssistant(symbol, frameId, app.sources[symbol]);
  const tab: Panel = panel === "ai" || panel === "saved" ? panel : "zones";

  const setFrame = useCallback(
    (id: string) => {
      if (isTimeframe(id)) {
        setCustom(undefined);
        setTimeframe(id);
      } else if (chartFrame(id)) setCustom(id);
    },
    [setTimeframe],
  );

  // ── what a link asks for: /chart?symbol=XAUUSD&tf=1h&at=1767000000&analysis=<id>&panel=ai
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const s = findInstrument(q.get("symbol") ?? "")?.symbol;
    if (s) setSymbol(s);
    const f = q.get("tf");
    if (f) setFrame(f);
    const t = Number(q.get("at"));
    if (t > 0) setAt(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── a saved analysis restores its instrument and timeframe, and lies over the chart as it was
  const saved = useApi<{ record: Rec<"analysis"> }>(savedId && token ? `/records/analysis/${encodeURIComponent(savedId)}` : null);
  const rec = savedId ? saved.data?.record : undefined;
  useEffect(() => {
    if (!rec) return;
    setSymbol(rec.data.symbol);
    setFrame(rec.data.timeframe);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rec?.id]);
  const overlay = useMemo(
    () =>
      rec && rec.data.symbol === symbol ? (rec.data.drawings as { kind: DrawingKind; points: DrawingPoint[]; text?: string }[]) : undefined,
    [rec, symbol],
  );

  // ── bars and the engine's reading
  const onMessage = useCallback(
    (m: ServerMessage) => {
      if (m.type === "analysis") setAnalysis(m.result);
      else if (m.type === "alert") toast(m.event.message[ar ? "ar" : "en"], "gold");
      else if (m.type === "notification") window.dispatchEvent(new Event(INBOX_EVENT));
    },
    [ar],
  );
  const flags = useMemo(
    () => ({ includeLowQuality: showLowQuality, includeInvalidated: showInvalidated }),
    [showLowQuality, showInvalidated],
  );
  const data = useChartData(symbol, frameId, pinned, { at, token, flags, onMessage });
  const price = data.live?.close ?? data.candles.at(-1)?.close;
  useEffect(() => {
    // the pinned source was switched off on the server: back to the default, and say so
    if (!pinned || data.error !== "SOURCE_UNAVAILABLE") return;
    setSource(symbol, undefined);
    toast(L("المصدر المختار غير متاح الآن: عُدنا للمصدر الافتراضي", "That source isn't available now: back to the default"), "warn");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.error, pinned, symbol]);
  useEffect(() => {
    setAnalysis(undefined);
    setUnread(false);
    setSelected(undefined);
    if (!engine || at) return;
    let on = true;
    api.analysis(symbol, frameId as Timeframe, showLowQuality, showInvalidated, pinned).then(
      (r) => on && setAnalysis(r),
      () => on && setUnread(true), // the bars' own request reports a source that is down
    );
    return () => {
      on = false;
    };
  }, [symbol, frameId, engine, at, showLowQuality, showInvalidated, pinned]);
  const read = mode === "ai" ? analysis : undefined;

  // 24 hours in 15 minute bars, as the market table and the map measure it
  const day = useApi<{ candles: { close: number }[] }>(
    `/candles?symbol=${symbol}&timeframe=15m&limit=97${pinned ? `&source=${pinned}` : ""}`,
    300_000,
  );
  const prev = day.data?.candles[0]?.close;
  const move = price !== undefined && prev ? price - prev : undefined;

  // ── open trades on this instrument
  const journal = useApi<{ trades: Trade[] }>(token ? "/journal?status=open" : null, 60_000);
  const trades = useMemo(
    () =>
      (journal.data?.trades ?? [])
        .filter((x) => x.status === "open" && x.symbol === symbol)
        .map((x) => ({ id: x.id, entry: x.entry, stopLoss: x.stopLoss, takeProfit: x.takeProfit, direction: x.direction })),
    [journal.data, symbol],
  );

  useEffect(() => {
    setSelDrawing(undefined);
    setTool("select");
  }, [symbol]);
  useEffect(() => {
    if (sketch.error)
      toast(
        sketch.error === "TOO_MANY_DRAWINGS"
          ? L("بلغت الحد الأقصى للرسومات على هذا الأصل", "You've reached the drawing limit for this instrument")
          : errorText(new Error(sketch.error), ar),
        "down",
      );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sketch.error]);

  // keyboard: a letter picks a tool, Esc cancels, Delete removes the selected drawing (never while typing)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (e.metaKey || e.ctrlKey || e.altKey || el?.isContentEditable || el?.closest("input,textarea,select,[role=dialog]")) return;
      const hit = TOOLS.find((t) => t.key === e.key.toUpperCase());
      if (hit) {
        setTool(hit.id);
        e.preventDefault();
      } else if (e.key === "Escape") {
        setTool("select");
        setSelDrawing(undefined);
        setMenu(undefined);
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
    setSelected((s) => (s && analysis?.zones.find((z) => z.id === s.id)) || s);
  }, [analysis]);

  useDismiss(tools, !!menu, () => setMenu(undefined));

  // measure the callout so the overlay can draw the leader line
  useLayoutEffect(() => {
    const host = hostRef.current,
      box = calloutRef.current;
    if (!host || !box || !selected) return setAnchor(undefined);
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
  useEffect(() => {
    const on = () => setFull(document.fullscreenElement === root.current);
    document.addEventListener("fullscreenchange", on);
    return () => document.removeEventListener("fullscreenchange", on);
  }, []);

  const place = (kind: DrawingKind, points: DrawingPoint[]) => {
    const put = (text?: string) => void sketch.add(kind, points, text).then((x?: Drawing) => x && setSelDrawing(x.id));
    if (kind === "text") setTextFor({ place: put, text: "" });
    else put();
  };
  const now: ChartNow = {
    symbol,
    frame: frameId,
    source: data.feed?.provider ?? "",
    price,
    barTime: data.live?.time ?? data.candles.at(-1)?.time,
    drawings: sketch.drawings,
    analysis: read,
    chart: handle,
  };
  const chosen = sketch.drawings.find((x) => x.id === selDrawing);
  const levelAt = chosen?.kind === "hline" ? chosen.points[0]!.price : price;
  const setPanes = (n: number) => {
    const extra = Array.from({ length: n - 1 }, (_, i) => panes[i] ?? { symbol, frame: ["1h", "4h", "1d"][i]! });
    setPrefs({ panes: extra });
    setMenu(undefined);
  };
  const act = (icon: IconName, label: string, on: () => void, sel?: boolean, needs = false) => (
    <button
      type="button"
      className={`btn-icon ${sel ? "sel" : ""}`}
      aria-pressed={sel}
      aria-label={label}
      title={needs && !token ? `${label} (${L("يتطلب الدخول", "sign in")})` : label}
      disabled={needs && !token}
      onClick={on}
    >
      <Icon name={icon} size={18} />
    </button>
  );
  const grid = panes.length === 0 ? "" : panes.length === 1 ? "lg:grid-cols-2" : "lg:grid-cols-2 lg:grid-rows-2";

  return (
    <div ref={root} className="-mx-3 -my-4 flex flex-col bg-field md:-mx-6 md:-my-6 lg:h-[calc(100vh-var(--bar-h)-var(--strip-h))]">
      <h1 className="sr-only">
        {L("مركز التحليل", "Analysis center")} {symbol}
      </h1>
      {/* what is on screen */}
      <div className="relative z-20 flex min-h-[169px] flex-wrap content-start items-center gap-x-2 gap-y-1.5 border-b border-hair px-3 py-1.5 sm:min-h-0">
        <div className="w-[120px]">
          <SymbolSelect
            value={symbol}
            label={L("الأصل", "Instrument")}
            onChange={(s) => (setSymbol(s), setSavedId(undefined), setAt(undefined))}
          />
        </div>
        <span className="flex items-baseline gap-2">
          <span className="num text-xl font-semibold">{price?.toFixed(p) ?? "—"}</span>
          {move !== undefined && (
            <span
              className={`num text-sm ${signClass(move)}`}
              title={`${L("التغير خلال 24 ساعة", "Change over 24 hours")} ${signed(move, p)}`}
            >
              <span className="lg:max-2xl:hidden">{signed(move, p)} </span>({signed((move / prev!) * 100, 2)}%)
            </span>
          )}
        </span>
        <SourceBar
          symbol={symbol}
          timeframe={data.frame.base}
          precision={p}
          locale={app.locale}
          pinned={pinned}
          feed={data.feed}
          onPick={(source) => setSource(symbol, source)}
        />
        <TimeframeBar value={frameId} onChange={setFrame} />
        <span className="flex-1" />
        <div ref={tools} className="relative flex items-center gap-0.5">
          <button
            type="button"
            aria-pressed={mode === "ai"}
            onClick={() => setMode(mode === "ai" ? "manual" : "ai")}
            className={`btn-ghost whitespace-nowrap ${mode === "ai" ? "sel" : ""}`}
          >
            {mode === "ai" ? L("تحليل آلي", "Auto analysis") : L("يدوي", "Manual")}
          </button>
          {act("layers", L("الطبقات", "Layers"), () => setMenu(menu === "layers" ? undefined : "layers"), menu === "layers")}
          {act(
            "grid",
            L("عدد الشارتات", "Charts on screen"),
            () => setMenu(menu === "layout" ? undefined : "layout"),
            panes.length > 0 || menu === "layout",
          )}
          {act("bell", L("تنبيه عند مستوى", "Alert at a level"), () => setDialog("alert"), false, true)}
          {act("monitor", L("صفقة تجريبية", "Demo trade"), () => setDialog("demo"), false, true)}
          {act("camera", L("لقطة", "Snapshot"), () => setDialog("snapshot"))}
          {act("bookmark", L("حفظ التحليل", "Save analysis"), () => setDialog("save"), false, true)}
          {act(
            "fullscreen",
            full ? L("إنهاء ملء الشاشة", "Exit full screen") : L("ملء الشاشة", "Full screen"),
            () => void (full ? document.exitFullscreen() : root.current?.requestFullscreen()),
            full,
          )}
          {act("menu", side ? L("إخفاء اللوحة", "Hide the panel") : L("إظهار اللوحة", "Show the panel"), () => setSide(!side), side)}
          {menu && (
            <div className="float absolute end-0 top-full z-40 mt-1 w-64 space-y-2 p-3 text-sm">
              {menu === "layers" ? (
                LAYERS.map(([k, a, e]) => (
                  <label key={k} className="flex min-h-[32px] cursor-pointer items-center gap-2.5">
                    <input type="checkbox" checked={layers[k]} onChange={() => setPrefs({ layers: { ...layers, [k]: !layers[k] } })} />
                    {L(a, e)}
                  </label>
                ))
              ) : (
                <>
                  <div className="flex gap-1.5">
                    {[1, 2, 3, 4].map((n) => (
                      <button
                        key={n}
                        type="button"
                        className={`btn-line num flex-1 ${panes.length + 1 === n ? "sel" : ""}`}
                        onClick={() => setPanes(n)}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                  <p className="pt-1 text-xs text-ink-3">{L("مزامنة الشارتات", "Keep charts in step")}</p>
                  {(
                    [
                      ["symbol", "الأصل", "Instrument"],
                      ["frame", "الفريم", "Timeframe"],
                      ["time", "الوقت والمؤشر", "Time and crosshair"],
                    ] as const
                  ).map(([k, a, e]) => (
                    <label key={k} className="flex min-h-[32px] cursor-pointer items-center gap-2.5">
                      <input
                        type="checkbox"
                        checked={paneSync[k]}
                        onChange={() => setPrefs({ paneSync: { ...paneSync, [k]: !paneSync[k] } })}
                      />
                      {L(a, e)}
                    </label>
                  ))}
                </>
              )}
            </div>
          )}
        </div>
      </div>
      {data.error && data.error !== "SOURCE_UNAVAILABLE" && (
        <div role="alert" className="flex items-center gap-3 border-b border-hair px-4 py-2 text-sm text-down-ink">
          <Icon name="warning" size={16} />
          <span className="flex-1">{errorText(new Error(data.error), ar)}</span>
          <button className="btn-line" onClick={() => void data.load()}>
            {L("إعادة المحاولة", "Try again")}
          </button>
        </div>
      )}
      {at && (
        <div className="flex items-center gap-3 border-b border-hair bg-hover px-4 py-1.5 text-sm">
          <Icon name="history" size={15} />
          <span className="flex-1">
            {L("تعرض لحظة سابقة", "Showing a past moment")}: {d.full(at * 1000)}
          </span>
          <button className="btn-ghost" onClick={() => setAt(undefined)}>
            {L("العودة للسعر الآن", "Back to now")}
          </button>
        </div>
      )}
      {rec && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-hair bg-hover px-4 py-1.5 text-sm">
          <Icon name="bookmark" size={15} />
          <b>{rec.data.title}</b>
          <span className="text-ink-2">{d.full(rec.createdAt)}</span>
          {rec.data.price && price !== undefined && (
            <span>
              {L("منذ الحفظ", "Since saved")}:{" "}
              <span className={`num ${signClass(price - rec.data.price)}`}>
                {signed(price - rec.data.price, p)} ({signed(((price - rec.data.price) / rec.data.price) * 100, 2)}%)
              </span>
            </span>
          )}
          <span className="flex-1" />
          <button className="btn-ghost" onClick={() => setSavedId(undefined)}>
            {L("إخفاء", "Hide")}
          </button>
        </div>
      )}

      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <DrawingToolbar
          className="overflow-x-auto border-b border-hair p-1 lg:flex-col lg:overflow-y-auto lg:border-b-0 lg:border-e"
          tool={tool}
          setTool={setTool}
          selected={!!selDrawing}
          count={sketch.drawings.length}
          visible={layers.drawings}
          onVisible={() => setPrefs({ layers: { ...layers, drawings: !layers.drawings } })}
          onDelete={() => {
            if (selDrawing) void sketch.remove(selDrawing);
            setSelDrawing(undefined);
          }}
          onClear={() =>
            void confirm({
              title: L(`مسح كل رسوماتك على ${symbol}؟`, `Clear all your drawings on ${symbol}?`),
              text: L("لا يمكن التراجع. التحليلات المحفوظة لا تتأثر.", "This can't be undone. Saved analyses aren't affected."),
              yes: L("مسح", "Clear"),
              danger: true,
            }).then((ok) => {
              if (ok === false) return;
              void sketch.clear();
              setSelDrawing(undefined);
            })
          }
        />
        <div className={`grid min-w-0 flex-1 gap-px bg-hair ${grid}`}>
          <div ref={hostRef} className="relative h-[62vh] min-h-[300px] min-w-0 bg-field lg:h-auto">
            <TradingChart
              handle={handle}
              candles={data.candles}
              liveCandle={data.live}
              analysis={read}
              precision={p}
              selectedZoneId={selected?.id}
              onSelectZone={setSelected}
              calloutAnchor={anchor}
              showZones={layers.zones}
              showStructure={layers.structure}
              showLevels={layers.levels}
              trades={layers.trades ? trades : []}
              drawings={layers.drawings ? sketch.drawings : []}
              tool={tool}
              stepSeconds={data.frame.step}
              selectedDrawingId={selDrawing}
              onSelectDrawing={setSelDrawing}
              onCreateDrawing={place}
              onUpdateDrawing={(id, pts) => void sketch.update(id, pts)}
              onToolDone={() => setTool("select")}
              steps={ai.steps}
              activeStep={ai.active}
              notes={ai.notes}
              saved={overlay}
              at={at}
              link={paneSync.time && panes.length ? link : undefined}
              locale={app.locale}
            />
            {tool !== "select" && (
              <span role="status" className="float absolute start-3 top-3 z-[6] px-3 py-1.5 text-xs">
                {HINT[tool] ? L(...HINT[tool]!) : L("انقر النقطة الأولى ثم الثانية", "Click the first point, then the second")} · Esc
              </span>
            )}
            {!data.loading && !data.error && !data.candles.length && (
              <div className="absolute inset-0 grid place-items-center text-sm text-ink-3">
                {L("لا شموع لهذا الأصل على هذا الفريم.", "No bars for this instrument on this timeframe.")}
              </div>
            )}
            {selected && mode === "ai" && (
              <div ref={calloutRef} className="absolute bottom-3 end-3 z-10 w-[min(440px,calc(100%-1.5rem))]">
                <ZoneDetails
                  zone={selected}
                  precision={p}
                  onClose={() => setSelected(undefined)}
                  track={
                    analysis && {
                      symbol: analysis.symbol,
                      timeframe: analysis.timeframe,
                      engineVersion: analysis.engineVersion,
                      scoringVersion: analysis.scoringVersion,
                    }
                  }
                />
              </div>
            )}
          </div>
          {panes.map((x, i) => {
            const s = paneSync.symbol ? symbol : x.symbol;
            const set = (c: Partial<typeof x>) => setPrefs({ panes: panes.map((y, j) => (j === i ? { ...y, ...c } : y)) });
            return (
              <ChartPane
                key={i}
                symbol={s}
                frame={paneSync.frame ? frameId : x.frame}
                shared={s === symbol ? sketch : undefined}
                link={paneSync.time ? link : undefined}
                tool={tool}
                onToolDone={() => setTool("select")}
                onText={(put) => setTextFor({ place: put, text: "" })}
                onChange={(c) => {
                  // choosing another instrument here means this chart should stop following the main one
                  if (c.symbol && paneSync.symbol) setPrefs({ paneSync: { ...paneSync, symbol: false } });
                  if (c.frame && paneSync.frame) setPrefs({ paneSync: { ...paneSync, frame: false } });
                  set(c);
                }}
                onClose={() => setPrefs({ panes: panes.filter((_, j) => j !== i) })}
              />
            );
          })}
        </div>
        {side && (
          <aside className="flex min-h-0 flex-col border-t border-hair lg:w-[320px] lg:flex-none lg:border-s lg:border-t-0">
            <Tabs
              value={tab}
              onChange={(v) => setPanel(v === "zones" ? undefined : v)}
              items={[
                { id: "zones", label: L("القراءة", "Reading") },
                { id: "ai", label: L("المساعد", "Assistant") },
                { id: "saved", label: L("المحفوظ", "Saved") },
              ]}
            />
            {tab === "zones" && (
              <SidePanel
                analysis={read}
                precision={p}
                selected={selected?.id}
                onSelect={setSelected}
                empty={
                  mode !== "ai"
                    ? L("أنت في الوضع اليدوي: الشارت ورسوماتك فقط.", "Manual mode: only the chart and your drawings.")
                    : at
                      ? L("القراءة الآلية تعمل على السعر الحالي.", "The automatic reading works on current prices.")
                      : unread
                        ? L(
                            "لا توجد قراءة على هذا الفريم: التاريخ المتاح من المصدر أقل من 50 شمعة أو أن المصدر لم يستجب. جرّب فريمًا أصغر.",
                            "No reading on this timeframe: the source has under 50 candles of history, or did not answer. Try a smaller timeframe.",
                          )
                        : engine
                          ? L("جارٍ قراءة الشارت…", "Reading the chart…")
                          : L(
                              "القراءة الآلية متاحة على الفريمات القياسية. الشارت المخصص يعمل للرسم والمتابعة.",
                              "The automatic reading covers standard timeframes. A custom one is for watching and drawing.",
                            )
                }
              />
            )}
            {tab === "ai" && (
              <AssistPanel
                a={ai}
                symbol={symbol}
                frame={frameId}
                drawings={sketch.drawings}
                signedIn={!!token}
                supported={engine && !at}
                zoneId={selected?.id}
                onSelectDrawing={setSelDrawing}
              />
            )}
            {tab === "saved" && <SavedPanel symbol={symbol} current={savedId} onOpen={setSavedId} onSave={() => setDialog("save")} />}
          </aside>
        )}
      </div>
      <StatusLine last={now.barTime} daily={/[dwMY]$/.test(frameId)} analysis={read} />

      {dialog === "save" && <SaveAnalysisDialog now={now} onClose={() => setDialog(undefined)} onSaved={() => setPanel("saved")} />}
      {dialog === "snapshot" && <SnapshotDialog now={now} signedIn={!!token} onClose={() => setDialog(undefined)} />}
      {dialog === "alert" && (
        <AlertDialog symbol={symbol} price={levelAt && Number(levelAt.toFixed(p))} onClose={() => setDialog(undefined)} />
      )}
      {dialog === "demo" && <DemoDialog start={{ symbol, price: price?.toFixed(p) }} onClose={() => setDialog(undefined)} />}
      {textFor && (
        <Dialog
          title={L("نص على الشارت", "Text on the chart")}
          onClose={() => setTextFor(undefined)}
          footer={
            <button
              className="btn"
              disabled={!textFor.text.trim()}
              onClick={() => {
                textFor.place(textFor.text.trim());
                setTextFor(undefined);
              }}
            >
              {L("إضافة", "Add")}
            </button>
          }
        >
          <Field label={L("النص", "Text")}>
            <input
              className="input"
              maxLength={200}
              value={textFor.text}
              onChange={(e) => setTextFor({ ...textFor, text: e.target.value })}
            />
          </Field>
          {!token && (
            <Note className="mt-3">
              {L("بدون دخول تُحفظ رسوماتك على هذا المتصفح فقط.", "Signed out, drawings are kept in this browser only.")}
            </Note>
          )}
        </Dialog>
      )}
    </div>
  );
}
