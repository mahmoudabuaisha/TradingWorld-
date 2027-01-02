"use client";
import { useMemo, useState, type ReactNode } from "react";
import { DEFAULT_INSTRUMENTS, recordSchemas, TIMEFRAMES, type RecordData, type RecordKind, type Timeframe } from "@tradingworld/shared";
import type { Rec } from "@/hooks/useRecords";
import { Checks, Dialog, Field, ListInput, NumInput, Switch, TagsInput, useAction, useL } from "./kit";

export type Words = [ar: string, en: string];
export type FieldDef = {
  name: string;
  label: Words;
  hint?: Words;
  half?: boolean;
  /** draw only when this says so */
  when?: (d: Record<string, unknown>) => boolean;
} & (
  | { type: "text" | "area" | "list" | "tags" | "date" | "time" | "symbol" | "timeframe" | "timeframes" | "symbols" | "switch" }
  | { type: "number"; min?: number; max?: number; step?: number }
  | { type: "select"; options: [string, ...Words][]; optional?: boolean }
  | { type: "checks"; options: [string, ...Words][] }
  | { type: "custom"; render: (value: unknown, set: (v: unknown) => void, data: Record<string, unknown>) => ReactNode }
  | { type: "heading" }
);
const read = (o: Record<string, unknown>, path: string): unknown =>
  path.split(".").reduce<unknown>((v, k) => (v as Record<string, unknown> | undefined)?.[k], o);
function write(o: Record<string, unknown>, path: string, v: unknown): Record<string, unknown> {
  const [k, ...rest] = path.split(".") as [string, ...string[]];
  return { ...o, [k]: rest.length ? write((o[k] as Record<string, unknown>) ?? {}, rest.join("."), v) : v };
}
export const tfOptions = TIMEFRAMES.map((t) => ({ id: t as Timeframe, label: t }));
export function SymbolSelect({
  value,
  onChange,
  optional,
  none = "—",
  id,
  label,
}: {
  value: string;
  onChange: (s: string) => void;
  optional?: boolean;
  /** what an empty choice means here, e.g. "All instruments" */
  none?: string;
  id?: string;
  label?: string;
}) {
  const { ar } = useL();
  return (
    <select id={id} className="input" aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
      {optional && <option value="">{none}</option>}
      {DEFAULT_INSTRUMENTS.map((i) => (
        <option key={i.symbol} value={i.symbol}>
          {i.symbol} {ar ? i.nameAr : i.name}
        </option>
      ))}
    </select>
  );
}
export function TimeframeSelect({
  value,
  onChange,
  optional,
  label,
}: {
  value: string;
  onChange: (t: Timeframe) => void;
  optional?: boolean;
  label?: string;
}) {
  return (
    <select className="input" aria-label={label} value={value} onChange={(e) => onChange(e.target.value as Timeframe)}>
      {optional && <option value="">—</option>}
      {TIMEFRAMES.map((t) => (
        <option key={t}>{t}</option>
      ))}
    </select>
  );
}
export function Fields({
  defs,
  data,
  onChange,
  errors,
}: {
  defs: FieldDef[];
  data: Record<string, unknown>;
  onChange: (d: Record<string, unknown>) => void;
  errors?: Record<string, string>;
}) {
  const { L } = useL();
  return (
    <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
      {defs.map((f) => {
        if (f.when && !f.when(data)) return null;
        if (f.type === "heading")
          return (
            <h3 key={f.name} className="mt-2 border-b border-hair pb-1 text-sm font-semibold text-ink sm:col-span-2">
              {L(...f.label)}
            </h3>
          );
        const v = read(data, f.name);
        const set = (x: unknown) => onChange(write(data, f.name, x));
        const cls = f.half ? "" : "sm:col-span-2";
        const group = (el: ReactNode) => (
          <div key={f.name} className={`min-w-0 ${cls}`} role="group" aria-label={L(...f.label)}>
            <span className="label">{L(...f.label)}</span>
            {el}
            {errors?.[f.name] ? (
              <span className="mt-1 block text-xs text-down-ink">{errors[f.name]}</span>
            ) : (
              f.hint && <span className="mt-1 block text-xs text-ink-3">{L(...f.hint)}</span>
            )}
          </div>
        );
        const field = (el: ReactNode) => (
          <Field key={f.name} label={L(...f.label)} hint={f.hint && L(...f.hint)} error={errors?.[f.name]} className={cls}>
            {el}
          </Field>
        );
        switch (f.type) {
          case "area":
            return field(<textarea className="input" rows={3} value={(v as string) ?? ""} onChange={(e) => set(e.target.value)} />);
          case "number":
            return field(<NumInput value={v as number | undefined} onChange={set} min={f.min} max={f.max} step={f.step} />);
          case "select":
            return field(
              <select className="input" value={(v as string) ?? ""} onChange={(e) => set(e.target.value || undefined)}>
                {(f.optional || v === undefined) && <option value="">—</option>}
                {f.options.map(([id, ...w]) => (
                  <option key={id} value={id}>
                    {L(...w)}
                  </option>
                ))}
              </select>,
            );
          case "symbol":
            return field(<SymbolSelect value={(v as string) ?? ""} onChange={(s) => set(s || undefined)} optional />);
          case "timeframe":
            return field(<TimeframeSelect value={(v as string) ?? ""} onChange={(s) => set(s || undefined)} optional />);
          case "timeframes":
            return group(<Checks options={tfOptions} value={(v as Timeframe[]) ?? []} onChange={set} />);
          case "symbols":
            return group(
              <Checks
                options={DEFAULT_INSTRUMENTS.map((i) => ({ id: i.symbol, label: i.symbol }))}
                value={(v as string[]) ?? []}
                onChange={set}
              />,
            );
          case "checks":
            return group(
              <Checks options={f.options.map(([id, ...w]) => ({ id, label: L(...w) }))} value={(v as string[]) ?? []} onChange={set} />,
            );
          case "list":
            return group(<ListInput value={(v as string[]) ?? []} onChange={set} />);
          case "tags":
            return group(<TagsInput value={(v as string[]) ?? []} onChange={set} />);
          case "switch":
            return (
              <div key={f.name} className={cls}>
                <Switch on={!!v} onChange={set} label={L(...f.label)} hint={f.hint && L(...f.hint)} />
              </div>
            );
          case "custom":
            return group(f.render(v, set, data));
          default:
            return field(
              <input
                className="input"
                type={f.type === "text" ? "text" : f.type}
                value={(v as string) ?? ""}
                onChange={(e) => set(e.target.value)}
              />,
            );
        }
      })}
    </div>
  );
}
/** The one editor for every kind of saved item: the same schema the server checks tells the form what is missing. */
export function RecordDialog<K extends RecordKind>({
  kind,
  title,
  defs,
  initial,
  record,
  save,
  onClose,
  onSaved,
  children,
}: {
  kind: K;
  title: string;
  defs: FieldDef[];
  initial: Partial<RecordData<K>>;
  record?: Rec<K>;
  save: (d: RecordData<K>, cur?: { id: string; version: number }) => Promise<Rec<K>>;
  onClose: () => void;
  onSaved?: (r: Rec<K>) => void;
  children?: ReactNode;
}) {
  const { L } = useL();
  const start = useMemo(() => (record?.data ?? initial) as Record<string, unknown>, [record, initial]);
  const [data, setData] = useState(start);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const { busy, run } = useAction();
  const submit = async () => {
    const clean = JSON.parse(JSON.stringify(data, (_k, v: unknown) => (v === null ? undefined : v))) as Record<string, unknown>;
    const r = recordSchemas[kind].safeParse(clean);
    if (!r.success) {
      const e: Record<string, string> = {};
      for (const i of r.error.issues) {
        const p = i.path.join(".");
        const f = defs.find((x) => p === x.name || p.startsWith(`${x.name}.`));
        e[f?.name ?? p] =
          i.code === "too_small" || i.message === "Required"
            ? L("هذا الحقل مطلوب", "This field is required")
            : L("قيمة غير صحيحة", "This value is not valid");
      }
      setErrors(e);
      const missing = defs.filter((f) => e[f.name]).map((f) => L(...f.label));
      if (!missing.length) await run(() => Promise.reject(new Error("VALIDATION")));
      return;
    }
    setErrors({});
    const rec = await run(() => save(r.data as RecordData<K>, record), L("حُفظ", "Saved"));
    if (rec) {
      onSaved?.(rec);
      onClose();
    }
  };
  return (
    <Dialog
      title={title}
      wide
      onClose={onClose}
      footer={
        <>
          {Object.keys(errors).length > 0 && (
            <span className="me-auto text-xs text-down-ink">{L("راجع الحقول المعلّمة.", "Check the marked fields.")}</span>
          )}
          <button className="btn-ghost" onClick={onClose}>
            {L("إلغاء", "Cancel")}
          </button>
          <button className="btn" disabled={busy} onClick={() => void submit()}>
            {L("حفظ", "Save")}
          </button>
        </>
      }
    >
      <Fields defs={defs} data={data} onChange={setData} errors={errors} />
      {children}
    </Dialog>
  );
}
