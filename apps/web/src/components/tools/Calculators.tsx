"use client";
import { useMemo, useState } from "react";
import {
  averagePrice,
  convertTime,
  evaluateExpression,
  FX_SESSIONS,
  isTimeZone,
  percentChange,
  realizedR,
  recoveryPercent,
  wallClock,
  type CalcResult,
} from "@tradingworld/shared";
import { useRecords } from "@/hooks/useRecords";
import { useApp, zoneOf } from "@/store/useApp";
import { useMounted } from "@/hooks/useApi";
import { Icon } from "../Icon";
import { Card, Checks, Field, Loading, Note, NumInput, PageHead, Segments, toast, useAction, useDates, useL } from "../ui/kit";
import { IconBtn } from "../work/parts";
import { offsetText } from "./TradingClock";

const CALC_ERR = {
  EMPTY: ["", ""],
  SYNTAX: ["العملية غير مكتملة", "The expression is not complete"],
  DIVIDE_BY_ZERO: ["لا يمكن القسمة على صفر", "Can't divide by zero"],
  DOMAIN: ["عملية غير معرّفة", "Not defined"],
} as const;
function Pad() {
  const { L } = useL();
  const [src, setSrc] = useState("");
  const [hist, setHist] = useState<string[]>([]);
  const r = evaluateExpression(src);
  const eq = () => {
    if (!r.ok) return;
    setHist([`${src} = ${r.value}`, ...hist].slice(0, 8));
    setSrc(String(r.value));
  };
  const key = (k: string) => (k === "=" ? eq() : k === "C" ? setSrc("") : k === "⌫" ? setSrc(src.slice(0, -1)) : setSrc(src + k));
  return (
    <Card title={L("الحاسبة", "Calculator")} icon="tools">
      <input
        className="input num !block text-lg"
        dir="ltr"
        value={src}
        onChange={(e) => setSrc(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && eq()}
        aria-label={L("العملية", "Expression")}
        placeholder="(2650 − 2645) × 100"
      />
      <p className={`num my-2 min-h-[28px] text-end text-xl font-semibold ${r.ok ? "text-accent-ink" : "text-sm text-ink-3"}`}>
        {r.ok
          ? r.value.toLocaleString("en-US", { maximumFractionDigits: 10 })
          : src
            ? L(...(CALC_ERR[r.error] as unknown as [string, string]))
            : ""}
      </p>
      <div className="grid grid-cols-5 gap-1.5" dir="ltr">
        {["7", "8", "9", "÷", "C", "4", "5", "6", "×", "⌫", "1", "2", "3", "−", "(", "0", ".", "%", "+", ")", "√", "^", "="].map((k) => (
          <button
            key={k}
            type="button"
            className={`num ${k === "=" ? "btn col-span-3" : "btn-ghost justify-center"} min-h-[42px]`}
            onClick={() => key(k)}
            aria-label={k === "⌫" ? L("مسح حرف", "Backspace") : k === "C" ? L("مسح الكل", "Clear") : k}
          >
            {k}
          </button>
        ))}
      </div>
      {hist.length > 0 && (
        <ul className="mt-3 space-y-1 border-t border-hair pt-2 text-xs text-ink-2" dir="ltr">
          {hist.map((h, i) => (
            <li key={i} className="num !block">
              {h}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
type Tab = "change" | "recovery" | "r" | "average";
function Trading() {
  const { L, T } = useL();
  const [tab, setTab] = useState<Tab>("change");
  const [v, setV] = useState<Record<string, number | undefined>>({ a: 2600, b: 2650, loss: 20, entry: 2650, stop: 2640, exit: 2675 });
  const [side, setSide] = useState<"long" | "short">("long");
  const [fills, setFills] = useState<{ price?: number; size?: number }[]>([
    { price: 2650, size: 1 },
    { price: 2640, size: 2 },
  ]);
  const token = useApp((s) => s.token);
  const saved = useRecords("calculation");
  const { busy, run } = useAction();
  const n = (k: string, a: string, e: string) => (
    <Field label={L(a, e)}>
      <NumInput value={v[k]} onChange={(x) => setV({ ...v, [k]: x })} />
    </Field>
  );
  let r: CalcResult | undefined;
  let unit = "%";
  if (tab === "change" && v.a !== undefined && v.b !== undefined) r = percentChange(v.a, v.b);
  if (tab === "recovery" && v.loss !== undefined) r = recoveryPercent(v.loss);
  if (tab === "average") {
    unit = "";
    const f = fills.filter((x): x is { price: number; size: number } => !!x.price && !!x.size);
    r = f.length ? averagePrice(f) : undefined;
  }
  if (tab === "r" && v.entry && v.stop && v.exit) {
    unit = "R";
    const ok = (v.entry - v.stop) * (side === "long" ? 1 : -1) > 0;
    if (ok) {
      const x = realizedR(v.entry, v.stop, v.exit, side);
      const risk = Math.abs(v.entry - v.stop);
      r = {
        value: x,
        steps: [
          { ar: `المخاطرة = |${v.entry} − ${v.stop}| = ${+risk.toFixed(6)}`, en: `Risk = |${v.entry} − ${v.stop}| = ${+risk.toFixed(6)}` },
          { ar: `R = حركة السعر باتجاه الصفقة ÷ المخاطرة = ${x}`, en: `R = move in the trade's direction ÷ risk = ${x}` },
        ],
      };
    }
  }
  return (
    <Card title={L("حسابات المتداول", "Trader's sums")} icon="scale">
      <Segments
        label={L("الحساب", "Calculation")}
        value={tab}
        onChange={setTab}
        items={[
          { id: "change", label: L("التغير %", "Change %") },
          { id: "recovery", label: L("التعويض", "Recovery") },
          { id: "r", label: "R" },
          { id: "average", label: L("متوسط السعر", "Average price") },
        ]}
      />
      <div className="mt-4 grid grid-cols-2 gap-3">
        {tab === "change" && [n("a", "من", "From"), n("b", "إلى", "To")].map((x, i) => <div key={i}>{x}</div>)}
        {tab === "recovery" && n("loss", "الخسارة من الرصيد %", "Loss of the balance %")}
        {tab === "r" && (
          <>
            <Field label={L("الاتجاه", "Direction")}>
              <select className="input" value={side} onChange={(e) => setSide(e.target.value as "long" | "short")}>
                <option value="long">{L("شراء", "Long")}</option>
                <option value="short">{L("بيع", "Short")}</option>
              </select>
            </Field>
            {n("entry", "الدخول", "Entry")}
            {n("stop", "الوقف", "Stop")}
            {n("exit", "الخروج", "Exit")}
          </>
        )}
        {tab === "average" && (
          <div className="col-span-2 space-y-2">
            {fills.map((f, i) => (
              <div key={i} className="flex items-center gap-2">
                <NumInput
                  value={f.price}
                  placeholder={L("السعر", "Price")}
                  aria-label={L("السعر", "Price")}
                  onChange={(price) => setFills(fills.map((x, k) => (k === i ? { ...x, price } : x)))}
                />
                <NumInput
                  value={f.size}
                  placeholder={L("الحجم", "Size")}
                  aria-label={L("الحجم", "Size")}
                  onChange={(size) => setFills(fills.map((x, k) => (k === i ? { ...x, size } : x)))}
                />
                <IconBtn icon="close" label={L("إزالة", "Remove")} onClick={() => setFills(fills.filter((_, k) => k !== i))} />
              </div>
            ))}
            <button className="btn-ghost" onClick={() => setFills([...fills, {}])}>
              <Icon name="plus" size={14} />
              {L("أضف تنفيذًا", "Add a fill")}
            </button>
          </div>
        )}
      </div>
      {r ? (
        <div className="matte mt-4 p-3">
          <p className="num text-2xl font-semibold text-accent-ink">
            {r.value}
            {unit}
          </p>
          <ol className="mt-1.5 space-y-0.5 text-xs text-ink-2">
            {r.steps.map((s, i) => (
              <li key={i}>{T(s)}</li>
            ))}
          </ol>
          <div className="mt-2 flex gap-2">
            <button
              className="btn-ghost"
              onClick={() => void navigator.clipboard?.writeText(String(r.value)).then(() => toast(L("نُسخ", "Copied"), "up"))}
            >
              <Icon name="copy" size={14} />
              {L("نسخ", "Copy")}
            </button>
            {token && (
              <button
                className="btn-ghost"
                disabled={busy}
                onClick={() =>
                  void run(
                    () =>
                      saved.save({
                        kind: "general",
                        title: `${tab}: ${r.value}${unit}`,
                        input: { ...v, side, fills, tab },
                        result: { value: r.value, unit },
                        links: [],
                      }),
                    L("حُفظ", "Saved"),
                  )
                }
              >
                {L("حفظ", "Save")}
              </button>
            )}
          </div>
        </div>
      ) : (
        <Note className="mt-4" tone="warn">
          {L("أدخل أرقامًا صحيحة ليظهر الناتج.", "Enter valid numbers to see a result.")}
        </Note>
      )}
      {saved.items.filter((x) => x.data.kind === "general").length > 0 && (
        <ul className="mt-4 divide-y divide-hair border-t border-hair text-sm">
          {saved.items
            .filter((x) => x.data.kind === "general")
            .slice(0, 6)
            .map((x) => (
              <li key={x.id} className="flex items-center justify-between py-1.5">
                <span className="num">{x.data.title}</span>
                <IconBtn icon="trash" label={L("حذف", "Delete")} onClick={() => void run(() => saved.remove(x.id))} />
              </li>
            ))}
        </ul>
      )}
    </Card>
  );
}
export function CalculatorView() {
  const { L } = useL();
  return (
    <>
      <PageHead
        icon="tools"
        title={L("الحاسبة العامة", "Calculator")}
        sub={L("التغير والتعويض وR ومتوسط السعر، مع خطوات الحساب.", "Change, recovery, R and average price, with the working shown.")}
      />
      <div className="grid gap-4 lg:grid-cols-2">
        <Trading />
        <Pad />
      </div>
    </>
  );
}
export const ZONES = [
  "UTC",
  "Asia/Jerusalem",
  "Asia/Amman",
  "Asia/Beirut",
  "Asia/Riyadh",
  "Asia/Dubai",
  "Africa/Cairo",
  "Asia/Baghdad",
  "Africa/Casablanca",
  "Africa/Algiers",
  "Africa/Tunis",
  "Europe/Istanbul",
  "Europe/London",
  "Europe/Berlin",
  "America/New_York",
  "America/Chicago",
  "America/Los_Angeles",
  "Asia/Tokyo",
  "Asia/Singapore",
  "Asia/Hong_Kong",
  "Australia/Sydney",
];
export const allZones = (): string[] => {
  const f = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf;
  return f ? ["UTC", ...f("timeZone").filter((z) => z !== "UTC")] : ZONES;
};
export function ZoneSelect({ value, onChange, empty }: { value: string; onChange: (z: string) => void; empty?: string }) {
  const all = useMemo(allZones, []);
  return (
    <select className="input" dir="ltr" value={value} onChange={(e) => onChange(e.target.value)}>
      {empty && <option value="">{empty}</option>}
      {[...new Set([value, ...ZONES, ...all])].filter(Boolean).map((z) => (
        <option key={z}>{z}</option>
      ))}
    </select>
  );
}
export function ConverterView() {
  const { L, T } = useL();
  const d = useDates();
  const mounted = useMounted();
  const mine = zoneOf(useApp());
  const [from, setFrom] = useState("");
  const [at, setAt] = useState("");
  const [to, setTo] = useState<string[]>(["UTC", "Europe/London", "America/New_York", "Asia/Tokyo"]);
  const [more, setMore] = useState("");
  if (!mounted) return <Loading />;
  const src = from && isTimeZone(from) ? from : mine;
  const w = wallClock(Date.now(), src);
  const p = (n: number) => String(n).padStart(2, "0");
  const val = at || `${w.year}-${p(w.month)}-${p(w.day)}T${p(w.hour)}:${p(w.minute)}`;
  const [y, mo, da, h, mi] = val.split(/[-T:]/).map(Number) as [number, number, number, number, number];
  const r = convertTime({ year: y, month: mo, day: da, hour: h, minute: mi }, src, [...new Set([mine, ...to])]);
  return (
    <>
      <PageHead
        icon="clock"
        title={L("محول الوقت", "Time converter")}
        sub={L(
          "يحسب الفرق حسب التاريخ الذي تختاره، فيراعي التوقيت الصيفي في كل بلد.",
          "Works out the difference for the date you pick, so summer time is right in every country.",
        )}
      />
      <div className="grid gap-4 lg:grid-cols-[360px_1fr]">
        <Card title={L("الوقت الأصلي", "Original time")} icon="calendar">
          <div className="space-y-3">
            <Field label={L("التاريخ والساعة", "Date and time")}>
              <input className="input" type="datetime-local" value={val} onChange={(e) => setAt(e.target.value)} />
            </Field>
            <Field label={L("في منطقة", "In")}>
              <ZoneSelect value={src} onChange={setFrom} />
            </Field>
            <Field label={L("أضف منطقة للمقارنة", "Add a zone")}>
              <ZoneSelect value={more} empty="—" onChange={(z) => (z && !to.includes(z) && setTo([...to, z]), setMore(""))} />
            </Field>
            <Checks
              options={FX_SESSIONS.map((s) => ({ id: s.tz, label: T(s.name) }))}
              value={to.filter((z) => FX_SESSIONS.some((s) => s.tz === z))}
              onChange={(v) => setTo([...to.filter((z) => !FX_SESSIONS.some((s) => s.tz === z)), ...v])}
            />
          </div>
        </Card>
        <Card title={L("في المناطق الأخرى", "Elsewhere")} icon="clock">
          <ul className="grid gap-3 sm:grid-cols-2">
            {r.rows.map((x) => (
              <li key={x.tz} className="raised flex items-center justify-between gap-3 p-3">
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold" dir="ltr">
                    {x.tz.replace(/_/g, " ")}
                  </span>
                  <span className="num text-xs text-ink-3">{offsetText(x.offset)}</span>
                </span>
                <span className="text-end">
                  <span className="num block text-xl font-semibold">
                    {p(x.wall.hour)}:{p(x.wall.minute)}
                  </span>
                  <span className="text-xs text-ink-3">
                    {d.plain(`${x.wall.year}-${p(x.wall.month)}-${p(x.wall.day)}`)}{" "}
                    {x.dayShift ? (x.dayShift > 0 ? L("(اليوم التالي)", "(next day)") : L("(اليوم السابق)", "(day before)")) : ""}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </>
  );
}
