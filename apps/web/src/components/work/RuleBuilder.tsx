"use client";
import {
  CONDITION_NAMES,
  DEFAULT_CONDITION,
  describeCondition,
  FX_SESSIONS,
  type Condition,
  type ConditionKind,
  type StrategyRules,
  type Timeframe,
} from "@tradingworld/shared";
import type { Check } from "@tradingworld/analysis-engine";
import { Icon, type IconName } from "../Icon";
import { Checks, Field, NumInput, useDates, useL } from "../ui/kit";
import { TimeframeSelect } from "../ui/form";

export const DEFAULT_RULES: StrategyRules = {
  direction: "both",
  contextTimeframe: "4h",
  all: [DEFAULT_CONDITION.trend, DEFAULT_CONDITION.structure],
  none: [],
  exit: { stop: { type: "atr", value: 1.5 }, targetR: 2, maxBars: 100 },
};
function ConditionRow({ c, onChange, onRemove }: { c: Condition; onChange: (c: Condition) => void; onRemove: () => void }) {
  const { L, T } = useL();
  const set = (p: object) => onChange({ ...c, ...p } as Condition);
  const n = (key: string, label: string, min: number, max: number) => (
    <label key={key} className="w-24">
      <span className="label">{label}</span>
      <NumInput
        value={(c as unknown as Record<string, number>)[key]}
        min={min}
        max={max}
        onChange={(v) => v !== undefined && set({ [key]: Math.min(max, Math.max(min, Math.round(v))) })}
      />
    </label>
  );
  const pick = (key: string, label: string, options: [string, string, string][]) => (
    <label key={key} className="min-w-[128px]">
      <span className="label">{label}</span>
      <select
        className="input"
        value={String((c as unknown as Record<string, unknown>)[key])}
        onChange={(e) => set({ [key]: e.target.value })}
      >
        {options.map(([id, a, e]) => (
          <option key={id} value={id}>
            {L(a, e)}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <li className="border-b border-hair py-3">
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm">{T(describeCondition(c))}</p>
        <button type="button" className="btn-icon !h-8 !w-8" onClick={onRemove} aria-label={L("إزالة الشرط", "Remove condition")}>
          <Icon name="close" size={14} />
        </button>
      </div>
      <div className="mt-2 flex flex-wrap items-end gap-2">
        <label className="min-w-[150px]">
          <span className="label">{L("الشرط", "Condition")}</span>
          <select className="input" value={c.kind} onChange={(e) => onChange(DEFAULT_CONDITION[e.target.value as ConditionKind])}>
            {(Object.keys(CONDITION_NAMES) as ConditionKind[]).map((k) => (
              <option key={k} value={k}>
                {T(CONDITION_NAMES[k])}
              </option>
            ))}
          </select>
        </label>
        {"side" in c &&
          pick("side", L("الجهة", "Side"), [
            ["with", "مع الصفقة", "With the trade"],
            ["against", "عكسها", "Against it"],
          ])}
        {c.kind === "trend" &&
          pick("frame", L("الفريم", "Frame"), [
            ["base", "الحالي", "This one"],
            ["context", "السياق", "Context"],
          ])}
        {c.kind === "structure" &&
          pick("event", L("النوع", "Type"), [
            ["any", "أيهما", "Either"],
            ["BOS", "BOS", "BOS"],
            ["CHoCH", "CHoCH", "CHoCH"],
          ])}
        {c.kind === "rsi" &&
          pick("op", L("المقارنة", "Compare"), [
            ["above", "أعلى من", "Above"],
            ["below", "أقل من", "Below"],
          ])}
        {c.kind === "volatility" &&
          pick("state", L("الحالة", "State"), [
            ["LOW", "منخفض", "Low"],
            ["NORMAL", "طبيعي", "Normal"],
            ["HIGH", "مرتفع", "High"],
          ])}
        {(c.kind === "ema" || c.kind === "rsi") && n("period", L("الفترة", "Period"), 2, c.kind === "ema" ? 400 : 100)}
        {c.kind === "rsi" && n("value", L("القيمة", "Value"), 1, 99)}
        {c.kind === "cross" && [n("fast", L("السريع", "Fast"), 2, 200), n("slow", L("البطيء", "Slow"), 3, 400)]}
        {c.kind === "breakout" && n("lookback", L("مدى الشموع", "Range bars"), 5, 200)}
        {"within" in c && n("within", L("خلال (شمعة)", "Within (bars)"), 1, 200)}
      </div>
      {c.kind === "session" && (
        <div className="mt-2">
          <Checks
            options={FX_SESSIONS.map((s) => ({ id: s.id, label: T(s.name) }))}
            value={c.ids}
            onChange={(ids) => ids.length && set({ ids })}
          />
        </div>
      )}
    </li>
  );
}
/** Conditions the machine can check: the same rules run in the scanner, the confluence sheet, the tests and the pattern search. */
export function RuleBuilder({
  value: r,
  onChange,
  exits = true,
}: {
  value: StrategyRules;
  onChange: (r: StrategyRules) => void;
  exits?: boolean;
}) {
  const { L } = useL();
  const block = (key: "all" | "none", max: number) => (
    <>
      <ul className="space-y-2">
        {r[key].map((c, i) => (
          <ConditionRow
            key={i}
            c={c}
            onChange={(x) => onChange({ ...r, [key]: r[key].map((y, k) => (k === i ? x : y)) })}
            onRemove={() => (key === "none" || r.all.length > 1) && onChange({ ...r, [key]: r[key].filter((_, k) => k !== i) })}
          />
        ))}
      </ul>
      {r[key].length < max && (
        <button
          type="button"
          className="btn-ghost mt-2"
          onClick={() => onChange({ ...r, [key]: [...r[key], key === "all" ? DEFAULT_CONDITION.ema : DEFAULT_CONDITION.volatility] })}
        >
          <Icon name="plus" size={14} />
          {key === "all" ? L("أضف شرطًا", "Add a condition") : L("أضف مانعًا", "Add a blocker")}
        </button>
      )}
    </>
  );
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={L("الاتجاه", "Direction")}>
          <select
            className="input"
            value={r.direction}
            onChange={(e) => onChange({ ...r, direction: e.target.value as StrategyRules["direction"] })}
          >
            <option value="both">{L("شراء وبيع", "Long and short")}</option>
            <option value="long">{L("شراء فقط", "Long only")}</option>
            <option value="short">{L("بيع فقط", "Short only")}</option>
          </select>
        </Field>
        <Field label={L("فريم السياق", "Context timeframe")}>
          <TimeframeSelect
            value={r.contextTimeframe ?? ""}
            optional
            onChange={(t) => onChange({ ...r, contextTimeframe: (t as string) ? (t as Timeframe) : undefined })}
          />
        </Field>
      </div>
      <div>
        <p className="mb-2 text-sm font-semibold">{L("كل هذه الشروط يجب أن تتحقق", "All of these must hold")}</p>
        {block("all", 12)}
      </div>
      <div>
        <p className="mb-2 text-sm font-semibold">{L("لا صفقة إن وُجد أي من هذه", "No trade if any of these is present")}</p>
        {block("none", 6)}
      </div>
      {exits && (
        <div className="grid grid-cols-2 gap-3">
          <Field label={L("الوقف", "Stop")}>
            <select
              className="input"
              value={r.exit.stop.type}
              onChange={(e) => onChange({ ...r, exit: { ...r.exit, stop: { ...r.exit.stop, type: e.target.value as "atr" | "swing" } } })}
            >
              <option value="atr">{L("مضاعف ATR", "ATR multiple")}</option>
              <option value="swing">{L("خلف القمة/القاع", "Beyond the swing")}</option>
            </select>
          </Field>
          <Field label={L("مسافة الوقف (ATR)", "Stop distance (ATR)")}>
            <NumInput
              value={r.exit.stop.value}
              min={0.1}
              max={20}
              step={0.1}
              onChange={(v) => v && onChange({ ...r, exit: { ...r.exit, stop: { ...r.exit.stop, value: v } } })}
            />
          </Field>
          <Field label={L("الهدف (R)", "Target (R)")}>
            <NumInput
              value={r.exit.targetR}
              min={0.2}
              max={20}
              step={0.1}
              onChange={(v) => v && onChange({ ...r, exit: { ...r.exit, targetR: v } })}
            />
          </Field>
          <Field label={L("أقصى مدة (شمعة)", "Longest hold (bars)")}>
            <NumInput
              value={r.exit.maxBars}
              min={1}
              max={1000}
              onChange={(v) => v && onChange({ ...r, exit: { ...r.exit, maxBars: Math.round(v) } })}
            />
          </Field>
        </div>
      )}
    </div>
  );
}
type Row = Omit<Check, "condition">;
export interface CheckSheet {
  dir: 1 | -1;
  met: number;
  total: number;
  pass: boolean;
  checks: Row[];
  blockers: Row[];
}
const VALUE_WORDS: [RegExp, string][] = [
  [/\bbullish\b/g, "صاعد"],
  [/\bbearish\b/g, "هابط"],
  [/\bneutral\b/g, "محايد"],
  [/\blow\b/gi, "منخفض"],
  [/\bnormal\b/gi, "طبيعي"],
  [/\bhigh\b/gi, "مرتفع"],
  [/\bsydney\b/gi, "سيدني"],
  [/\b(tokyo|asia)\b/gi, "طوكيو (آسيا)"],
  [/\blondon\b/gi, "لندن"],
  [/\b(new_?york|ny)\b/gi, "نيويورك"],
  [/\bno context timeframe\b/g, "لا فريم سياق"],
  [/\bbars\b/g, "شمعة"],
];
/** What the engine measured, with readable digits and, in Arabic, Arabic words. */
const checkValue = (v: string, ar: boolean) => {
  const n = v.replace(/\d+\.\d{6,}/g, (x) => String(Number(Number(x).toPrecision(7))));
  return ar ? VALUE_WORDS.reduce((s, [r, w]) => s.replace(r, w), n) : n;
};
const STATE: Record<Check["state"], [IconName, string, string, string]> = {
  met: ["check", "text-up-ink", "متحقق", "Met"],
  unmet: ["minus", "text-ink-3", "ناقص", "Missing"],
  conflict: ["close", "text-down-ink", "متعارض", "Conflict"],
  nodata: ["info", "text-warn-ink", "بيانات ناقصة", "No data"],
};
/** Every condition with its state, what was seen and when: the reason behind a match, and what is still missing. */
export function CheckRows({ r }: { r: Pick<CheckSheet, "checks" | "blockers"> }) {
  const { L, T, ar } = useL();
  const d = useDates();
  const row = (c: Row, i: number, block: boolean) => {
    const [icon, cls, a, e] = STATE[c.state];
    const hit = block && c.state === "met";
    return (
      <li key={`${block}${i}`} className="flex items-start gap-2.5 py-1.5 text-sm">
        <Icon
          name={block ? (hit ? "warning" : "check") : icon}
          size={16}
          className={`mt-1 flex-none ${block ? (hit ? "text-down-ink" : "text-up-ink") : cls}`}
        />
        <span className="min-w-0 flex-1">
          {T(c.label)}
          <span className="block text-xs text-ink-3">
            {c.timeframe} · <span className="num">{checkValue(c.value, ar)}</span>
            {c.time ? ` · ${d.full(c.time * 1000)}` : ""}
          </span>
        </span>
        <span className={`flex-none text-xs ${block ? (hit ? "text-down-ink" : "text-up-ink") : cls}`}>
          {block ? (hit ? L("مانع موجود", "Blocker present") : L("غير موجود", "Absent")) : L(a, e)}
        </span>
      </li>
    );
  };
  return (
    <ul className="divide-y divide-hair">
      {r.checks.map((c, i) => row(c, i, false))}
      {r.blockers.map((c, i) => row(c, i, true))}
    </ul>
  );
}
