"use client";
import { useState } from "react";
import type { PatternMatch } from "@tradingworld/analysis-engine";
import type { StrategyRules, Timeframe } from "@tradingworld/shared";
import { call } from "@/lib/client";
import { useApi } from "@/hooks/useApi";
import { useRecords } from "@/hooks/useRecords";
import { useApp } from "@/store/useApp";
import { Icon } from "../Icon";
import { Spark } from "../ui/charts";
import {
  Card,
  Empty,
  Field,
  fmt,
  Loading,
  Note,
  NumInput,
  PageHead,
  Private,
  Segments,
  signClass,
  signTone,
  Stat,
  useAction,
  useDates,
  useL,
} from "../ui/kit";
import { SymbolSelect, TimeframeSelect } from "../ui/form";
import { IconBtn } from "../work/parts";
import { DEFAULT_RULES, RuleBuilder } from "../work/RuleBuilder";

interface Answer {
  matches: PatternMatch[];
  shape?: number[];
  bars: number;
}
const avg = (v: number[]) => (v.length ? v.reduce((s, x) => s + x, 0) / v.length : undefined);
function Inner() {
  const { L } = useL();
  const d = useDates();
  const app = useApp();
  const [mode, setMode] = useState<"shape" | "rules">("shape");
  const [symbol, setSymbol] = useState(app.symbol);
  const [tf, setTf] = useState<Timeframe>("1h");
  const [len, setLen] = useState<number | undefined>(30);
  const [end, setEnd] = useState(0);
  const [min, setMin] = useState<number | undefined>(88);
  const [ahead, setAhead] = useState<number | undefined>(20);
  const [rules, setRules] = useState<StrategyRules>(DEFAULT_RULES);
  const [ans, setAns] = useState<Answer>();
  const saved = useRecords("pattern");
  const { busy, run } = useAction();
  const bars = useApi<{ candles: { time: number; close: number }[] }>(`/candles?symbol=${symbol}&timeframe=${tf}&limit=300`);
  const all = bars.data?.candles.slice(0, -1) ?? [];
  const n = Math.min(200, Math.max(8, len ?? 30));
  const stop = Math.max(n, all.length - end);
  const shape = all.slice(stop - n, stop);
  const go = () =>
    void run(() =>
      call<Answer>("POST", "/patterns/search", {
        symbol,
        timeframe: tf,
        bars: 5000,
        ahead: ahead ?? 20,
        ...(mode === "rules"
          ? { rules }
          : { from: shape[0]!.time, to: shape.at(-1)!.time, min: Math.min(99, Math.max(50, min ?? 88)) / 100 }),
      }),
    ).then((r) => r && setAns(r));
  const known = ans?.matches.filter((m) => m.after) ?? [];
  const up = known.filter((m) => m.after!.move > 0).length;
  return (
    <>
      <PageHead
        icon="search"
        title={L("الأنماط التاريخية", "Historical patterns")}
        sub={L(
          "ابحث في الماضي عن شكل مشابه أو عن نفس الشروط، وانظر ماذا حدث بعدها كل مرة.",
          "Search the past for a similar shape or the same conditions, and see what followed each time.",
        )}
      />
      <div className="grid gap-4 xl:grid-cols-[400px_1fr]">
        <div className="space-y-4">
          <Card title={L("ما نبحث عنه", "What to look for")} icon="filter">
            <div className="space-y-4">
              <Segments
                label={L("الطريقة", "Method")}
                value={mode}
                onChange={(m) => (setMode(m), setAns(undefined))}
                items={[
                  { id: "shape", label: L("شكل مشابه", "Similar shape") },
                  { id: "rules", label: L("نفس الشروط", "Same conditions") },
                ]}
              />
              <div className="grid grid-cols-2 gap-3">
                <Field label={L("الأصل", "Instrument")}>
                  <SymbolSelect value={symbol} onChange={(s) => (setSymbol(s), setAns(undefined))} />
                </Field>
                <Field label={L("الفريم", "Timeframe")}>
                  <TimeframeSelect value={tf} onChange={(t) => (setTf(t as Timeframe), setAns(undefined))} />
                </Field>
                <Field label={L("ماذا حدث بعد (شمعة)", "What followed (bars)")}>
                  <NumInput value={ahead} onChange={setAhead} min={1} max={200} />
                </Field>
                {mode === "shape" && (
                  <>
                    <Field label={L("أقل تشابه %", "Least similarity %")}>
                      <NumInput value={min} onChange={setMin} min={50} max={99} />
                    </Field>
                    <Field label={L("طول الشكل (شمعة)", "Shape length (bars)")}>
                      <NumInput value={len} onChange={setLen} min={8} max={200} />
                    </Field>
                  </>
                )}
              </div>
              {mode === "shape" ? (
                <div className="matte p-3">
                  <p className="mb-1 text-xs text-ink-2">{L("الشكل المختار", "Chosen shape")}</p>
                  {shape.length ? <Spark values={shape.map((c) => c.close)} w={330} h={90} /> : <Loading rows={1} />}
                  <label className="mt-2 block text-xs text-ink-2">
                    {L("حرّك النافذة", "Move the window")}
                    <input
                      type="range"
                      className="w-full"
                      min={0}
                      max={Math.max(0, all.length - n)}
                      value={end}
                      onChange={(e) => (setEnd(Number(e.target.value)), setAns(undefined))}
                    />
                  </label>
                  {shape.length > 0 && (
                    <p className="text-xs text-ink-3">
                      {d.full(shape[0]!.time * 1000)} – {d.full(shape.at(-1)!.time * 1000)}
                    </p>
                  )}
                </div>
              ) : (
                <RuleBuilder value={rules} onChange={setRules} exits={false} />
              )}
              <button className="btn w-full" disabled={busy || (mode === "shape" && shape.length < 8)} onClick={go}>
                <Icon name="search" size={16} />
                {busy ? L("يبحث…", "Searching…") : L("ابحث في التاريخ", "Search history")}
              </button>
            </div>
          </Card>
          {saved.items.length > 0 && (
            <Card title={L("بحوث محفوظة", "Saved searches")} icon="bookmark">
              <ul className="space-y-1.5">
                {saved.items.map((s) => (
                  <li key={s.id} className="flex items-center gap-2">
                    <button
                      className="btn-ghost min-w-0 flex-1 !justify-start"
                      onClick={() => {
                        setMode(s.data.mode);
                        setSymbol(s.data.symbol);
                        setTf(s.data.timeframe as Timeframe);
                        if (s.data.rules) setRules(s.data.rules);
                        setAns(s.data.result as unknown as Answer);
                      }}
                    >
                      <span className="truncate">{s.data.name}</span>
                    </button>
                    <IconBtn icon="trash" label={L("حذف", "Delete")} onClick={() => void run(() => saved.remove(s.id))} />
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
        <div className="min-w-0 space-y-4">
          {!ans ? (
            <Card>
              {busy ? (
                <Loading rows={3} />
              ) : (
                <Empty
                  icon="search"
                  title={L("لا نتائج بعد", "No results yet")}
                  text={L(
                    "التشابه في الشكل لا يعني تشابه النتيجة. لذلك نعرض كل الحالات، الناجحة والفاشلة.",
                    "A similar shape doesn't mean a similar outcome, so every case is shown, good and bad.",
                  )}
                />
              )}
            </Card>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                <Stat
                  label={L("حالات", "Cases")}
                  value={<span className="num">{ans.matches.length}</span>}
                  sub={`${ans.bars} ${L("شمعة", "bars")}`}
                />
                <Stat
                  label={L("صعد بعدها", "Rose after")}
                  value={<span className="num">{known.length ? `${up}/${known.length}` : "—"}</span>}
                />
                <Stat
                  label={L("متوسط الحركة", "Average move")}
                  tone={signTone(avg(known.map((m) => m.after!.move)))}
                  value={<span className="num">{fmt(avg(known.map((m) => m.after!.move)))} ATR</span>}
                />
                <Stat
                  label={L("متوسط أعلى / أدنى", "Average up / down")}
                  value={
                    <span className="num">{`${fmt(avg(known.map((m) => m.after!.up)), 1)} / ${fmt(avg(known.map((m) => m.after!.down)), 1)}`}</span>
                  }
                  sub="ATR"
                />
              </div>
              {known.length < 20 && (
                <Note tone="warn">{L("أقل من 20 حالة: لا يكفي لاستنتاج.", "Fewer than 20 cases: too few to conclude from.")}</Note>
              )}
              <Card
                title={L("الحالات", "Cases")}
                icon="history"
                pad={false}
                actions={
                  <button
                    className="btn-ghost"
                    disabled={busy}
                    onClick={() =>
                      void run(
                        () =>
                          saved.save({
                            name: `${symbol} ${tf} · ${mode === "shape" ? L("شكل", "shape") : L("شروط", "rules")} · ${ans.matches.length}`,
                            symbol,
                            timeframe: tf,
                            mode,
                            shape: ans.shape,
                            rules: mode === "rules" ? rules : undefined,
                            result: ans as unknown as Record<string, unknown>,
                            note: "",
                          }),
                        L("حُفظ", "Saved"),
                      )
                    }
                  >
                    {L("حفظ", "Save")}
                  </button>
                }
              >
                {ans.matches.length ? (
                  <div className="max-h-[560px] overflow-auto">
                    <table className="table">
                      <thead>
                        <tr>
                          {[
                            L("الفترة", "Period"),
                            mode === "shape" ? L("التشابه", "Similarity") : L("الاتجاه", "Side"),
                            L("ما حدث بعدها", "What followed"),
                            L("أعلى", "Up"),
                            L("أدنى", "Down"),
                          ].map((h) => (
                            <th key={h}>{h}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {ans.matches.map((m) => (
                          <tr key={`${m.start}${m.dir}`}>
                            <td className="text-xs">{d.full(m.end * 1000)}</td>
                            <td className="num">
                              {mode === "shape" ? `${fmt(m.similarity * 100, 1)}%` : m.dir === 1 ? L("شراء", "Long") : L("بيع", "Short")}
                            </td>
                            <td className={`num ${signClass(m.after?.move)}`}>
                              {m.after ? `${fmt(m.after.move)} ATR` : L("لم يكتمل بعد", "Not finished")}
                            </td>
                            <td className="num">{fmt(m.after?.up)}</td>
                            <td className="num">{fmt(m.after?.down)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <Empty
                    icon="search"
                    title={L("لا حالات مطابقة", "No matching cases")}
                    text={L("خفّض التشابه أو الشروط.", "Lower the similarity or use fewer conditions.")}
                  />
                )}
              </Card>
            </>
          )}
        </div>
      </div>
    </>
  );
}
export const PatternsView = () => (
  <Private>
    <Inner />
  </Private>
);
