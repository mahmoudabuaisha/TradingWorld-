"use client";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { create } from "zustand";
import { useApp } from "@/store/useApp";
import { errorText } from "@/lib/client";
import { useMounted } from "@/hooks/useApi";
import { Icon, type IconName } from "../Icon";

export type Tone = "up" | "down" | "gold" | "warn";
export type Bi = { ar: string; en: string };

/** Text in the page's language. `L(ar, en)` for words in the code, `T({ar,en})` for words that come as data. */
export function useL() {
  const locale = useApp((s) => s.locale);
  const ar = locale === "ar";
  return {
    ar,
    locale,
    L: (a: string, e: string) => (ar ? a : e),
    T: (b?: Partial<Bi> | null) => (b ? (ar ? b.ar || b.en : b.en || b.ar) || "" : ""),
  };
}

// ── toasts
interface Toast {
  id: number;
  tone?: Tone;
  text: string;
}
const useToasts = create<{ list: Toast[] }>()(() => ({ list: [] }));
let n = 0;
export function toast(text: string, tone?: Tone) {
  const id = ++n;
  useToasts.setState((s) => ({ list: [...s.list.slice(-3), { id, tone, text }] }));
  setTimeout(() => useToasts.setState((s) => ({ list: s.list.filter((t) => t.id !== id) })), tone === "down" ? 7000 : 4000);
}
const TONE_ICON: Record<Tone, IconName> = { up: "check", down: "warning", warn: "warning", gold: "info" };
export function Toasts() {
  const list = useToasts((s) => s.list);
  return (
    <div
      className="pointer-events-none fixed inset-x-3 bottom-20 z-[70] flex flex-col items-center gap-2 md:bottom-6"
      role="status"
      aria-live="polite"
    >
      {list.map((t) => (
        <div key={t.id} className="page-in pointer-events-auto max-w-md rounded-lg bg-float shadow-sheet">
          <div className="note-box" data-tone={t.tone}>
            <Icon name={t.tone ? TONE_ICON[t.tone] : "info"} size={18} />
            <span>{t.text}</span>
          </div>
        </div>
      ))}
    </div>
  );
}
/** Runs an action once at a time, says what went wrong in words, and says when it worked. */
export function useAction() {
  const { ar } = useL();
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const run = async <R,>(f: () => Promise<R>, done?: string): Promise<R | undefined> => {
    if (lock.current) return undefined;
    lock.current = true;
    setBusy(true);
    try {
      const r = await f();
      if (done) toast(done, "up");
      return r;
    } catch (e) {
      toast(errorText(e, ar), "down");
      return undefined;
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };
  return { busy, run };
}

// ── page parts
/** One line: what the page is, what state its data is in, and the page's own action. */
export function PageHead({
  title,
  sub,
  status,
  actions,
}: {
  title: ReactNode;
  sub?: string;
  /** the state of the data: demo, delayed, closed */
  status?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
      <div className="flex min-w-0 flex-wrap items-baseline gap-x-4 gap-y-1">
        <h1 className="text-xl font-semibold leading-8">{title}</h1>
        {status}
        {sub && <p className="max-w-[80ch] text-sm text-ink-2">{sub}</p>}
      </div>
      {actions && <div className="no-print flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
/** A section of the page: a line above it and its title. `panel` puts it on a surface: for the one thing being worked on. */
export function Card({
  title,
  actions,
  children,
  className = "",
  pad = true,
  panel,
  id,
}: {
  title?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  pad?: boolean;
  panel?: boolean;
  id?: string;
}) {
  const head = (title || actions) && (
    <div className="plain-head">
      <h2 className="text-base font-semibold">{title}</h2>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
  return (
    <section id={id} className={`min-w-0 ${panel ? `card ${pad ? "p-4 md:p-5" : ""}` : "plain"} ${className}`}>
      {panel && !pad ? head && <div className="px-4 pt-3">{head}</div> : head}
      {children}
    </section>
  );
}
/** Nothing here yet: what it is, and the way to start. */
/** What a block was waiting for. Given one that failed, `Loading` and `Empty` say so instead of spinning or claiming "nothing". */
type Asked = { error?: unknown; reload?: () => unknown };
export function Empty({ title, text, action, q }: { title: string; text?: string; action?: ReactNode; q?: Asked }) {
  if (q?.error) return <Failed error={q.error} retry={q.reload && (() => void q.reload!())} />;
  return (
    <div className="space-y-1.5 py-2">
      <p className="font-medium">{title}</p>
      {text && <p className="max-w-[60ch] text-sm text-ink-2">{text}</p>}
      {action && <div className="flex flex-wrap gap-2 pt-1.5">{action}</div>}
    </div>
  );
}
/** Invented data says so, once, in the head of its block. */
export function DemoMark() {
  const { L } = useL();
  return (
    <span className="demo-mark">
      <span dir="ltr">DEMO</span>
      <span className="font-normal">{L("بيانات تجريبية", "data")}</span>
    </span>
  );
}
export function Note({ tone, icon, children, className = "" }: { tone?: Tone; icon?: IconName; children: ReactNode; className?: string }) {
  return (
    <div className={`note-box ${className}`} data-tone={tone}>
      <Icon name={icon ?? (tone ? TONE_ICON[tone] : "info")} size={18} />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
export function Loading({ rows = 3, h = 56, q }: { rows?: number; h?: number; q?: Asked }) {
  if (q?.error) return <Failed error={q.error} retry={q.reload && (() => void q.reload!())} />;
  return (
    <div className="space-y-3" aria-busy="true">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="skeleton" style={{ height: h }} />
      ))}
    </div>
  );
}
export function Failed({ error, retry }: { error: unknown; retry?: () => void }) {
  const { ar, L } = useL();
  return (
    <Note tone="down">
      <p>{errorText(error, ar)}</p>
      {retry && (
        <button className="btn-ghost mt-2" onClick={retry}>
          <Icon name="refresh" size={15} />
          {L("إعادة المحاولة", "Try again")}
        </button>
      )}
    </Note>
  );
}
/** The last answer is still on screen but the newest one did not arrive. */
export function Stale({ retry }: { retry?: () => void }) {
  const { L } = useL();
  return (
    <p role="status" className="mb-3 flex flex-wrap items-center gap-2 text-sm text-warn-ink">
      {L("تعذّر التحديث. المعروض آخر قراءة ناجحة.", "Could not refresh. This is the last successful reading.")}
      {retry && (
        <button className="underline underline-offset-4" onClick={retry}>
          {L("إعادة المحاولة", "Try again")}
        </button>
      )}
    </p>
  );
}
/** Loading, failure, or the content: every page shows the same three states. */
export function Async<T>({
  q,
  children,
  rows,
}: {
  q: { data?: T; error?: unknown; loading: boolean; reload?: () => void };
  children: (d: T) => ReactNode;
  rows?: number;
}) {
  if (q.data !== undefined)
    return (
      <>
        {!!q.error && <Stale retry={q.reload} />}
        {children(q.data)}
      </>
    );
  if (q.error) return <Failed error={q.error} retry={q.reload} />;
  return <Loading rows={rows} />;
}
/** Content that belongs to an account. A visitor sees what the section does and how to get in. */
export function Private({ children, why }: { children: ReactNode; why?: string }) {
  const { L } = useL();
  const token = useApp((s) => s.token);
  const mounted = useMounted();
  if (!mounted) return <Loading />;
  if (token) return <>{children}</>;
  return (
    <Card>
      <Empty
        title={L("هذا القسم خاص بحسابك", "This section belongs to your account")}
        text={why ?? L("سجّل الدخول لتحفظ عملك وتجده على كل أجهزتك.", "Sign in to keep your work and find it on every device.")}
        action={
          <Link href="/login" className="btn">
            {L("تسجيل الدخول", "Sign in")}
          </Link>
        }
      />
    </Card>
  );
}
export function Tabs<K extends string>({
  items,
  value,
  onChange,
  label,
}: {
  items: { id: K; label: string; count?: number }[];
  value: K;
  onChange: (k: K) => void;
  label?: string;
}) {
  const refs = useRef<Partial<Record<K, HTMLButtonElement | null>>>({});
  return (
    <div role="tablist" aria-label={label} className="no-print mb-5 flex gap-1 overflow-x-auto border-b border-hair">
      {items.map((t, i) => (
        <button
          key={t.id}
          ref={(el) => {
            refs.current[t.id] = el;
          }}
          role="tab"
          type="button"
          aria-selected={value === t.id}
          tabIndex={value === t.id ? 0 : -1}
          onClick={() => onChange(t.id)}
          onKeyDown={(e) => {
            const step = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
            if (!step) return;
            const d = document.documentElement.dir === "rtl" ? -step : step;
            const next = items[(i + d + items.length) % items.length]!;
            onChange(next.id);
            refs.current[next.id]?.focus();
          }}
          className={`flex min-h-[42px] flex-none items-center gap-2 border-b-2 px-3 text-sm transition ${value === t.id ? "border-accent font-semibold text-accent-ink" : "border-transparent text-ink-2 hover:text-ink"}`}
        >
          {t.label}
          {t.count !== undefined && t.count > 0 && <span className="num text-xs text-ink-3">{t.count}</span>}
        </button>
      ))}
    </div>
  );
}
/** A small set of choices shown at once. */
export function Segments<K extends string>({
  items,
  value,
  onChange,
  label,
}: {
  items: { id: K; label: string }[];
  value: K;
  onChange: (k: K) => void;
  label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex flex-wrap gap-0.5 rounded border border-hair p-0.5">
      {items.map((t) => (
        <button
          key={t.id}
          type="button"
          role="radio"
          aria-checked={value === t.id}
          onClick={() => onChange(t.id)}
          className={`min-h-[30px] rounded-sm px-2.5 text-xs font-medium transition ${value === t.id ? "sel" : "text-ink-2 hover:text-ink"}`}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

// ── dialogs
export function Dialog({
  title,
  onClose,
  children,
  footer,
  wide,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
}) {
  const { L } = useL();
  const ref = useRef<HTMLDivElement>(null);
  const id = useId();
  const mounted = useMounted();
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    if (!mounted) return;
    const back = document.activeElement as HTMLElement | null;
    const box = ref.current;
    (box?.querySelector<HTMLElement>("[data-autofocus],input:not([type=hidden]),select,textarea") ?? box)?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close.current();
      if (e.key !== "Tab" || !box) return;
      const f = [
        ...box.querySelectorAll<HTMLElement>(
          "a[href],button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),[tabindex='0']",
        ),
      ];
      if (!f.length) return;
      const [first, last] = [f[0]!, f[f.length - 1]!];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    box?.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      box?.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
      back?.focus?.();
    };
  }, [mounted]);
  if (!mounted) return null;
  return createPortal(
    <div
      className="fixed inset-0 z-50 grid items-end justify-items-center bg-[var(--scrim)] p-0 sm:items-center sm:p-4"
      role="presentation"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        ref={ref}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={id}
        className={`float page-in flex max-h-[92dvh] w-full flex-col rounded-b-none outline-none sm:rounded-b-lg ${wide ? "sm:max-w-3xl" : "sm:max-w-lg"}`}
      >
        <div className="card-head flex-none">
          <h2 id={id} className="card-title">
            {title}
          </h2>
          <button type="button" className="btn-icon" onClick={onClose} aria-label={L("إغلاق", "Close")}>
            <Icon name="close" size={16} />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-4">{children}</div>
        {footer && <div className="flex flex-none flex-wrap items-center justify-end gap-2 border-t border-hair p-3">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}
interface Ask {
  title: string;
  text?: string;
  yes: string;
  danger?: boolean;
  /** asks for a reason too, and hands it back */
  reason?: string;
  done: (r: string | false) => void;
}
const useAsk = create<{ ask?: Ask }>()(() => ({}));
/** `await confirm(...)`: false, or the reason typed ("yes" when none was asked). */
export const confirm = (a: Omit<Ask, "done">) => new Promise<string | false>((done) => useAsk.setState({ ask: { ...a, done } }));
export function ConfirmHost() {
  const ask = useAsk((s) => s.ask);
  const { L } = useL();
  const [reason, setReason] = useState("");
  useEffect(() => setReason(""), [ask]);
  if (!ask) return null;
  const end = (v: string | false) => {
    useAsk.setState({ ask: undefined });
    ask.done(v);
  };
  return (
    <Dialog
      title={ask.title}
      onClose={() => end(false)}
      footer={
        <>
          <button className="btn-ghost" onClick={() => end(false)}>
            {L("إلغاء", "Cancel")}
          </button>
          <button
            className={ask.danger ? "btn-danger" : "btn"}
            disabled={!!ask.reason && reason.trim().length < 3}
            onClick={() => end(ask.reason ? reason.trim() : "yes")}
          >
            {ask.yes}
          </button>
        </>
      }
    >
      {ask.text && <p className="text-sm text-ink-2">{ask.text}</p>}
      {ask.reason && (
        <label className="mt-3 block">
          <span className="label">{ask.reason}</span>
          <textarea className="input" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} data-autofocus />
        </label>
      )}
    </Dialog>
  );
}

// ── fields
export function Field({
  label,
  hint,
  error,
  children,
  className = "",
}: {
  label: string;
  hint?: string;
  error?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label className={`block min-w-0 ${className}`}>
      <span className="label">{label}</span>
      {children}
      {error ? (
        <span className="mt-1 block text-xs text-down-ink">{error}</span>
      ) : (
        hint && <span className="mt-1 block text-xs text-ink-3">{hint}</span>
      )}
    </label>
  );
}
/** A number the user is still typing stays as they typed it: "1." or an empty box is not turned into 0. */
export function NumInput({
  value,
  onChange,
  min,
  max,
  step,
  ...p
}: {
  value: number | undefined;
  onChange: (v: number | undefined) => void;
  min?: number;
  max?: number;
  step?: number | "any";
  placeholder?: string;
  id?: string;
  disabled?: boolean;
  "aria-label"?: string;
  className?: string;
}) {
  const [raw, setRaw] = useState(value === undefined ? "" : String(value));
  useEffect(() => {
    setRaw((r) => (r !== "" && Number(r) === value ? r : value === undefined ? "" : String(value)));
  }, [value]);
  const v = Number(raw);
  const bad = raw !== "" && (!Number.isFinite(v) || (min !== undefined && v < min) || (max !== undefined && v > max));
  return (
    <input
      {...p}
      type="text"
      inputMode="decimal"
      dir="ltr"
      className={`input num !block ${p.className ?? ""}`}
      aria-invalid={bad || undefined}
      value={raw}
      onChange={(e) => {
        const t = e.target.value.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/٫|,/g, ".");
        if (!/^-?\d*\.?\d*$/.test(t)) return;
        setRaw(t);
        const x = Number(t);
        onChange(t === "" || t === "-" || t === "." || !Number.isFinite(x) ? undefined : x);
      }}
      onKeyDown={(e) => {
        if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
        e.preventDefault();
        const s = typeof step === "number" ? step : 1;
        const x = Number(((Number.isFinite(v) ? v : 0) + (e.key === "ArrowUp" ? s : -s)).toFixed(8));
        onChange(Math.min(max ?? Infinity, Math.max(min ?? -Infinity, x)));
      }}
    />
  );
}
export function Switch({
  on,
  onChange,
  label,
  hint,
  disabled,
  inline,
}: {
  on: boolean;
  onChange: (v: boolean) => void;
  label: string;
  hint?: string;
  disabled?: boolean;
  /** as wide as its label, for a toolbar */
  inline?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      disabled={disabled}
      onClick={() => onChange(!on)}
      className={`flex items-center justify-between gap-3 py-1.5 text-start disabled:opacity-60 ${inline ? "" : "w-full"}`}
    >
      <span className="min-w-0">
        <span className="block text-sm">{label}</span>
        {hint && <span className="block text-xs text-ink-3">{hint}</span>}
      </span>
      <span
        className={`relative h-6 w-11 flex-none rounded-full border transition ${on ? "border-ink bg-ink" : "border-control bg-field"}`}
      >
        <span className={`absolute top-[3px] h-4 w-4 rounded-full transition-all ${on ? "end-[3px] bg-field" : "end-[23px] bg-ink-2"}`} />
      </span>
    </button>
  );
}
export function Checks<K extends string>({
  options,
  value,
  onChange,
}: {
  options: { id: K; label: string }[];
  value: K[];
  onChange: (v: K[]) => void;
}) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map((o) => {
        const on = value.includes(o.id);
        return (
          <button
            key={o.id}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(on ? value.filter((x) => x !== o.id) : [...value, o.id])}
            className={`min-h-[32px] rounded border px-2.5 text-xs transition ${on ? "sel border-transparent" : "border-control text-ink-2 hover:text-ink"}`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
/** One line per item. Enter adds, an empty line disappears. */
export function ListInput({
  value,
  onChange,
  placeholder,
  max = 40,
}: {
  value: string[];
  onChange: (v: string[]) => void;
  placeholder?: string;
  max?: number;
}) {
  const { L } = useL();
  const [draft, setDraft] = useState("");
  const add = () => {
    const t = draft.trim();
    if (t && value.length < max) onChange([...value, t]);
    setDraft("");
  };
  return (
    <div className="space-y-1.5">
      {value.map((v, i) => (
        <div key={i} className="flex items-center gap-1.5">
          <span className="num w-5 flex-none text-center text-xs text-ink-3">{i + 1}</span>
          <input
            className="input"
            value={v}
            onChange={(e) => onChange(value.map((x, k) => (k === i ? e.target.value : x)))}
            onBlur={() => !v.trim() && onChange(value.filter((_, k) => k !== i))}
            aria-label={`${i + 1}`}
          />
          <button
            type="button"
            className="btn-icon"
            aria-label={L("حذف", "Remove")}
            onClick={() => onChange(value.filter((_, k) => k !== i))}
          >
            <Icon name="close" size={14} />
          </button>
        </div>
      ))}
      {value.length < max && (
        <div className="flex items-center gap-1.5">
          <span className="w-5 flex-none" />
          <input
            className="input"
            value={draft}
            placeholder={placeholder ?? L("أضف سطرًا ثم Enter", "Add a line, then Enter")}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={add}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                add();
              }
            }}
          />
          <button type="button" className="btn-icon" aria-label={L("إضافة", "Add")} onClick={add}>
            <Icon name="plus" size={15} />
          </button>
        </div>
      )}
    </div>
  );
}
export function TagsInput({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const { L } = useL();
  const [draft, setDraft] = useState("");
  const add = () => {
    const t = draft.trim().replace(/^#/, "");
    if (t && !value.includes(t) && value.length < 20) onChange([...value, t]);
    setDraft("");
  };
  return (
    <div className="input flex flex-wrap items-center gap-1.5">
      {value.map((t) => (
        <button
          key={t}
          type="button"
          className="chip hover:text-ink"
          onClick={() => onChange(value.filter((x) => x !== t))}
          aria-label={`${L("إزالة", "Remove")} ${t}`}
        >
          {t}
          <Icon name="close" size={11} />
        </button>
      ))}
      <input
        className="min-w-[90px] flex-1 bg-transparent text-sm outline-none"
        value={draft}
        placeholder={L("وسم ثم Enter", "Tag, then Enter")}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={add}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === ",") {
            e.preventDefault();
            add();
          } else if (e.key === "Backspace" && !draft) onChange(value.slice(0, -1));
        }}
      />
    </div>
  );
}

// ── numbers and states
/** The totals of a page as one line of figures. */
export function Stats({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <dl className={`flex flex-wrap gap-x-10 gap-y-3 ${className}`}>{children}</dl>;
}
export function Stat({
  label,
  value,
  sub,
  tone,
  href,
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  tone?: "up" | "down";
  href?: string;
}) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-ink-2">
        {href ? (
          <Link href={href} className="underline-offset-4 hover:underline">
            {label}
          </Link>
        ) : (
          label
        )}
      </dt>
      <dd className={`mt-0.5 text-lg font-semibold leading-7 ${tone === "up" ? "text-up-ink" : tone === "down" ? "text-down-ink" : ""}`}>
        {value}
      </dd>
      {sub && <dd className="text-xs text-ink-3">{sub}</dd>}
    </div>
  );
}
/** Names and values, one pair a line. */
export function Rows({ rows, className = "" }: { rows: [label: ReactNode, value: ReactNode][]; className?: string }) {
  return (
    <dl className={`divide-y divide-hair text-sm ${className}`}>
      {rows.map(([k, v], i) => (
        <div key={i} className="flex items-baseline justify-between gap-4 py-2">
          <dt className="text-ink-2">{k}</dt>
          <dd className="num text-end font-medium">{v ?? "—"}</dd>
        </div>
      ))}
    </dl>
  );
}
export function Bar({ value, label }: { value: number; label?: string }) {
  const { L } = useL();
  const v = Math.max(0, Math.min(100, value));
  return (
    <div
      className="bar"
      role="progressbar"
      aria-valuenow={Math.round(v)}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={label ?? L("التقدم", "Progress")}
    >
      <i style={{ width: `${v}%` }} />
    </div>
  );
}
export function Badge({ tone, children }: { tone?: Tone; children: ReactNode }) {
  return (
    <span className="badge" data-tone={tone}>
      {children}
    </span>
  );
}
export const Num = ({ children, className = "" }: { children: ReactNode; className?: string }) => (
  <span className={`num ${className}`}>{children}</span>
);
export const signTone = (v?: number | null): "up" | "down" | undefined => (v ? (v > 0 ? "up" : "down") : undefined);
export const signClass = (v?: number | null) => (v ? (v > 0 ? "text-up-ink" : "text-down-ink") : "");
export function fmt(v: number | null | undefined, d = 2): string {
  return v === null || v === undefined || !Number.isFinite(v)
    ? "—"
    : v.toLocaleString("en-US", { minimumFractionDigits: Math.min(d, 2), maximumFractionDigits: d });
}
export const signed = (v: number | null | undefined, d = 2) =>
  v === null || v === undefined ? "—" : `${v > 0 ? "+" : v < 0 ? "−" : ""}${fmt(Math.abs(v), d)}`;
export function money(v: number | null | undefined, currency = "USD", sign = false): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  const s = Math.abs(v).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${v < 0 ? "−" : sign && v > 0 ? "+" : ""}${s} ${currency}`;
}
export function useDates() {
  const { ar } = useL();
  const tz = useApp((s) => s.tz) || undefined;
  const h12 = !useApp((s) => s.clock24);
  const loc = ar ? "ar-u-nu-latn-ca-gregory" : "en-GB";
  const f = (ms: number, o: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(loc, { timeZone: tz, hour12: h12, ...o }).format(new Date(ms));
  return {
    date: (ms: number) => f(ms, { day: "numeric", month: "short", year: "numeric" }),
    day: (ms: number) => f(ms, { weekday: "long", day: "numeric", month: "long" }),
    time: (ms: number) => f(ms, { hour: "2-digit", minute: "2-digit" }),
    full: (ms: number) => f(ms, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }),
    /** a YYYY-MM-DD date has no zone of its own */
    plain: (d: string) =>
      new Intl.DateTimeFormat(loc, { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" }).format(
        new Date(`${d}T12:00:00Z`),
      ),
  };
}

/** The little formatting notes and lessons use: headings, lists, bold, links. Built as elements, so text is never HTML. */
export function Prose({ text }: { text: string }) {
  const inline = (s: string) =>
    s.split(/(\*\*[^*]+\*\*|\[[^\]]+\]\(https?:\/\/[^)\s]+\))/g).map((p, i) => {
      if (p.startsWith("**") && p.endsWith("**") && p.length > 4) return <strong key={i}>{p.slice(2, -2)}</strong>;
      const m = /^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/.exec(p);
      return m ? (
        <a key={i} href={m[2]} target="_blank" rel="noopener noreferrer nofollow">
          {m[1]}
        </a>
      ) : (
        p
      );
    });
  const out: ReactNode[] = [];
  let list: string[] = [];
  const flush = () => {
    if (list.length)
      out.push(
        <ul key={`l${out.length}`}>
          {list.map((x, i) => (
            <li key={i}>{inline(x)}</li>
          ))}
        </ul>,
      );
    list = [];
  };
  for (const block of text.split("\n")) {
    const l = block.trim();
    if (/^[-*•] /.test(l)) {
      list.push(l.slice(2));
      continue;
    }
    flush();
    if (!l) continue;
    const h = /^#{1,4} (.*)$/.exec(l);
    out.push(h ? <h3 key={out.length}>{inline(h[1]!)}</h3> : <p key={out.length}>{inline(l)}</p>);
  }
  flush();
  return <div className="prose-tw">{out}</div>;
}
/** Up or down by arrow, sign and colour together. */
export function Delta({
  diff,
  pct,
  digits,
  short,
  wait,
}: {
  diff?: number | null;
  pct?: number | null;
  digits: number;
  short?: boolean;
  wait?: boolean;
}) {
  const { L } = useL();
  if (wait) return <span className="text-ink-2">—</span>;
  if (diff === undefined || diff === null || pct === undefined || pct === null)
    return <span className="text-ink-2">{L("التغير غير متاح", "Change unavailable")}</span>;
  return (
    <span className={`num whitespace-nowrap ${signClass(diff)}`}>
      {diff > 0 ? "▲ " : diff < 0 ? "▼ " : ""}
      {short ? `${signed(pct, 2)}%` : `${signed(diff, digits)} (${signed(pct, 2)}%)`}
    </span>
  );
}
