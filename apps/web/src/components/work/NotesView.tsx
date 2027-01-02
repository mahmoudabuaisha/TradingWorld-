"use client";
import { useMemo, useState } from "react";
import type { RecordData, RecordLink } from "@tradingworld/shared";
import { useParam } from "@/hooks/useParam";
import { useRecords, type Rec } from "@/hooks/useRecords";
import { saveBlob } from "@/lib/client";
import { Icon } from "../Icon";
import { Attachments } from "../ui/files";
import { Empty, Failed, Field, Loading, PageHead, Private, Prose, Segments, TagsInput, useAction, useDates, useL } from "../ui/kit";
import { IconBtn, LinksInput, useRemove, Versions } from "./parts";

type Note = RecordData<"note">;
const EMPTY: Note = { title: "", body: "", folder: "", tags: [], pinned: false, favorite: false, links: [], files: [] };
function Editor({ r, q, onDone }: { r?: Rec<"note">; q: ReturnType<typeof useRecords<"note">>; onDone: (id?: string) => void }) {
  const { L } = useL();
  const d = useDates();
  const [n, setN] = useState<Note>(r?.data ?? EMPTY);
  const [view, setView] = useState<"write" | "read">(r ? "read" : "write");
  const [hist, setHist] = useState(false);
  const { busy, run } = useAction();
  const remove = useRemove("note", q);
  const dirty = JSON.stringify(n) !== JSON.stringify(r?.data ?? EMPTY);
  const set = (p: Partial<Note>) => setN({ ...n, ...p });
  const save = () =>
    run(
      () => q.save({ ...n, title: n.title.trim() || n.body.trim().split("\n")[0]!.slice(0, 120) }, r),
      L("حُفظت الملاحظة", "Note saved"),
    ).then((x) => x && onDone(x.id));
  return (
    <section className="card p-4">
      <div className="no-print mb-3 flex flex-wrap items-center gap-2">
        <button className="btn-ghost lg:hidden" onClick={() => onDone()}>
          <Icon name="chevron" size={15} className="rotate-180" />
          {L("القائمة", "List")}
        </button>
        <Segments
          label={L("العرض", "View")}
          value={view}
          onChange={setView}
          items={[
            { id: "write", label: L("كتابة", "Write") },
            { id: "read", label: L("قراءة", "Read") },
          ]}
        />
        <span className="ms-auto text-xs text-ink-3">
          {dirty ? L("تعديلات غير محفوظة", "Unsaved changes") : r ? `${L("حُفظت", "Saved")} ${d.full(r.updatedAt)}` : ""}
        </span>
        <IconBtn icon="pin" label={L("تثبيت", "Pin")} on={n.pinned} onClick={() => set({ pinned: !n.pinned })} />
        <IconBtn icon="star" label={L("مفضلة", "Favourite")} on={n.favorite} onClick={() => set({ favorite: !n.favorite })} />
        {r && (
          <>
            <IconBtn
              icon="download"
              label={L("تصدير نصي", "Export as text")}
              onClick={() => saveBlob(new Blob([`# ${n.title}\n\n${n.body}\n`], { type: "text/markdown" }), `${n.title.slice(0, 60)}.md`)}
            />
            <IconBtn icon="history" label={L("الإصدارات", "Versions")} onClick={() => setHist(true)} />
            <IconBtn icon="trash" label={L("حذف", "Delete")} onClick={() => void remove(r).then((ok) => ok && onDone())} />
          </>
        )}
        <button className="btn" disabled={busy || !dirty || (!n.title.trim() && !n.body.trim())} onClick={() => void save()}>
          {L("حفظ", "Save")}
        </button>
      </div>
      {view === "read" ? (
        <>
          <h2 className="mb-2 text-lg font-semibold">{n.title}</h2>
          <Prose text={n.body} />
        </>
      ) : (
        <>
          <input
            className="input mb-2 text-base font-semibold"
            value={n.title}
            onChange={(e) => set({ title: e.target.value })}
            placeholder={L("العنوان", "Title")}
            aria-label={L("العنوان", "Title")}
          />
          <textarea
            className="input min-h-[300px] leading-7"
            value={n.body}
            onChange={(e) => set({ body: e.target.value })}
            aria-label={L("النص", "Text")}
            placeholder={L(
              "اكتب هنا. ‎# للعنوان، ‎- للقائمة، ‎**نص** للغامق.",
              "Write here. # for a heading, - for a list, **text** for bold.",
            )}
          />
        </>
      )}
      <div className="mt-4 grid gap-3 md:grid-cols-2">
        <Field label={L("المجلد", "Folder")}>
          <input className="input" value={n.folder} onChange={(e) => set({ folder: e.target.value })} />
        </Field>
        <div>
          <span className="label">{L("الوسوم", "Tags")}</span>
          <TagsInput value={n.tags} onChange={(tags) => set({ tags })} />
        </div>
        <div>
          <span className="label">{L("مرتبطة بـ", "Linked to")}</span>
          <LinksInput value={n.links as RecordLink[]} onChange={(links) => set({ links })} />
        </div>
        <div>
          <span className="label">{L("المرفقات", "Attachments")}</span>
          <Attachments ids={n.files} onChange={(files) => set({ files })} />
        </div>
      </div>
      {hist && r && <Versions kind="note" record={r} save={q.save} onClose={() => setHist(false)} />}
    </section>
  );
}
function Inner() {
  const { L } = useL();
  const d = useDates();
  const q = useRecords("note");
  const [id, setId] = useParam("id");
  const [text, setText] = useState("");
  const [folder, setFolder] = useState("");
  const folders = useMemo(() => [...new Set(q.items.map((x) => x.data.folder).filter(Boolean))].sort(), [q.items]);
  const list = q.items
    .filter(
      (r) =>
        (!folder || r.data.folder === folder) &&
        (!text || `${r.data.title} ${r.data.body} ${r.data.tags.join(" ")}`.toLowerCase().includes(text.toLowerCase())),
    )
    .sort((a, b) => Number(b.data.pinned) - Number(a.data.pinned) || b.updatedAt - a.updatedAt);
  const cur = q.items.find((r) => r.id === id);
  const open = id === "new" || !!cur;
  return (
    <>
      <PageHead
        title={L("الملاحظات", "Notes")}
        sub={L(
          "محرر واحد لكل ما تكتبه، بمرفقات ووسوم وربط بأي صفقة أو تحليل أو درس.",
          "One editor for everything you write, with attachments, tags and links to any trade, analysis or lesson.",
        )}
        actions={
          <button className="btn" onClick={() => setId("new")}>
            <Icon name="plus" size={16} />
            {L("ملاحظة جديدة", "New note")}
          </button>
        }
      />
      {!!q.error && q.items.length > 0 && <Failed error={q.error} retry={() => void q.reload()} />}
      <div className="grid gap-x-8 gap-y-8 lg:grid-cols-[320px_1fr]">
        <div className={open ? "hidden lg:block" : ""}>
          <input
            className="input mb-2"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={L("بحث في الملاحظات", "Search notes")}
            aria-label={L("بحث في الملاحظات", "Search notes")}
          />
          {folders.length > 0 && (
            <select className="input mb-2" value={folder} onChange={(e) => setFolder(e.target.value)} aria-label={L("المجلد", "Folder")}>
              <option value="">{L("كل المجلدات", "All folders")}</option>
              {folders.map((f) => (
                <option key={f}>{f}</option>
              ))}
            </select>
          )}
          {q.loading && !q.items.length ? (
            <Loading />
          ) : (
            <ul className="space-y-2">
              {list.map((r) => (
                <li key={r.id}>
                  <button className={`tile w-full text-start ${id === r.id ? "sel" : ""}`} onClick={() => setId(r.id)}>
                    <span className="flex items-center gap-2 font-semibold">
                      {r.data.pinned && <Icon name="pin" size={13} className="text-ink-2" />}
                      <span className="truncate">{r.data.title}</span>
                    </span>
                    <span className="mt-1 line-clamp-2 block text-xs text-ink-2">{r.data.body}</span>
                    <span className="mt-1.5 block text-xs text-ink-3">
                      {d.date(r.updatedAt)} {r.data.folder && `· ${r.data.folder}`}
                    </span>
                  </button>
                </li>
              ))}
              {!list.length && q.items.length > 0 && (
                <li className="py-6 text-center text-sm text-ink-3">{L("لا نتائج", "Nothing matches")}</li>
              )}
            </ul>
          )}
        </div>
        <div className={open ? "" : "hidden lg:block"}>
          {open && (id === "new" || cur) ? (
            <Editor key={cur ? `${cur.id}${cur.version}` : "new"} r={cur} q={q} onDone={setId} />
          ) : (
            <div className="border-t border-hair">
              <Empty
                q={q}
                title={q.items.length ? L("اختر ملاحظة", "Choose a note") : L("لا ملاحظات بعد", "No notes yet")}
                text={L("كل حفظ إصدار تستطيع الرجوع إليه.", "Every save is a version you can return to.")}
              />
            </div>
          )}
        </div>
      </div>
    </>
  );
}
export const NotesView = () => (
  <Private>
    <Inner />
  </Private>
);
