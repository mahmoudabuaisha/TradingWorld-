"use client";
import { useMemo, useState } from "react";
import {
  can,
  CONTENT_KINDS,
  contentSchema,
  type ContentData,
  type ContentKind,
  type ContentStatus,
  type PublishProblem,
} from "@tradingworld/shared";
import { ApiError, call } from "@/lib/client";
import { useApi } from "@/hooks/useApi";
import { useParam } from "@/hooks/useParam";
import { useApp } from "@/store/useApp";
import { Icon } from "../Icon";
import { Fields, type FieldDef, type Words } from "../ui/form";
import { Badge, Card, confirm, Dialog, Empty, Failed, Loading, Note, toast, useAction, useDates, useL, type Tone } from "../ui/kit";

export const KIND: Record<ContentKind, Words> = {
  lesson: ["درس", "Lesson"],
  guide: ["دليل", "Guide"],
  economy: ["أساسيات السوق", "Market basics"],
  term: ["مصطلح", "Term"],
  article: ["مقال", "Article"],
  sharia: ["مسألة شرعية", "Islamic topic"],
  shariaRef: ["مرجع شرعي", "Sharia reference"],
};
const ST: Record<ContentStatus, [string, string, Tone | undefined]> = {
  draft: ["مسودة", "Draft", undefined],
  review: ["بانتظار الاعتماد", "Awaiting approval", "warn"],
  published: ["منشور", "Published", "up"],
  suspended: ["موقوف", "Suspended", "down"],
};
const PROBLEM: Record<PublishProblem, Words> = {
  TITLE: ["بلا عنوان", "No title"],
  BODY: ["بلا محتوى", "No text"],
  SOURCE: ["بلا مصدر", "No source"],
  REVIEWER: ["بلا مراجع مختص", "No named reviewer"],
  SCOPE: ["بلا نطاق", "No scope"],
};
interface Item {
  id: string;
  version: number;
  status: ContentStatus;
  draft: ContentData;
  publishedAt?: number;
  publishedVersion?: number;
  changed: boolean;
  problems: PublishProblem[];
  author?: string;
  updatedAt: number;
}
const defs = (kind: ContentKind): FieldDef[] => {
  const sharia = kind === "sharia" || kind === "shariaRef";
  return [
    { name: "title.ar", label: ["العنوان بالعربية", "Title in Arabic"], type: "text", half: true },
    { name: "title.en", label: ["العنوان بالإنجليزية", "Title in English"], type: "text", half: true },
    { name: "summary.ar", label: ["الملخص بالعربية", "Summary in Arabic"], type: "area" },
    { name: "summary.en", label: ["الملخص بالإنجليزية", "Summary in English"], type: "area" },
    { name: "body.ar", label: ["النص بالعربية", "Text in Arabic"], type: "area" },
    { name: "body.en", label: ["النص بالإنجليزية", "Text in English"], type: "area" },
    ...(kind === "term"
      ? ([
          { name: "abbr", label: ["الاختصار", "Abbreviation"], type: "text", half: true },
          { name: "aliases", label: ["أسماء أخرى", "Other names"], type: "tags" },
        ] as FieldDef[])
      : []),
    ...(kind === "lesson"
      ? ([
          {
            name: "track",
            label: ["المسار", "Track"],
            type: "select",
            half: true,
            options: [
              ["", "—", "—"],
              ["zero", "من الصفر", "From zero"],
              ["beginner", "مبتدئ", "Beginner"],
              ["intermediate", "متوسط", "Intermediate"],
              ["professional", "محترف", "Professional"],
            ],
          },
          { name: "order", label: ["الترتيب", "Order"], type: "number", half: true },
          { name: "minutes", label: ["الدقائق", "Minutes"], type: "number", half: true },
          { name: "example.ar", label: ["مثال (عربي)", "Example (Arabic)"], type: "area" },
          { name: "exercise.ar", label: ["واجب (عربي)", "Assignment (Arabic)"], type: "area" },
        ] as FieldDef[])
      : []),
    {
      name: "level",
      label: ["المستوى", "Level"],
      type: "select",
      half: true,
      options: [
        ["beginner", "مبتدئ", "Beginner"],
        ["intermediate", "متوسط", "Intermediate"],
        ["professional", "محترف", "Professional"],
      ],
    },
    { name: "topic", label: ["الموضوع", "Topic"], type: "text", half: true },
    { name: "tags", label: ["وسوم", "Tags"], type: "tags" },
    ...(sharia
      ? ([
          {
            name: "reviewer",
            label: ["المراجع المختص (اسم)", "Specialist reviewer (name)"],
            type: "text",
            hint: ["مطلوب للنشر", "Required to publish"],
          },
          { name: "scope.ar", label: ["نطاق المسألة", "Scope"], type: "area", hint: ["مطلوب للنشر", "Required to publish"] },
        ] as FieldDef[])
      : []),
  ];
};
function Sources({ value, onChange }: { value: ContentData["sources"]; onChange: (v: ContentData["sources"]) => void }) {
  const { L } = useL();
  const [s, setS] = useState({ title: "", url: "", author: "" });
  return (
    <div className="mt-4">
      <span className="label">{L("المصادر", "Sources")}</span>
      <ul className="mb-2 space-y-1 text-sm">
        {value.map((x, i) => (
          <li key={i} className="raised flex items-center gap-2 px-3 py-1.5">
            <span className="min-w-0 flex-1 truncate">
              {x.title} {x.author && <span className="text-ink-3">· {x.author}</span>}
            </span>
            <button aria-label={L("إزالة", "Remove")} onClick={() => onChange(value.filter((_, k) => k !== i))}>
              <Icon name="close" size={14} />
            </button>
          </li>
        ))}
      </ul>
      <div className="grid gap-2 sm:grid-cols-[1.2fr_1fr_1.4fr_auto]">
        <input
          className="input"
          placeholder={L("عنوان المصدر", "Source title")}
          aria-label={L("عنوان المصدر", "Source title")}
          value={s.title}
          onChange={(e) => setS({ ...s, title: e.target.value })}
        />
        <input
          className="input"
          placeholder={L("المؤلف", "Author")}
          aria-label={L("المؤلف", "Author")}
          value={s.author}
          onChange={(e) => setS({ ...s, author: e.target.value })}
        />
        <input
          className="input"
          dir="ltr"
          placeholder="https://"
          aria-label={L("رابط", "Link")}
          value={s.url}
          onChange={(e) => setS({ ...s, url: e.target.value })}
        />
        <button
          className="btn-line"
          disabled={!s.title.trim()}
          onClick={() => (
            onChange([...value, { title: s.title, author: s.author || undefined, url: s.url || undefined }]),
            setS({ title: "", url: "", author: "" })
          )}
        >
          {L("إضافة", "Add")}
        </button>
      </div>
    </div>
  );
}
function Editor({ item, kind, onClose, onSaved }: { item?: Item; kind: ContentKind; onClose: () => void; onSaved: () => void }) {
  const { L } = useL();
  const [data, setData] = useState<Record<string, unknown>>(
    () => (item?.draft ?? contentSchema.parse({ kind, title: { ar: "", en: "" } })) as unknown as Record<string, unknown>,
  );
  const { busy, run } = useAction();
  const save = () =>
    void run(
      async () => {
        const p = contentSchema.safeParse(data);
        if (!p.success) throw new Error(`${p.error.issues[0]!.path.join(".")}: ${p.error.issues[0]!.message}`);
        return item
          ? call("PUT", `/admin/content/${item.id}`, { version: item.version, data: p.data })
          : call("POST", "/admin/content", p.data);
      },
      L("حُفظت المسودة. المنشور لا يتغير حتى يُعتمد.", "Draft saved. The published text stays until approved."),
    ).then((r) => r && (onSaved(), onClose()));
  return (
    <Dialog
      wide
      icon="edit"
      title={`${item ? L("تحرير", "Edit") : L("جديد", "New")}: ${L(...KIND[kind])}`}
      onClose={onClose}
      footer={
        <button className="btn" disabled={busy} onClick={save}>
          {L("حفظ مسودة", "Save draft")}
        </button>
      }
    >
      <Fields defs={defs(kind)} data={data} onChange={setData} />
      <Sources value={(data.sources as ContentData["sources"]) ?? []} onChange={(sources) => setData({ ...data, sources })} />
    </Dialog>
  );
}
export function ContentPanel() {
  const { L, T } = useL();
  const d = useDates();
  const role = useApp((s) => s.user?.role);
  const publisher = can(role, "content.publish");
  const [kind, setKind] = useParam("kind");
  const [status, setStatus] = useState("");
  const [text, setText] = useState("");
  const [edit, setEdit] = useState<Item | "new">();
  const [picked, setPicked] = useState<string[]>([]);
  const q = useApi<{ items: Item[] }>("/admin/content");
  const { busy, run } = useAction();
  const list = useMemo(
    () =>
      (q.data?.items ?? []).filter(
        (i) =>
          (!kind || i.draft.kind === kind) &&
          (!status || (status === "changed" ? i.changed && i.status === "published" : i.status === status)) &&
          (!text || `${i.draft.title.ar} ${i.draft.title.en} ${i.draft.abbr}`.toLowerCase().includes(text.toLowerCase())),
      ),
    [q.data, kind, status, text],
  );
  const move = (i: Item, to: ContentStatus) =>
    void run(
      async () => {
        try {
          return await call("POST", `/admin/content/${i.id}/status`, { status: to });
        } catch (e) {
          if (e instanceof ApiError && e.code === "NOT_READY")
            throw new Error(
              `${L("ينقصه", "Missing")}: ${(e.body as { problems: PublishProblem[] }).problems.map((p) => L(...PROBLEM[p])).join("، ")}`,
            );
          throw e;
        }
      },
      L("حُدّثت الحالة", "Status updated"),
    ).then(() => q.reload());
  const publish = async () => {
    if (
      !(await confirm({
        title: `${L("اعتماد ونشر", "Approve and publish")} ${picked.length}`,
        text: L(
          "تظهر للأعضاء فورًا باسم المنصة. الناقصة منها تُذكر لك ولا تُنشر.",
          "Members see them at once. Items missing something are named and not published.",
        ),
        yes: L("انشر", "Publish"),
      }))
    )
      return;
    const r = await run(() =>
      call<{ published: number; refused: { title: string; problems: PublishProblem[] }[] }>("POST", "/admin/content-publish", {
        ids: picked,
      }),
    );
    if (!r) return;
    toast(
      `${L("نُشر", "Published")} ${r.published}${
        r.refused.length
          ? ` · ${L("مرفوض", "Refused")} ${r.refused.length}: ${r.refused
              .slice(0, 3)
              .map((x) => x.title)
              .join("، ")}`
          : ""
      }`,
      r.refused.length ? "warn" : "up",
    );
    setPicked([]);
    void q.reload();
  };
  return (
    <Card
      title={L("المحتوى", "Content")}
      icon="learn"
      actions={
        <button className="btn" onClick={() => setEdit("new")}>
          <Icon name="plus" size={15} />
          {L("جديد", "New")}
        </button>
      }
    >
      <Note className="mb-3">
        {L(
          "المسودة يراها المحررون فقط. الأعضاء ومدرب AI يستعملون المنشور وحده.",
          "Only editors see a draft. Members and the AI coach use published items only.",
        )}
      </Note>
      <div className="mb-3 grid gap-2 sm:grid-cols-[1fr_170px_190px]">
        <input
          className="input"
          placeholder={L("بحث", "Search")}
          aria-label={L("بحث", "Search")}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <select className="input" aria-label={L("النوع", "Kind")} value={kind ?? ""} onChange={(e) => setKind(e.target.value || undefined)}>
          <option value="">{L("كل الأنواع", "All kinds")}</option>
          {CONTENT_KINDS.map((k) => (
            <option key={k} value={k}>
              {L(...KIND[k])}
            </option>
          ))}
        </select>
        <select className="input" aria-label={L("الحالة", "Status")} value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">{L("كل الحالات", "All statuses")}</option>
          {Object.entries(ST).map(([k, w]) => (
            <option key={k} value={k}>
              {L(w[0], w[1])}
            </option>
          ))}
          <option value="changed">{L("منشور وفيه تعديل غير منشور", "Published with unpublished edits")}</option>
        </select>
      </div>
      {publisher && list.length > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <button
            className="btn-ghost"
            onClick={() => setPicked(picked.length ? [] : list.filter((i) => i.status !== "published" || i.changed).map((i) => i.id))}
          >
            {picked.length ? L("إلغاء التحديد", "Clear selection") : L("تحديد كل غير المنشور", "Select all unpublished")}
          </button>
          <button className="btn" disabled={busy || !picked.length} onClick={() => void publish()}>
            {L("اعتماد ونشر المحدد", "Approve and publish selected")} ({picked.length})
          </button>
        </div>
      )}
      {q.error ? (
        <Failed error={q.error} />
      ) : !q.data ? (
        <Loading />
      ) : list.length ? (
        <ul className="divide-y divide-hair">
          {list.slice(0, 200).map((i) => (
            <li key={i.id} className="flex flex-wrap items-center gap-2 py-2.5">
              {publisher && (
                <input
                  type="checkbox"
                  aria-label={L("تحديد", "Select")}
                  checked={picked.includes(i.id)}
                  onChange={() => setPicked(picked.includes(i.id) ? picked.filter((x) => x !== i.id) : [...picked, i.id])}
                />
              )}
              <button className="min-w-0 flex-1 text-start hover:text-accent-ink" onClick={() => setEdit(i)}>
                <span className="block truncate font-medium">{T(i.draft.title)}</span>
                <span className="text-xs text-ink-3">
                  {L(...KIND[i.draft.kind])} · v{i.version} · {d.date(i.updatedAt)}
                  {i.problems.length > 0 && <span className="text-warn-ink"> · {i.problems.map((p) => L(...PROBLEM[p])).join("، ")}</span>}
                </span>
              </button>
              <Badge tone={ST[i.status][2]}>{L(ST[i.status][0], ST[i.status][1])}</Badge>
              {i.status === "published" && i.changed && <Badge tone="warn">{L("تعديل غير منشور", "Unpublished edit")}</Badge>}
              {i.status === "draft" && (
                <button className="btn-ghost" disabled={busy} onClick={() => move(i, "review")}>
                  {L("للمراجعة", "To review")}
                </button>
              )}
              {publisher && (i.status !== "published" || i.changed) && (
                <button className="btn-line" disabled={busy} onClick={() => move(i, "published")}>
                  {L("نشر", "Publish")}
                </button>
              )}
              {publisher && i.status === "published" && (
                <button className="btn-ghost" disabled={busy} onClick={() => move(i, "suspended")}>
                  {L("إيقاف", "Suspend")}
                </button>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <Empty icon="learn" title={L("لا عناصر بهذه الشروط", "Nothing matches")} />
      )}
      {edit && (
        <Editor
          item={edit === "new" ? undefined : edit}
          kind={edit === "new" ? ((kind as ContentKind) ?? "lesson") : edit.draft.kind}
          onClose={() => setEdit(undefined)}
          onSaved={() => void q.reload()}
        />
      )}
    </Card>
  );
}
