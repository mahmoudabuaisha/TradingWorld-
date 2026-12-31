"use client";
import { useState } from "react";
import Link from "next/link";
import type { RecordData } from "@tradingworld/shared";
import { useParam } from "@/hooks/useParam";
import { useApi } from "@/hooks/useApi";
import { useRecords, type Rec } from "@/hooks/useRecords";
import { api } from "@/lib/api";
import { useApp } from "@/store/useApp";
import { Icon } from "../Icon";
import { AssetIcon } from "../ui/AssetIcon";
import { Badge, Dialog, Empty, NumInput, PageHead, Private, useAction, useDates, useL, type Tone } from "../ui/kit";
import { RecordDialog, type FieldDef } from "../ui/form";
import { Actions, Facts, IconBtn, LinkChips, linksField, RecordList, RecordSelect, useRemove, Versions } from "./parts";

type Case = RecordData<"scenario">["primary"];
function Prices({ value, set }: { value: number[]; set: (v: number[]) => void }) {
  const { L } = useL();
  const [n, setN] = useState<number>();
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {value.map((v, i) => (
        <button key={i} type="button" className="chip" onClick={() => set(value.filter((_, k) => k !== i))}>
          {v} <Icon name="close" size={11} />
        </button>
      ))}
      <span className="w-28">
        <NumInput value={n} onChange={setN} min={0} aria-label={L("سعر الهدف", "Target price")} />
      </span>
      <button
        type="button"
        className="btn-ghost"
        disabled={!n || value.length >= 5}
        onClick={() => n && (set([...value, n]), setN(undefined))}
      >
        {L("أضف هدفًا", "Add target")}
      </button>
    </div>
  );
}
const caseFields = (key: "primary" | "alternative", title: [string, string]): FieldDef[] => [
  { name: `h-${key}`, label: title, type: "heading" },
  { name: `${key}.hypothesis`, label: ["الفرضية", "Hypothesis"], type: "area" },
  { name: `${key}.trigger`, label: ["ما الذي يفعّلها", "What triggers it"], type: "text", half: true },
  { name: `${key}.level`, label: ["المستوى", "Level"], type: "number", half: true, min: 0 },
  { name: `${key}.zoneTop`, label: ["أعلى المنطقة", "Zone top"], type: "number", half: true, min: 0 },
  { name: `${key}.zoneBottom`, label: ["أسفل المنطقة", "Zone bottom"], type: "number", half: true, min: 0 },
  { name: `${key}.evidence`, label: ["الأدلة", "Evidence"], type: "area" },
  { name: `${key}.stop`, label: ["الوقف", "Stop"], type: "number", half: true, min: 0 },
  { name: `${key}.riskPercent`, label: ["المخاطرة %", "Risk %"], type: "number", half: true, min: 0, max: 100, step: 0.1 },
  {
    name: `${key}.targets`,
    label: ["الأهداف", "Targets"],
    type: "custom",
    render: (v, set) => <Prices value={(v as number[]) ?? []} set={set} />,
  },
  { name: `${key}.cancel`, label: ["شرط الإلغاء", "What cancels it"], type: "area" },
];
const FIELDS: FieldDef[] = [
  { name: "title", label: ["عنوان السيناريو", "Title"], type: "text" },
  { name: "symbol", label: ["الأصل", "Instrument"], type: "symbol", half: true },
  { name: "timeframe", label: ["الفريم", "Timeframe"], type: "timeframe", half: true },
  {
    name: "strategyId",
    label: ["الاستراتيجية", "Strategy"],
    type: "custom",
    half: true,
    render: (v, set) => <RecordSelect kind="strategy" value={v as string} onChange={set} />,
  },
  {
    name: "setupId",
    label: ["نموذج الفرصة", "Setup"],
    type: "custom",
    half: true,
    render: (v, set) => <RecordSelect kind="setup" value={v as string} onChange={set} />,
  },
  ...caseFields("primary", ["السيناريو الأساسي", "Primary case"]),
  ...caseFields("alternative", ["السيناريو البديل", "Alternative case"]),
  { name: "h-none", label: ["متى لا أتداول", "When not to trade"], type: "heading" },
  { name: "noTrade", label: ["ما يجعل اليوم بلا صفقة", "What makes this a day without a trade"], type: "area" },
  { name: "validUntil", label: ["صالح حتى", "Valid until"], type: "custom", render: (v, set) => <Until v={v as number} set={set} /> },
  linksField,
];
function Until({ v, set }: { v?: number; set: (x: unknown) => void }) {
  const local = v ? new Date(v - new Date(v).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : "";
  return (
    <input
      className="input"
      type="datetime-local"
      value={local}
      onChange={(e) => set(e.target.value ? new Date(e.target.value).getTime() : undefined)}
    />
  );
}
const STATUS: Record<RecordData<"scenario">["status"], [string, string, Tone | undefined]> = {
  planned: ["مخطط", "Planned", "gold"],
  primary: ["تحقق الأساسي", "Primary happened", "up"],
  alternative: ["تحقق البديل", "Alternative happened", "up"],
  cancelled: ["أُلغي", "Cancelled", "down"],
  expired: ["انتهى وقته", "Expired", "warn"],
};
function CaseView({ c, title }: { c: Case; title: string }) {
  const { L } = useL();
  if (!c.hypothesis && !c.trigger && !c.cancel && !c.level) return null;
  return (
    <div className="matte p-3">
      <p className="mb-2 font-semibold text-accent-ink">{title}</p>
      <Facts
        rows={[
          [L("الفرضية", "Hypothesis"), c.hypothesis],
          [L("المُفعّل", "Trigger"), c.trigger],
          [
            L("المستوى / المنطقة", "Level / zone"),
            [c.level, c.zoneTop && c.zoneBottom ? `${c.zoneBottom} – ${c.zoneTop}` : undefined].filter(Boolean).join(" · "),
          ],
          [L("الأدلة", "Evidence"), c.evidence],
          [L("الوقف", "Stop"), c.stop?.toString()],
          [L("الأهداف", "Targets"), c.targets.join(" · ")],
          [L("المخاطرة", "Risk"), c.riskPercent ? `${c.riskPercent}%` : undefined],
          [L("شرط الإلغاء", "What cancels it"), c.cancel],
        ]}
      />
    </div>
  );
}
function Detail({
  r,
  q,
  onClose,
  onEdit,
  onVersions,
}: {
  r: Rec<"scenario">;
  q: ReturnType<typeof useRecords<"scenario">>;
  onClose: () => void;
  onEdit: () => void;
  onVersions: () => void;
}) {
  const { L } = useL();
  const d = useDates();
  const x = r.data;
  const { busy, run } = useAction();
  const [review, setReview] = useState(x.review);
  const trades = useApi<{ trades: { id: string; symbol: string; openedAt: number }[] }>(`/journal/links/scenario/${r.id}`);
  return (
    <Dialog
      title={x.title}
      icon="trend"
      wide
      onClose={onClose}
      footer={
        <>
          <button className="btn-ghost" onClick={onVersions}>
            <Icon name="history" size={15} />
            {L("النسخ المؤرخة", "Dated versions")} ({r.version})
          </button>
          <button className="btn" onClick={onEdit}>
            <Icon name="edit" size={15} />
            {L("تعديل", "Edit")}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <p className="text-xs text-ink-3">
          {x.symbol} · {x.timeframe} · {L("كُتب في", "Written")} {d.full(r.createdAt)}{" "}
          {x.priceAtCreation ? `· ${L("والسعر عند", "with price at")} ${x.priceAtCreation}` : ""}
          {x.validUntil ? ` · ${L("صالح حتى", "valid until")} ${d.full(x.validUntil)}` : ""}
        </p>
        <div className="grid gap-3 md:grid-cols-2">
          <CaseView c={x.primary} title={L("الأساسي", "Primary")} />
          <CaseView c={x.alternative} title={L("البديل", "Alternative")} />
        </div>
        <Facts rows={[[L("متى لا أتداول", "When not to trade"), x.noTrade]]} />
        <LinkChips links={x.links} />
        <div className="matte p-3">
          <p className="mb-2 text-sm font-semibold">{L("ماذا حدث فعلًا؟", "What actually happened?")}</p>
          <div className="mb-2 flex flex-wrap gap-1.5">
            {(Object.keys(STATUS) as (keyof typeof STATUS)[]).map((s) => (
              <button
                key={s}
                disabled={busy}
                className={`btn-ghost ${x.status === s ? "sel" : ""}`}
                onClick={() => void run(() => q.save({ ...x, status: s, review }, r))}
              >
                {L(STATUS[s][0], STATUS[s][1])}
              </button>
            ))}
          </div>
          <textarea
            className="input"
            rows={3}
            value={review}
            onChange={(e) => setReview(e.target.value)}
            placeholder={L("راجع الفرضية الأصلية دون تعديلها", "Review the original without changing it")}
          />
          <button
            className="btn-line mt-2"
            disabled={busy || review === x.review}
            onClick={() => void run(() => q.save({ ...x, review }, r), L("حُفظت المراجعة", "Review saved"))}
          >
            {L("حفظ المراجعة", "Save review")}
          </button>
        </div>
        {!!trades.data?.trades.length && (
          <div className="flex flex-wrap gap-1.5">
            {trades.data.trades.map((t) => (
              <Link key={t.id} href={`/journal?id=${t.id}`} className="chip hover:text-ink">
                <Icon name="journal" size={12} />
                {t.symbol} {d.date(t.openedAt * 1000)}
              </Link>
            ))}
          </div>
        )}
      </div>
    </Dialog>
  );
}
function Inner() {
  const { L } = useL();
  const d = useDates();
  const app = useApp();
  const q = useRecords("scenario");
  const [id, setId] = useParam("id");
  const [form, setForm] = useState<{ record?: Rec<"scenario">; initial: Partial<RecordData<"scenario">> }>();
  const [hist, setHist] = useState<Rec<"scenario">>();
  const remove = useRemove("scenario", q);
  const cur = q.items.find((x) => x.id === id);
  const make = (
    <button className="btn" onClick={() => setForm({ initial: { symbol: app.symbol, timeframe: app.timeframe } })}>
      <Icon name="plus" size={16} />
      {L("سيناريو جديد", "New scenario")}
    </button>
  );
  return (
    <>
      <PageHead
        icon="trend"
        title={L("السيناريوهات", "Scenarios")}
        sub={L(
          "سيناريو أساسي وبديل وشرط إلغاء، يُكتب قبل الحركة. كل تعديل نسخة بتاريخها، والسعر وقت الكتابة لا يتغير.",
          "A primary case, an alternative and what cancels them, written before the move. Every edit is a dated version; the price at writing never changes.",
        )}
        actions={make}
      />
      <RecordList
        q={q}
        find={(x) => `${x.title} ${x.symbol}`}
        empty={
          <Empty
            icon="trend"
            title={L("لا سيناريوهات بعد", "No scenarios yet")}
            text={L(
              "اكتب ما تتوقعه وما الذي يثبت خطأه قبل أن يتحرك السعر.",
              "Write what you expect, and what would prove it wrong, before price moves.",
            )}
            action={make}
          />
        }
        render={(r) => {
          const late = r.data.status === "planned" && r.data.validUntil && r.data.validUntil < Date.now();
          const [a, e, tone] = STATUS[late ? "expired" : r.data.status];
          return (
            <article className="card flex h-full flex-col p-4">
              <div className="flex items-start gap-3">
                <AssetIcon symbol={r.data.symbol} size={34} />
                <div className="min-w-0 flex-1">
                  <button className="text-start font-semibold hover:text-accent-ink" onClick={() => setId(r.id)}>
                    {r.data.title}
                  </button>
                  <p className="text-xs text-ink-3">
                    {r.data.symbol} · {r.data.timeframe} · {d.date(r.createdAt)} · v{r.version}
                  </p>
                </div>
                <Badge tone={tone}>{L(a, e)}</Badge>
              </div>
              <p className="mt-2 line-clamp-3 flex-1 text-sm text-ink-2">{r.data.primary.hypothesis}</p>
              <div className="mt-3">
                <Actions>
                  <button className="btn-line flex-1" onClick={() => setId(r.id)}>
                    {L("فتح ومراجعة", "Open and review")}
                  </button>
                  <IconBtn icon="trash" label={L("حذف", "Delete")} onClick={() => void remove(r)} />
                </Actions>
              </div>
            </article>
          );
        }}
      />
      {cur && !form && !hist && (
        <Detail
          key={cur.version}
          r={cur}
          q={q}
          onClose={() => setId(undefined)}
          onEdit={() => setForm({ record: cur, initial: {} })}
          onVersions={() => setHist(cur)}
        />
      )}
      {form && (
        <RecordDialog
          kind="scenario"
          title={form.record ? L("تعديل السيناريو", "Edit scenario") : L("سيناريو جديد", "New scenario")}
          defs={form.record ? FIELDS.filter((f) => f.name !== "symbol" && f.name !== "timeframe") : FIELDS}
          initial={form.initial}
          record={form.record}
          save={async (x, c) => {
            const price = c
              ? x.priceAtCreation
              : await api.candles(x.symbol, x.timeframe, 2).then(
                  (b) => b.candles.at(-1)?.close,
                  () => undefined,
                );
            return q.save({ ...x, priceAtCreation: price }, c);
          }}
          onClose={() => setForm(undefined)}
          onSaved={(r) => setId(r.id)}
        />
      )}
      {hist && <Versions kind="scenario" record={hist} save={(x, c) => q.save(x, c)} onClose={() => setHist(undefined)} />}
    </>
  );
}
export const ScenariosView = () => (
  <Private>
    <Inner />
  </Private>
);
