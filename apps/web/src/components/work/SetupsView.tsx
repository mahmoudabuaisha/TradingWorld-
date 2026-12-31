"use client";
import { useState } from "react";
import type { RecordData } from "@tradingworld/shared";
import { useParam } from "@/hooks/useParam";
import { useRecords, type Rec } from "@/hooks/useRecords";
import { Icon } from "../Icon";
import { Badge, Card, Dialog, Empty, NumInput, PageHead, Private, useAction, useL, type Bi } from "../ui/kit";
import { FileImage } from "../ui/files";
import { RecordDialog, type FieldDef } from "../ui/form";
import { Actions, Facts, IconBtn, RecordList, RecordSelect, useRemove, Versions } from "./parts";

const uid = () => crypto.randomUUID().slice(0, 12);
type Cond = { id: string; text: string; required: boolean };
function Conditions({ value, set }: { value: Cond[]; set: (v: Cond[]) => void }) {
  const { L } = useL();
  const [t, setT] = useState("");
  const add = () => {
    if (t.trim()) set([...value, { id: uid(), text: t.trim(), required: true }]);
    setT("");
  };
  return (
    <div className="space-y-1.5">
      {value.map((c) => (
        <div key={c.id} className="flex items-center gap-1.5">
          <input
            className="input"
            value={c.text}
            aria-label={L("شرط", "Condition")}
            onChange={(e) => set(value.map((x) => (x.id === c.id ? { ...x, text: e.target.value } : x)))}
          />
          <button
            type="button"
            className={`btn-ghost flex-none ${c.required ? "sel" : ""}`}
            onClick={() => set(value.map((x) => (x.id === c.id ? { ...x, required: !x.required } : x)))}
          >
            {c.required ? L("أساسي", "Required") : L("داعم", "Optional")}
          </button>
          <IconBtn icon="close" label={L("إزالة", "Remove")} onClick={() => set(value.filter((x) => x.id !== c.id))} />
        </div>
      ))}
      <div className="flex gap-1.5">
        <input
          className="input"
          value={t}
          placeholder={L("أضف شرطًا ثم Enter", "Add a condition, then Enter")}
          onChange={(e) => setT(e.target.value)}
          onBlur={add}
          onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), add())}
        />
        <IconBtn icon="plus" label={L("إضافة", "Add")} onClick={add} />
      </div>
    </div>
  );
}
const FIELDS: FieldDef[] = [
  { name: "name", label: ["اسم النموذج", "Setup name"], type: "text" },
  {
    name: "strategyId",
    label: ["الاستراتيجية", "Strategy"],
    type: "custom",
    render: (v, set) => <RecordSelect kind="strategy" value={v as string} onChange={set} />,
  },
  { name: "market", label: ["الأصل", "Instrument"], type: "symbol", half: true },
  { name: "timeframe", label: ["الفريم", "Timeframe"], type: "timeframe", half: true },
  { name: "context", label: ["السياق المطلوب", "Context needed"], type: "area" },
  {
    name: "conditions",
    label: ["قائمة الشروط", "Checklist"],
    type: "custom",
    render: (v, set) => <Conditions value={(v as Cond[]) ?? []} set={set} />,
  },
  { name: "confirm", label: ["التأكيد", "Confirmation"], type: "list" },
  { name: "entryZone", label: ["منطقة الدخول", "Entry zone"], type: "text", half: true },
  { name: "stop", label: ["وقف الخسارة", "Stop"], type: "text", half: true },
  { name: "targets", label: ["الأهداف", "Targets"], type: "text", half: true },
  { name: "risk", label: ["المخاطرة", "Risk"], type: "text", half: true },
  { name: "cancel", label: ["شرط الإلغاء", "What cancels it"], type: "area" },
  { name: "h", label: ["أمثلة من تجربتك", "Examples from your own trading"], type: "heading" },
  { name: "success.note", label: ["مثال نجاح: ماذا حدث؟", "It worked: what happened?"], type: "area", half: true },
  { name: "failure.note", label: ["مثال فشل: ماذا حدث؟", "It failed: what happened?"], type: "area", half: true },
  {
    name: "success.snapshotId",
    label: ["لقطة النجاح", "Snapshot of the success"],
    type: "custom",
    half: true,
    render: (v, set) => <RecordSelect kind="snapshot" value={v as string} onChange={set} />,
  },
  {
    name: "failure.snapshotId",
    label: ["لقطة الفشل", "Snapshot of the failure"],
    type: "custom",
    half: true,
    render: (v, set) => <RecordSelect kind="snapshot" value={v as string} onChange={set} />,
  },
  { name: "tags", label: ["الوسوم", "Tags"], type: "tags" },
];
/** Blank structures to start from: neutral wording, no claim that any of them wins. */
const T = (name: Bi, context: Bi, conds: Bi[], cancel: Bi) => ({ name, context, conds, cancel });
const TEMPLATES = [
  T(
    { ar: "عودة إلى منطقة بعد كسر هيكل", en: "Return to a zone after a structure break" },
    { ar: "اتجاه واضح على الفريم الأعلى", en: "A clear trend on the higher timeframe" },
    [
      { ar: "إغلاق خارج آخر قمة أو قاع مهم", en: "A close beyond the last significant high or low" },
      { ar: "عودة السعر إلى منطقة لم تُلمس", en: "Price returns to an untouched zone" },
      { ar: "رد فعل ظاهر على فريم أصغر", en: "A visible reaction on a lower timeframe" },
    ],
    { ar: "إغلاق كامل خارج المنطقة", en: "A full close beyond the zone" },
  ),
  T(
    { ar: "سحب سيولة ثم رجوع", en: "Liquidity sweep and return" },
    { ar: "السعر عند طرف مدى معروف", en: "Price at the edge of a known range" },
    [
      { ar: "ذيل يتجاوز قمة أو قاعًا سابقًا", en: "A wick beyond an earlier high or low" },
      { ar: "إغلاق داخل المدى من جديد", en: "A close back inside the range" },
      { ar: "اندفاع في الاتجاه المعاكس", en: "Displacement the other way" },
    ],
    { ar: "إغلاق ثابت خارج المدى", en: "A firm close outside the range" },
  ),
  T(
    { ar: "اختراق مدى الجلسة", en: "Session range breakout" },
    { ar: "مدى ضيق قبل افتتاح الجلسة", en: "A tight range before the session opens" },
    [
      { ar: "إغلاق خارج المدى", en: "A close outside the range" },
      { ar: "إعادة اختبار الحد", en: "A retest of the edge" },
    ],
    { ar: "عودة الإغلاق داخل المدى", en: "A close back inside the range" },
  ),
];
function Detail({ r, onClose, onEdit, onVersions }: { r: Rec<"setup">; onClose: () => void; onEdit: () => void; onVersions: () => void }) {
  const { L } = useL();
  const snaps = useRecords("snapshot");
  const [ok, setOk] = useState<string[]>([]);
  const [rr, setRr] = useState<number>();
  const x = r.data;
  const need = x.conditions.filter((c) => c.required);
  const missing = need.filter((c) => !ok.includes(c.id));
  const example = (e: RecordData<"setup">["success"], title: string, tone: "up" | "down") => {
    const s = snaps.items.find((i) => i.id === e.snapshotId);
    return (
      <div className="raised p-3">
        <Badge tone={tone}>{title}</Badge>
        {s && <FileImage id={s.data.fileId} alt={s.data.caption || title} className="mt-2 aspect-video w-full rounded" />}
        <p className="mt-2 whitespace-pre-wrap text-sm text-ink-2">{e.note || L("لم يُضف مثال بعد.", "No example added yet.")}</p>
      </div>
    );
  };
  return (
    <Dialog
      title={x.name}
      icon="target"
      wide
      onClose={onClose}
      footer={
        <>
          <button className="btn-ghost" onClick={onVersions}>
            <Icon name="history" size={15} />
            {L("الإصدارات", "Versions")}
          </button>
          <button className="btn" onClick={onEdit}>
            <Icon name="edit" size={15} />
            {L("تعديل", "Edit")}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <Card title={L("هل النموذج مكتمل الآن؟", "Is the setup complete right now?")} icon="check">
          <ul className="space-y-1">
            {x.conditions.map((c) => (
              <li key={c.id}>
                <label className="flex min-h-[36px] cursor-pointer items-center gap-2.5 text-sm">
                  <input
                    type="checkbox"
                    className="h-4 w-4"
                    checked={ok.includes(c.id)}
                    onChange={() => setOk(ok.includes(c.id) ? ok.filter((i) => i !== c.id) : [...ok, c.id])}
                  />
                  <span className="flex-1">{c.text}</span>
                  <span className="text-xs text-ink-3">{c.required ? L("أساسي", "Required") : L("داعم", "Optional")}</span>
                </label>
              </li>
            ))}
          </ul>
          <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-hair pt-3">
            <Badge tone={missing.length ? "warn" : "up"}>
              {missing.length
                ? `${L("ينقص", "Missing")} ${missing.length}: ${missing.map((m) => m.text).join("، ")}`
                : L("كل الشروط الأساسية متحققة", "All required conditions hold")}
            </Badge>
            <label className="flex items-center gap-2 text-xs text-ink-2">
              {L("العائد/المخاطرة", "Reward/risk")}
              <span className="w-20">
                <NumInput value={rr} onChange={setRr} min={0} />
              </span>
            </label>
          </div>
        </Card>
        <Facts
          rows={[
            [L("السياق", "Context"), x.context],
            [L("التأكيد", "Confirmation"), x.confirm],
            [L("منطقة الدخول", "Entry zone"), x.entryZone],
            [L("وقف الخسارة", "Stop"), x.stop],
            [L("الأهداف", "Targets"), x.targets],
            [L("المخاطرة", "Risk"), x.risk],
            [L("شرط الإلغاء", "What cancels it"), x.cancel],
          ]}
        />
        <div className="grid gap-3 sm:grid-cols-2">
          {example(x.success, L("مثال نجاح", "It worked"), "up")}
          {example(x.failure, L("مثال فشل", "It failed"), "down")}
        </div>
      </div>
    </Dialog>
  );
}
function Inner() {
  const { L, T: tr, ar } = useL();
  const q = useRecords("setup");
  const strategies = useRecords("strategy");
  const [id, setId] = useParam("id");
  const [form, setForm] = useState<{ record?: Rec<"setup">; initial: Partial<RecordData<"setup">> }>();
  const [hist, setHist] = useState<Rec<"setup">>();
  const remove = useRemove("setup", q);
  const { run } = useAction();
  const cur = q.items.find((x) => x.id === id);
  const make = (
    <button className="btn" onClick={() => setForm({ initial: {} })}>
      <Icon name="plus" size={16} />
      {L("نموذج جديد", "New setup")}
    </button>
  );
  const strat = (sid?: string) => strategies.items.find((s) => s.id === sid);
  return (
    <>
      <PageHead
        icon="target"
        title={L("نماذج الفرص", "Setups")}
        sub={L(
          "قوالب مرتبطة باستراتيجيتك، بقائمة شروط وأمثلة نجاح وفشل من صفقاتك.",
          "Templates tied to your strategy, with a checklist and examples that worked and failed.",
        )}
        actions={make}
      />
      <Card title={L("ابدأ من قالب", "Start from a template")} icon="copy" className="mb-4">
        <div className="flex flex-wrap gap-2">
          {TEMPLATES.map((t) => (
            <button
              key={t.name.en}
              className="btn-ghost"
              onClick={() =>
                setForm({
                  initial: {
                    name: tr(t.name),
                    context: tr(t.context),
                    cancel: tr(t.cancel),
                    conditions: t.conds.map((c) => ({ id: uid(), text: ar ? c.ar : c.en, required: true })),
                  },
                })
              }
            >
              {tr(t.name)}
            </button>
          ))}
        </div>
      </Card>
      <RecordList
        q={q}
        find={(d) => `${d.name} ${d.market} ${d.tags.join(" ")}`}
        empty={
          <Empty
            icon="target"
            title={L("لا نماذج بعد", "No setups yet")}
            text={L("اختر قالبًا من الأعلى أو ابدأ من الصفر.", "Pick a template above or start from nothing.")}
            action={make}
          />
        }
        render={(r) => (
          <article className="card flex h-full flex-col p-4">
            <button className="text-start font-semibold hover:text-accent-ink" onClick={() => setId(r.id)}>
              {r.data.name}
            </button>
            <p className="mt-1 line-clamp-2 flex-1 text-sm text-ink-2">{r.data.context}</p>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {r.data.market && <span className="chip">{r.data.market}</span>}
              {r.data.timeframe && <span className="chip">{r.data.timeframe}</span>}
              <span className="chip">
                {r.data.conditions.length} {L("شروط", "conditions")}
              </span>
              {strat(r.data.strategyId) && <Badge tone="gold">{strat(r.data.strategyId)!.data.name}</Badge>}
            </div>
            <div className="mt-3">
              <Actions>
                <button className="btn-line flex-1" onClick={() => setId(r.id)}>
                  {L("فتح القائمة", "Open checklist")}
                </button>
                <IconBtn
                  icon="copy"
                  label={L("نسخ", "Copy")}
                  onClick={() => void run(() => q.save({ ...r.data, name: `${r.data.name} (${L("نسخة", "copy")})` }), L("نُسخ", "Copied"))}
                />
                <IconBtn icon="trash" label={L("حذف", "Delete")} onClick={() => void remove(r)} />
              </Actions>
            </div>
          </article>
        )}
      />
      {cur && !form && !hist && (
        <Detail
          r={cur}
          onClose={() => setId(undefined)}
          onEdit={() => setForm({ record: cur, initial: {} })}
          onVersions={() => setHist(cur)}
        />
      )}
      {form && (
        <RecordDialog
          kind="setup"
          title={form.record ? L("تعديل النموذج", "Edit setup") : L("نموذج جديد", "New setup")}
          defs={FIELDS}
          initial={form.initial}
          record={form.record}
          save={(d, c) =>
            q.save({ ...d, strategyVersion: d.strategyId ? (strat(d.strategyId)?.version ?? d.strategyVersion) : undefined }, c)
          }
          onClose={() => setForm(undefined)}
          onSaved={(r) => setId(r.id)}
        />
      )}
      {hist && <Versions kind="setup" record={hist} save={q.save} onClose={() => setHist(undefined)} />}
    </>
  );
}
export const SetupsView = () => (
  <Private>
    <Inner />
  </Private>
);
