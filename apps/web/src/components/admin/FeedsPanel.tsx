"use client";
import { useState } from "react";
import { calendarEventSchema, newsSchema } from "@tradingworld/shared";
import { call } from "@/lib/client";
import { useApi } from "@/hooks/useApi";
import { Fields, type FieldDef, type Words } from "../ui/form";
import { Badge, Card, confirm, Dialog, Empty, Loading, Note, useAction, useDates, useL } from "../ui/kit";
import { IconBtn } from "../work/parts";
import { Icon } from "../Icon";

const IMP: [string, ...Words][] = [
  ["high", "مرتفعة", "High"],
  ["medium", "متوسطة", "Medium"],
  ["low", "منخفضة", "Low"],
];
const when: FieldDef = {
  name: "at",
  label: ["الوقت (توقيت جهازك)", "Time (your device's zone)"],
  type: "custom",
  half: true,
  render: (v, set) => {
    const ms = typeof v === "number" ? v : undefined;
    const local = ms ? new Date(ms - new Date(ms).getTimezoneOffset() * 60_000).toISOString().slice(0, 16) : "";
    return (
      <input
        className="input"
        type="datetime-local"
        value={local}
        onChange={(e) => set(e.target.value ? new Date(e.target.value).getTime() : undefined)}
      />
    );
  },
};
const EVENT: FieldDef[] = [
  { name: "title.ar", label: ["الحدث بالعربية", "Event in Arabic"], type: "text", half: true },
  { name: "title.en", label: ["الحدث بالإنجليزية", "Event in English"], type: "text", half: true },
  when,
  { name: "currency", label: ["العملة", "Currency"], type: "text", half: true, hint: ["ثلاثة أحرف: USD", "Three letters: USD"] },
  { name: "country", label: ["الدولة", "Country"], type: "text", half: true },
  { name: "importance", label: ["الأهمية", "Importance"], type: "select", half: true, options: IMP },
  { name: "previous", label: ["السابق", "Previous"], type: "text", half: true },
  { name: "forecast", label: ["المتوقع", "Forecast"], type: "text", half: true },
  { name: "actual", label: ["الفعلي", "Actual"], type: "text", half: true, hint: ["اتركه فارغًا حتى يصدر", "Leave empty until released"] },
  { name: "revised", label: ["المعدّل", "Revised"], type: "text", half: true },
  { name: "source", label: ["المصدر", "Source"], type: "text", half: true, hint: ["مطلوب", "Required"] },
  { name: "sourceUrl", label: ["رابط المصدر", "Source link"], type: "text", half: true },
  { name: "about.ar", label: ["شرح مبسط", "Plain explanation"], type: "area" },
];
const NEWS: FieldDef[] = [
  { name: "title.ar", label: ["العنوان بالعربية", "Title in Arabic"], type: "text" },
  { name: "title.en", label: ["العنوان بالإنجليزية", "Title in English"], type: "text" },
  { name: "summary.ar", label: ["ملخص بكلماتك", "Summary in your words"], type: "area" },
  { name: "source", label: ["المصدر", "Source"], type: "text", half: true },
  { name: "url", label: ["رابط الخبر الأصلي", "Link to the original"], type: "text", half: true },
  { ...when, name: "publishedAt" } as FieldDef,
  { name: "importance", label: ["الأهمية", "Importance"], type: "select", half: true, options: IMP },
  { name: "symbols", label: ["أصول مرتبطة", "Related instruments"], type: "symbols" },
  { name: "currencies", label: ["عملات مرتبطة", "Related currencies"], type: "tags" },
  { name: "topic", label: ["الموضوع", "Topic"], type: "text", half: true },
  { name: "opinion", label: ["رأي وليس خبرًا", "Opinion, not news"], type: "switch", half: true },
];
type Row = Record<string, unknown> & { id: string; title: { ar: string; en: string }; source: string };
export function FeedsPanel({ kind }: { kind: "event" | "news" }) {
  const { L, T } = useL();
  const d = useDates();
  const [now] = useState(() => Date.now());
  const ev = kind === "event";
  const q = useApi<{ events?: Row[]; news?: Row[]; items?: Row[] }>(
    ev ? `/calendar?from=${now - 30 * 864e5}&to=${now + 60 * 864e5}` : "/news",
  );
  const [edit, setEdit] = useState<Record<string, unknown>>();
  const { busy, run } = useAction();
  const rows = q.data?.events ?? q.data?.news ?? q.data?.items ?? [];
  const timeKey = ev ? "at" : "publishedAt";
  const save = () =>
    void run(
      async () => {
        const schema = ev ? calendarEventSchema : newsSchema;
        const clean = Object.fromEntries(Object.entries(edit!).filter(([, v]) => v !== "" && v !== null));
        const p = schema.safeParse(clean);
        if (!p.success) throw new Error(`${p.error.issues[0]!.path.join(".")}: ${p.error.issues[0]!.message}`);
        return edit!.id ? call("PUT", `/admin/${kind}/${String(edit!.id)}`, p.data) : call("POST", `/admin/${kind}`, p.data);
      },
      L("حُفظ", "Saved"),
    ).then((r) => r && (setEdit(undefined), void q.reload()));
  return (
    <Card
      title={ev ? L("التقويم الاقتصادي", "Economic calendar") : L("الأخبار", "News")}
      icon={ev ? "calendar" : "news"}
      actions={
        <button className="btn" onClick={() => setEdit({ importance: "medium", title: { ar: "", en: "" } })}>
          <Icon name="plus" size={15} />
          {L("إضافة", "Add")}
        </button>
      }
    >
      <Note className="mb-3" tone="gold">
        {L(
          "لا مزود آلي متعاقد عليه بعد، فالإدخال يدوي ومصدره إلزامي ويظهر للأعضاء.",
          "No automatic provider has been contracted yet: entry is by hand, and the source is required and shown to members.",
        )}
      </Note>
      {!q.data ? (
        <Loading />
      ) : rows.length ? (
        <ul className="divide-y divide-hair">
          {rows.map((r) => (
            <li key={r.id} className="flex items-center gap-3 py-2.5 text-sm">
              <span className="w-32 text-xs text-ink-3">{d.full(Number(r[timeKey]))}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{T(r.title)}</span>
                <span className="text-xs text-ink-3">{r.source}</span>
              </span>
              {ev && <Badge>{String(r.currency)}</Badge>}
              <IconBtn icon="edit" label={L("تحرير", "Edit")} onClick={() => setEdit(r)} />
              <IconBtn
                icon="trash"
                label={L("حذف", "Delete")}
                onClick={() =>
                  void confirm({ title: L("حذف؟", "Delete?"), yes: L("حذف", "Delete"), danger: true }).then(
                    async (ok) => void (ok !== false && (await run(() => call("DELETE", `/admin/${kind}/${r.id}`)).then(() => q.reload()))),
                  )
                }
              />
            </li>
          ))}
        </ul>
      ) : (
        <Empty icon={ev ? "calendar" : "news"} title={L("لا إدخالات", "No entries")} />
      )}
      {edit && (
        <Dialog
          wide
          title={ev ? L("حدث اقتصادي", "Economic event") : L("خبر", "News item")}
          icon="edit"
          onClose={() => setEdit(undefined)}
          footer={
            <button className="btn" disabled={busy} onClick={save}>
              {L("حفظ", "Save")}
            </button>
          }
        >
          <Fields defs={ev ? EVENT : NEWS} data={edit} onChange={setEdit} />
        </Dialog>
      )}
    </Card>
  );
}
