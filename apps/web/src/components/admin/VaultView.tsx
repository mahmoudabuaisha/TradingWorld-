"use client";
import { useState } from "react";
import { can, ROLE_LABELS, type Role } from "@tradingworld/shared";
import { ApiError, call } from "@/lib/client";
import { useApi } from "@/hooks/useApi";
import { useApp } from "@/store/useApp";
import { Icon } from "../Icon";
import { Attachments } from "../ui/files";
import { Fields, type FieldDef, type Words } from "../ui/form";
import {
  Badge,
  Card,
  Checks,
  confirm,
  Dialog,
  Empty,
  Failed,
  Loading,
  Note,
  PageHead,
  Private,
  Prose,
  Segments,
  useAction,
  useDates,
  useL,
  type Tone,
} from "../ui/kit";
import { IconBtn } from "../work/parts";

interface Item {
  id: string;
  version: number;
  status: "draft" | "approved" | "stopped";
  title: string;
  description: string;
  type: string;
  category: string;
  body: string;
  source: string;
  concepts: string[];
  markets: string[];
  timeframes: string[];
  files: string[];
  readers: string[];
  useForAi: boolean;
  updatedAt: number;
}
const TYPE: Record<string, Words> = {
  text: ["نص", "Text"],
  rule: ["قاعدة", "Rule"],
  strategy: ["استراتيجية", "Strategy"],
  image: ["صورة أو شارت", "Image or chart"],
  file: ["ملف", "File"],
  note: ["ملاحظة", "Note"],
};
const ST: Record<Item["status"], [string, string, Tone | undefined]> = {
  draft: ["مسودة", "Draft", undefined],
  approved: ["معتمد", "Approved", "up"],
  stopped: ["موقوف", "Stopped", "down"],
};
const DEFS: FieldDef[] = [
  { name: "title", label: ["الاسم", "Name"], type: "text" },
  { name: "type", label: ["النوع", "Type"], type: "select", half: true, options: Object.entries(TYPE).map(([k, w]) => [k, ...w]) },
  { name: "category", label: ["التصنيف", "Category"], type: "text", half: true },
  { name: "description", label: ["الوصف", "Description"], type: "area" },
  { name: "body", label: ["المحتوى", "Content"], type: "area" },
  { name: "source", label: ["المصدر", "Source"], type: "text" },
  { name: "concepts", label: ["المفاهيم", "Concepts"], type: "tags" },
  { name: "markets", label: ["الأسواق", "Markets"], type: "symbols" },
  { name: "timeframes", label: ["الفريمات", "Timeframes"], type: "timeframes" },
  {
    name: "useForAi",
    label: ["يستعمله مساعد AI في أسئلتي أنا فقط (بعد الاعتماد)", "The assistant may use it for my own questions only (once approved)"],
    type: "switch",
  },
];
function Editor({ item, onClose, onSaved }: { item?: Item; onClose: () => void; onSaved: () => void }) {
  const { L, T } = useL();
  const people = useApi<{ people: { id: string; displayName: string; role: Role }[] }>("/vault/people");
  const [f, setF] = useState<Record<string, unknown>>(() => ({ ...(item ?? { type: "text", readers: [], files: [] }) }));
  const { busy, run } = useAction();
  const save = () =>
    void run(
      async () => {
        try {
          return item ? await call("PUT", `/vault/${item.id}`, { version: item.version, data: f }) : await call("POST", "/vault", f);
        } catch (e) {
          if (e instanceof ApiError && e.code === "CONFLICT")
            throw new Error(
              L("عُدّل من جهاز آخر. أغلق وافتح النسخة الأحدث.", "Changed on another device. Close and open the newer version."),
            );
          throw e;
        }
      },
      L("حُفظت نسخة جديدة", "Saved as a new version"),
    ).then((r) => r && (onSaved(), onClose()));
  return (
    <Dialog
      wide
      icon="lock"
      title={item ? item.title : L("عنصر جديد في الخزنة", "New vault item")}
      onClose={onClose}
      footer={
        <button className="btn" disabled={busy || !String(f.title ?? "").trim()} onClick={save}>
          {L("حفظ", "Save")}
        </button>
      }
    >
      <Fields defs={DEFS} data={f} onChange={setF} />
      <div className="mt-4">
        <span className="label">{L("ملفات وصور", "Files and images")}</span>
        <Attachments ids={(f.files as string[]) ?? []} onChange={(files) => setF({ ...f, files })} />
      </div>
      <div className="mt-4">
        <span className="label">{L("من يستطيع قراءته (غيرك)", "Who may read it (besides you)")}</span>
        {people.data?.people.filter((p) => p.role !== "owner").length ? (
          <Checks
            options={people.data.people
              .filter((p) => p.role !== "owner")
              .map((p) => ({ id: p.id, label: `${p.displayName} (${T(ROLE_LABELS[p.role])})` }))}
            value={(f.readers as string[]) ?? []}
            onChange={(readers) => setF({ ...f, readers })}
          />
        ) : (
          <p className="text-sm text-ink-3">{L("لا أحد. تظهر هنا حسابات الطاقم فقط.", "Nobody. Only staff accounts appear here.")}</p>
        )}
      </div>
    </Dialog>
  );
}
function History({ item, onClose }: { item: Item; onClose: () => void }) {
  const { L } = useL();
  const d = useDates();
  const q = useApi<{ versions: { version: number; at: number; data: { title: string; body: string } }[] }>(`/vault/${item.id}/versions`);
  return (
    <Dialog wide icon="history" title={`${L("نسخ", "Versions of")} ${item.title}`} onClose={onClose}>
      {q.data ? (
        <ul className="space-y-2">
          {q.data.versions.map((v) => (
            <li key={v.version} className="raised p-3">
              <p className="mb-1 text-xs text-ink-3">
                v{v.version} · {d.full(v.at)}
              </p>
              <p className="font-medium">{v.data.title}</p>
              <Prose text={v.data.body.slice(0, 1500)} />
            </li>
          ))}
        </ul>
      ) : (
        <Loading rows={2} />
      )}
    </Dialog>
  );
}
function OwnerVault() {
  const { L } = useL();
  const d = useDates();
  const [text, setText] = useState("");
  const [st, setSt] = useState<"all" | Item["status"]>("all");
  const q = useApi<{ items: Item[] }>(`/vault?q=${encodeURIComponent(text)}`);
  const [edit, setEdit] = useState<Item | "new">();
  const [hist, setHist] = useState<Item>();
  const { busy, run } = useAction();
  const status = (i: Item, s: Item["status"]) =>
    void run(() => call("POST", `/vault/${i.id}/status`, { status: s })).then(() => q.reload());
  const items = q.data?.items.filter((i) => st === "all" || i.status === st) ?? [];
  return (
    <>
      <PageHead
        icon="lock"
        title={L("المعلومات الخاصة", "Private knowledge")}
        sub={L(
          "خزنتك أنت. لا تظهر في بحث أو قائمة أو مساعد أي شخص آخر، حتى الإدارة.",
          "Your own vault. It appears in nobody else's search, lists or assistant, not even the administration's.",
        )}
        actions={
          <button className="btn" onClick={() => setEdit("new")}>
            <Icon name="plus" size={15} />
            {L("إضافة", "Add")}
          </button>
        }
      />
      <div className="mb-4 flex flex-wrap gap-2">
        <input
          className="input min-w-[220px] flex-1"
          placeholder={L("بحث داخل الخزنة", "Search the vault")}
          aria-label={L("بحث", "Search")}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <Segments
          label={L("الحالة", "Status")}
          value={st}
          onChange={setSt}
          items={[
            { id: "all", label: L("الكل", "All") },
            ...(Object.keys(ST) as Item["status"][]).map((k) => ({ id: k, label: L(ST[k][0], ST[k][1]) })),
          ]}
        />
      </div>
      {q.error ? (
        <Failed error={q.error} />
      ) : !q.data ? (
        <Loading />
      ) : items.length ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {items.map((i) => (
            <Card
              key={i.id}
              title={i.title}
              icon="file"
              actions={<Badge tone={ST[i.status][2]}>{L(ST[i.status][0], ST[i.status][1])}</Badge>}
            >
              <p className="line-clamp-3 min-h-[3.5rem] text-sm text-ink-2">{i.description || i.body}</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                <span className="chip">{L(...(TYPE[i.type] ?? ["", ""]))}</span>
                {i.category && <span className="chip">{i.category}</span>}
                {i.concepts.slice(0, 4).map((c) => (
                  <span key={c} className="chip">
                    {c}
                  </span>
                ))}
              </div>
              <p className="mt-2 text-xs text-ink-3">
                v{i.version} · {d.date(i.updatedAt)} ·{" "}
                {i.readers.length ? `${i.readers.length} ${L("قارئ", "readers")}` : L("لك وحدك", "Only you")}
                {i.useForAi && ` · AI`}
              </p>
              <div className="mt-3 flex items-center gap-1 border-t border-hair pt-3">
                {i.status !== "approved" ? (
                  <button className="btn-line" disabled={busy} onClick={() => status(i, "approved")}>
                    {L("اعتماد", "Approve")}
                  </button>
                ) : (
                  <button className="btn-ghost" disabled={busy} onClick={() => status(i, "stopped")}>
                    {L("إيقاف الاستعمال", "Stop using")}
                  </button>
                )}
                <span className="ms-auto flex">
                  <IconBtn icon="edit" label={L("تحرير", "Edit")} onClick={() => setEdit(i)} />
                  <IconBtn icon="history" label={L("النسخ", "Versions")} onClick={() => setHist(i)} />
                  <IconBtn
                    icon="trash"
                    label={L("حذف", "Delete")}
                    onClick={() =>
                      void confirm({
                        title: L("حذف نهائي من الخزنة؟", "Delete from the vault for good?"),
                        text: i.title,
                        danger: true,
                        yes: L("حذف", "Delete"),
                      }).then(
                        async (ok) => void (ok !== false && (await run(() => call("DELETE", `/vault/${i.id}`)).then(() => q.reload()))),
                      )
                    }
                  />
                </span>
              </div>
            </Card>
          ))}
        </div>
      ) : (
        <Card>
          <Empty
            icon="lock"
            title={L("الخزنة فارغة", "The vault is empty")}
            text={L(
              "أضف قواعدك واستراتيجياتك وملفاتك الخاصة. تبدأ مسودة خاصة ولا يستعملها شيء قبل اعتمادك.",
              "Add your private rules, strategies and files. Each starts as a private draft and nothing uses it until you approve it.",
            )}
            action={
              <button className="btn" onClick={() => setEdit("new")}>
                {L("أول عنصر", "First item")}
              </button>
            }
          />
        </Card>
      )}
      <Note className="mt-4">
        {L(
          "المساعد يستعمل فقط العناصر المعتمدة التي فعّلت لها ذلك، وفي أسئلتك أنت وحدك.",
          "The assistant uses only approved items you switched on, and only for your own questions.",
        )}
      </Note>
      {edit && <Editor item={edit === "new" ? undefined : edit} onClose={() => setEdit(undefined)} onSaved={() => void q.reload()} />}
      {hist && <History item={hist} onClose={() => setHist(undefined)} />}
    </>
  );
}
function Shared() {
  const { L } = useL();
  const q = useApi<{ items: { id: string; title: string; description: string; body: string }[] }>("/shared-knowledge");
  return (
    <>
      <PageHead
        icon="lock"
        title={L("المعلومات الخاصة", "Private knowledge")}
        sub={L(
          "هذا القسم للمالك. يظهر لك هنا فقط ما شاركه معك بالاسم.",
          "This section is the owner's. Only what was shared with you by name appears here.",
        )}
      />
      {!q.data ? (
        <Loading rows={1} />
      ) : q.data.items.length ? (
        <div className="space-y-3">
          {q.data.items.map((i) => (
            <Card key={i.id} title={i.title} icon="file">
              <Prose text={i.body || i.description} />
            </Card>
          ))}
        </div>
      ) : (
        <Card>
          <Empty icon="lock" title={L("لا شيء مشترك معك", "Nothing is shared with you")} />
        </Card>
      )}
    </>
  );
}
export function VaultView() {
  const role = useApp((s) => s.user?.role);
  return <Private>{can(role, "vault.manage") ? <OwnerVault /> : <Shared />}</Private>;
}
