"use client";
import { useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { RECORD_META, type RecordData, type RecordKind, type RecordLink } from "@tradingworld/shared";
import { get } from "@/lib/client";
import { useApi } from "@/hooks/useApi";
import { useRecords, type Rec } from "@/hooks/useRecords";
import { Icon, type IconName } from "../Icon";
import { Async, confirm, Dialog, Empty, Failed, Loading, useAction, useDates, useL } from "../ui/kit";

export const labelOf = (kind: RecordKind, d: Record<string, unknown>) => String(d[RECORD_META[kind].label ?? "title"] ?? "");

/** The list side of a section: search, count, "new", and the four states a list can be in. */
export function RecordList<K extends RecordKind>({
  q,
  find,
  render,
  empty,
  filter,
  grid = "grid gap-3 md:grid-cols-2 xl:grid-cols-3",
  toolbar,
}: {
  q: ReturnType<typeof useRecords<K>>;
  find: (d: RecordData<K>) => string;
  render: (r: Rec<K>) => ReactNode;
  empty: ReactNode;
  filter?: (r: Rec<K>) => boolean;
  grid?: string;
  toolbar?: ReactNode;
}) {
  const { L } = useL();
  const [text, setText] = useState("");
  const list = useMemo(
    () => q.items.filter((r) => (!filter || filter(r)) && (!text.trim() || find(r.data).toLowerCase().includes(text.trim().toLowerCase()))),
    [q.items, text, filter, find],
  );
  if (q.loading && !q.items.length) return <Loading />;
  if (q.error) return <Failed error={q.error} retry={() => void q.reload()} />;
  return (
    <>
      {(q.items.length > 0 || toolbar) && (
        <div className="no-print mb-3 flex flex-wrap items-center gap-2">
          <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
            <Icon name="search" size={15} className="pointer-events-none absolute start-3 top-3 text-ink-3" />
            <input
              className="input ps-9"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={L("بحث في القائمة", "Search this list")}
              aria-label={L("بحث في القائمة", "Search this list")}
            />
          </div>
          {toolbar}
          <span className="text-xs text-ink-3">
            <span className="num">{list.length}</span> {L("من", "of")} <span className="num">{q.items.length}</span>
          </span>
        </div>
      )}
      {!q.items.length ? (
        empty
      ) : !list.length ? (
        <Empty title={L("لا نتائج بهذا البحث", "Nothing matches")} />
      ) : (
        <div className={grid}>
          {list.map((r) => (
            <div key={r.id} className="min-w-0">
              {render(r)}
            </div>
          ))}
        </div>
      )}
    </>
  );
}
export function useRemove<K extends RecordKind>(kind: K, q: ReturnType<typeof useRecords<K>>) {
  const { L, T } = useL();
  const { run } = useAction();
  return async (r: Rec<K>) => {
    const ok = await confirm({
      title: L("حذف هذا العنصر؟", "Delete this item?"),
      text: `${T(RECORD_META[kind].title)}: ${labelOf(kind, r.data) || "—"}. ${L("لا يمكن التراجع عن الحذف.", "This can't be undone.")}`,
      yes: L("حذف", "Delete"),
      danger: true,
    });
    return ok ? run(() => q.remove(r.id).then(() => true), L("حُذف", "Deleted")) : undefined;
  };
}
/** Every saved version, what changed in it, and a way back that is itself a new version. */
export function Versions<K extends RecordKind>({
  kind,
  record,
  save,
  onClose,
}: {
  kind: K;
  record: Rec<K>;
  save: (d: RecordData<K>, cur: { id: string; version: number }) => Promise<Rec<K>>;
  onClose: () => void;
}) {
  const { L } = useL();
  const d = useDates();
  const { busy, run } = useAction();
  const q = useApi<{ versions: { version: number; at: number; data: RecordData<K> }[] }>(`/records/${kind}/${record.id}/versions`);
  return (
    <Dialog title={L("سجل الإصدارات", "Version history")} wide onClose={onClose}>
      <Async q={q}>
        {({ versions }) => {
          const all = [...versions].sort((a, b) => b.version - a.version);
          return (
            <ol className="space-y-2.5">
              {all.map((v, i) => {
                const prev = all[i + 1]?.data as Record<string, unknown> | undefined;
                const now = v.data as Record<string, unknown>;
                const diff = prev
                  ? [...new Set([...Object.keys(now), ...Object.keys(prev)])].filter(
                      (k) => JSON.stringify(now[k]) !== JSON.stringify(prev[k]),
                    )
                  : [];
                return (
                  <li key={v.version} className="py-3 border-b border-hair">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold">
                        {L("الإصدار", "Version")} <span className="num">{v.version}</span>
                        <span className="ms-2 text-xs font-normal text-ink-3">{d.full(v.at)}</span>
                      </span>
                      {v.version === record.version ? (
                        <span className="badge" data-tone="gold">
                          {L("الحالي", "Current")}
                        </span>
                      ) : (
                        <button
                          className="btn-ghost"
                          disabled={busy}
                          onClick={() =>
                            void run(() => save(v.data, record), L("أُنشئ إصدار جديد من هذه النسخة", "Saved as a new version")).then(
                              (r) => r && onClose(),
                            )
                          }
                        >
                          {L("استرجاع", "Restore")}
                        </button>
                      )}
                    </div>
                    {prev ? (
                      <dl className="mt-2 space-y-1 text-xs">
                        {diff.slice(0, 12).map((k) => (
                          <div key={k} className="grid grid-cols-[90px_1fr] gap-2">
                            <dt className="text-ink-3">{k}</dt>
                            <dd className="min-w-0 break-words">
                              <span className="text-down-ink line-through">{JSON.stringify(prev[k])?.slice(0, 220) ?? "—"}</span>
                              <br />
                              <span className="text-up-ink">{JSON.stringify(now[k])?.slice(0, 220) ?? "—"}</span>
                            </dd>
                          </div>
                        ))}
                      </dl>
                    ) : (
                      <p className="mt-1 text-xs text-ink-3">{L("أول نسخة محفوظة", "First saved version")}</p>
                    )}
                  </li>
                );
              })}
            </ol>
          );
        }}
      </Async>
    </Dialog>
  );
}
export function RecordSelect<K extends RecordKind>({
  kind,
  value,
  onChange,
  label,
}: {
  kind: K;
  value?: string;
  onChange: (id: string | undefined, r?: Rec<K>) => void;
  label?: string;
}) {
  const { L } = useL();
  const { items, error } = useRecords(kind);
  return (
    <select
      className="input"
      aria-label={label}
      value={value ?? ""}
      onChange={(e) =>
        onChange(
          e.target.value || undefined,
          items.find((x) => x.id === e.target.value),
        )
      }
    >
      <option value="">
        {items.length
          ? "—"
          : error
            ? L("تعذّر تحميل المحفوظ", "Could not load your saved items")
            : L("لا يوجد عناصر محفوظة بعد", "Nothing saved yet")}
      </option>
      {items.map((r) => (
        <option key={r.id} value={r.id}>
          {labelOf(kind, r.data) || r.id.slice(0, 8)} · v{r.version}
        </option>
      ))}
    </select>
  );
}
const ROUTE: Record<RecordLink["type"], [string, IconName]> = {
  trade: ["/journal?id=", "journal"],
  strategy: ["/strategies?id=", "layers"],
  setup: ["/setups?id=", "target"],
  scenario: ["/scenarios?id=", "trend"],
  snapshot: ["/snapshots?id=", "camera"],
  analysis: ["/snapshots?tab=analysis&id=", "analysis"],
  note: ["/notes?id=", "edit"],
  lesson: ["/journal/lessons?id=", "learn"],
  goal: ["/goals?id=", "target"],
  task: ["/routine?id=", "calendar"],
  backtest: ["/lab/strategy?id=", "lab"],
  symbol: ["/chart?symbol=", "markets"],
  content: ["/academy?id=", "cap"],
  room: ["/community/rooms?id=", "chat"],
  demo: ["/journal/tracker?account=", "briefcase"],
  replay: ["/lab/replay?id=", "history"],
};
export function LinkChips({ links }: { links: RecordLink[] }) {
  if (!links.length) return null;
  return (
    <div className="flex flex-wrap gap-1.5">
      {links.map((l) => (
        <Link key={`${l.type}${l.id}`} href={`${ROUTE[l.type][0]}${l.id}`} className="chip hover:text-ink">
          <Icon name={ROUTE[l.type][1]} size={12} />
          {l.label || l.id.slice(0, 10)}
        </Link>
      ))}
    </div>
  );
}
const LINKABLE: [RecordLink["type"], string, string][] = [
  ["trade", "صفقة", "Trade"],
  ["strategy", "استراتيجية", "Strategy"],
  ["setup", "نموذج", "Setup"],
  ["scenario", "سيناريو", "Scenario"],
  ["analysis", "تحليل", "Analysis"],
  ["snapshot", "لقطة", "Snapshot"],
  ["note", "ملاحظة", "Note"],
  ["lesson", "درس", "Lesson"],
  ["goal", "هدف", "Goal"],
  ["symbol", "أصل", "Instrument"],
];
/** Ties an item to any other section. The other side finds it by the same link. */
export function LinksInput({ value, onChange }: { value: RecordLink[]; onChange: (v: RecordLink[]) => void }) {
  const { L } = useL();
  const [type, setType] = useState<RecordLink["type"]>("trade");
  const [options, setOptions] = useState<{ id: string; label: string }[]>();
  const { run } = useAction();
  const load = async (t: RecordLink["type"]) => {
    setType(t);
    setOptions(undefined);
    if (t === "symbol") {
      const { DEFAULT_INSTRUMENTS } = await import("@tradingworld/shared");
      setOptions(DEFAULT_INSTRUMENTS.map((i) => ({ id: i.symbol, label: i.symbol })));
    } else if (t === "trade") {
      const r = await run(() =>
        get<{ trades: { id: string; symbol: string; direction: string; openedAt: number }[] }>("/journal?mode=all"),
      );
      setOptions(
        r?.trades.map((x) => ({
          id: x.id,
          label: `${x.symbol} ${x.direction === "long" ? L("شراء", "long") : L("بيع", "short")} ${new Date(x.openedAt * 1000).toISOString().slice(0, 10)}`,
        })) ?? [],
      );
    } else {
      const r = await run(() => get<{ records: Rec<RecordKind>[] }>(`/records/${t}`));
      setOptions(
        r?.records.map((x) => ({ id: x.id, label: labelOf(t as RecordKind, x.data as Record<string, unknown>) || x.id.slice(0, 8) })) ?? [],
      );
    }
  };
  return (
    <div className="space-y-2">
      {value.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {value.map((l) => (
            <button
              type="button"
              key={`${l.type}${l.id}`}
              className="chip hover:text-ink"
              onClick={() => onChange(value.filter((x) => x !== l))}
            >
              <Icon name={ROUTE[l.type][1]} size={12} />
              {l.label || l.id.slice(0, 10)}
              <Icon name="close" size={11} />
            </button>
          ))}
        </div>
      )}
      <div className="grid grid-cols-[130px_1fr] gap-2">
        <select
          className="input"
          value={type}
          onChange={(e) => void load(e.target.value as RecordLink["type"])}
          onFocus={() => !options && void load(type)}
          aria-label={L("نوع الربط", "Link type")}
        >
          {LINKABLE.map(([id, a, e]) => (
            <option key={id} value={id}>
              {L(a, e)}
            </option>
          ))}
        </select>
        <select
          className="input"
          value=""
          aria-label={L("العنصر", "Item")}
          onFocus={() => !options && void load(type)}
          onChange={(e) => {
            const o = options?.find((x) => x.id === e.target.value);
            if (o && !value.some((l) => l.id === o.id && l.type === type))
              onChange([...value, { type, id: o.id, label: o.label.slice(0, 160) }]);
          }}
        >
          <option value="">
            {options && !options.length ? L("لا عناصر", "Nothing here") : L("اختر عنصرًا لربطه", "Choose an item to link")}
          </option>
          {options?.map((o) => (
            <option key={o.id} value={o.id}>
              {o.label}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}
export const linksField = {
  name: "links",
  label: ["مرتبط بـ", "Linked to"] as [string, string],
  type: "custom" as const,
  render: (v: unknown, set: (x: unknown) => void) => <LinksInput value={(v as RecordLink[]) ?? []} onChange={set} />,
};
export function Actions({ children }: { children: ReactNode }) {
  return <div className="no-print flex flex-wrap items-center gap-1.5">{children}</div>;
}
export function IconBtn({ icon, label, onClick, on }: { icon: IconName; label: string; onClick: () => void; on?: boolean }) {
  return (
    <button type="button" className={`btn-icon ${on ? "sel" : ""}`} aria-label={label} title={label} aria-pressed={on} onClick={onClick}>
      <Icon name={icon} size={16} />
    </button>
  );
}
/** Label and text pairs of an opened item; empty ones are not drawn. */
export function Facts({ rows }: { rows: [label: string, value: ReactNode | string[] | undefined][] }) {
  const shown = rows.filter(([, v]) => Boolean(Array.isArray(v) ? v.length : v));
  if (!shown.length) return null;
  return (
    <dl className="space-y-3">
      {shown.map(([k, v]) => (
        <div key={k}>
          <dt className="text-xs text-ink">{k}</dt>
          <dd className="mt-0.5 whitespace-pre-wrap break-words text-sm leading-7">
            {Array.isArray(v) && v.every((x) => typeof x === "string") ? (
              <ul className="list-disc ps-5">
                {(v as string[]).map((x, i) => (
                  <li key={i}>{x}</li>
                ))}
              </ul>
            ) : (
              v
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}
