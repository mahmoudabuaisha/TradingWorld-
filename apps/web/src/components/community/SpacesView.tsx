"use client";
import { useEffect, useRef, useState } from "react";
import { SPACE_ROLE_LABELS, spaceRank, type SpaceRole } from "@tradingworld/shared";
import { ApiError, call, download } from "@/lib/client";
import { useApi } from "@/hooks/useApi";
import { useParam } from "@/hooks/useParam";
import { useApp } from "@/store/useApp";
import { Icon } from "../Icon";
import { FileImage, UploadButton } from "../ui/files";
import {
  Badge,
  Card,
  confirm,
  Dialog,
  Empty,
  Failed,
  Field,
  Loading,
  Note,
  NumInput,
  PageHead,
  Private,
  Switch,
  Tabs,
  toast,
  useAction,
  useDates,
  useL,
} from "../ui/kit";
import { WhenInput } from "../journal/trades";
import { IconBtn } from "../work/parts";
import { Composer, PostCard, PostPage, ReportDialog, Who, type Author, type Post } from "./posts";

interface Space {
  id: string;
  kind: "room" | "team";
  name: string;
  description: string;
  rules: string;
  cover?: string;
  archived?: boolean;
  role?: SpaceRole;
  members: number;
}
interface Member extends Author {
  id: string;
  spaceRole: SpaceRole;
  joinedAt: number;
}
interface Detail {
  space: Space;
  members: Member[];
  invites: { id: string; role: SpaceRole; expiresAt: number; maxUses: number; uses: number; hint: string }[];
  log: { at: number; action: string; detail?: string; by: string }[];
}
const LOG: Record<string, [string, string]> = {
  created: ["أُنشئت", "Created"],
  updated: ["تعديل", "Updated"],
  invited: ["دعوة", "Invited"],
  "invite revoked": ["إلغاء دعوة", "Invite revoked"],
  joined: ["انضم", "Joined"],
  left: ["غادر", "Left"],
  "removed a member": ["إزالة عضو", "Removed a member"],
  "role changed": ["تغيير دور", "Role changed"],
  "ownership transferred": ["نقل الملكية", "Ownership transferred"],
};
function SpaceDialog({
  kind,
  cur,
  onClose,
  onSaved,
}: {
  kind: "room" | "team";
  cur?: Space;
  onClose: () => void;
  onSaved: (id: string) => void;
}) {
  const { L } = useL();
  const [f, setF] = useState({ name: cur?.name ?? "", description: cur?.description ?? "", rules: cur?.rules ?? "", cover: cur?.cover });
  const { busy, run } = useAction();
  return (
    <Dialog
      title={cur ? L("تعديل", "Edit") : kind === "room" ? L("غرفة جديدة", "New room") : L("فريق جديد", "New team")}
      icon="community"
      onClose={onClose}
      footer={
        <button
          className="btn"
          disabled={busy || f.name.trim().length < 2}
          onClick={() =>
            void run(
              () =>
                cur ? call<{ space: Space }>("PATCH", `/spaces/${cur.id}`, f) : call<{ space: Space }>("POST", "/spaces", { kind, ...f }),
              L("حُفظ", "Saved"),
            ).then((r) => r && (onSaved(r.space.id), onClose()))
          }
        >
          {L("حفظ", "Save")}
        </button>
      }
    >
      <div className="space-y-3">
        <Field label={L("الاسم", "Name")}>
          <input className="input" maxLength={80} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
        </Field>
        <Field label={L("الوصف", "Description")}>
          <textarea
            className="input"
            rows={2}
            maxLength={1000}
            value={f.description}
            onChange={(e) => setF({ ...f, description: e.target.value })}
          />
        </Field>
        <Field label={L("القواعد", "Rules")}>
          <textarea className="input" rows={3} maxLength={2000} value={f.rules} onChange={(e) => setF({ ...f, rules: e.target.value })} />
        </Field>
        <UploadButton accept="image/*" onDone={(x) => setF({ ...f, cover: x.id })}>
          {f.cover ? L("تغيير الغلاف", "Change cover") : L("صورة غلاف", "Cover image")}
        </UploadButton>
      </div>
    </Dialog>
  );
}
function Chat({ id, lead }: { id: string; lead: boolean }) {
  const { L } = useL();
  const q = useApi<{ messages: { id: string; body: string; createdAt: number; author: Author; mine: boolean }[] }>(
    `/spaces/${id}/messages`,
    5000,
  );
  const [text, setText] = useState("");
  const [report, setReport] = useState<string>();
  const box = useRef<HTMLDivElement>(null);
  const { busy, run } = useAction();
  const last = q.data?.messages.at(-1)?.id;
  useEffect(() => {
    box.current?.scrollTo({ top: box.current.scrollHeight });
  }, [last]);
  return (
    <Card pad={false}>
      <div ref={box} className="h-[420px] space-y-4 overflow-y-auto p-4">
        {!q.data ? (
          <Loading rows={2} />
        ) : q.data.messages.length ? (
          q.data.messages.map((m) => (
            <div key={m.id} className={`group max-w-[85%] ${m.mine ? "ms-auto" : ""}`}>
              <div className="flex items-center gap-1">
                <Who a={m.author} at={m.createdAt} />
                {(m.mine || lead) && (
                  <IconBtn
                    icon="trash"
                    label={L("حذف", "Delete")}
                    onClick={() => void run(() => call("DELETE", `/spaces/${id}/messages/${m.id}`)).then(() => q.reload())}
                  />
                )}
                {!m.mine && <IconBtn icon="flag" label={L("إبلاغ", "Report")} onClick={() => setReport(m.id)} />}
              </div>
              <p
                className={`mt-1 whitespace-pre-line break-words rounded border px-3 py-2 text-sm leading-7 ${m.mine ? "border-accent-line bg-accent-wash" : "border-hair bg-raised"}`}
              >
                {m.body}
              </p>
            </div>
          ))
        ) : (
          <Empty icon="chat" title={L("لا رسائل بعد", "No messages yet")} />
        )}
      </div>
      <form
        className="flex gap-2 border-t border-hair p-3"
        onSubmit={(e) => {
          e.preventDefault();
          void run(() => call("POST", `/spaces/${id}/messages`, { body: text })).then((r) => r && (setText(""), void q.reload()));
        }}
      >
        <input
          className="input"
          maxLength={3000}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={L("اكتب رسالة", "Write a message")}
          aria-label={L("رسالة", "Message")}
        />
        <button className="btn" disabled={busy || !text.trim()} aria-label={L("إرسال", "Send")}>
          <Icon name="send" size={16} />
        </button>
      </form>
      {report && <ReportDialog target="message" id={report} onClose={() => setReport(undefined)} />}
    </Card>
  );
}
interface Meeting {
  id: string;
  title: string;
  topic: string;
  at: number;
  minutes: number;
  recording: boolean;
  summary: string;
  status: "scheduled" | "live" | "ended" | "cancelled";
  hasLink: boolean;
  host: Author;
  mine: boolean;
  joined: boolean;
  attendance: number;
  consents: number;
}
const MSTATUS: Record<Meeting["status"], [string, string]> = {
  scheduled: ["مجدول", "Scheduled"],
  live: ["جارٍ", "Live"],
  ended: ["انتهى", "Ended"],
  cancelled: ["ملغى", "Cancelled"],
};
function Meetings({ id, role }: { id: string; role: SpaceRole }) {
  const { L } = useL();
  const d = useDates();
  const q = useApi<{ meetings: Meeting[] }>(`/spaces/${id}/meetings`, 30_000);
  const [add, setAdd] = useState(false);
  const [f, setF] = useState({
    title: "",
    topic: "",
    at: Math.floor(Date.now() / 1000) + 86400,
    minutes: 60 as number | undefined,
    link: "",
    recording: false,
  });
  const [sum, setSum] = useState<{ id: string; text: string }>();
  const { busy, run } = useAction();
  const host = spaceRank(role) >= spaceRank("coach");
  const patch = (m: Meeting, body: object) => void run(() => call("PATCH", `/spaces/${id}/meetings/${m.id}`, body)).then(() => q.reload());
  const join = async (m: Meeting) => {
    let recording = false;
    if (m.recording) {
      const ok = await confirm({
        title: L("هذه الجلسة تُسجَّل", "This session is recorded"),
        text: L(
          "بدخولك توافق على تسجيل صوتك وصورتك إن فتحتهما. يمكنك الرفض وعدم الدخول.",
          "By joining you agree to your voice and video being recorded if you turn them on. You can decline and not join.",
        ),
        yes: L("أوافق وأدخل", "Agree and join"),
      });
      if (!ok) return;
      recording = true;
    }
    const r = await run(() => call<{ link: string | null }>("POST", `/spaces/${id}/meetings/${m.id}/join`, { recording }));
    if (!r) return;
    if (r.link) window.open(r.link, "_blank", "noopener,noreferrer");
    else
      toast(L("سُجل حضورك. المضيف لم يضف رابط الاجتماع بعد.", "Attendance recorded. The host hasn't added the meeting link yet."), "warn");
    void q.reload();
  };
  const list = [...(q.data?.meetings ?? [])].sort((a, b) => b.at - a.at);
  return (
    <div className="space-y-3">
      <Note>
        {L(
          "الصوت والفيديو يعملان حاليًا عبر رابط يضعه المضيف (Meet أو Zoom مثلًا). المنصة تدير الموعد والحضور وموافقة التسجيل.",
          "Audio and video currently run on a link the host adds (Meet or Zoom, for example). The platform handles scheduling, attendance and recording consent.",
        )}
      </Note>
      {host && (
        <button className="btn" onClick={() => setAdd(true)}>
          <Icon name="plus" size={16} />
          {L("جدولة اجتماع", "Schedule a meeting")}
        </button>
      )}
      {!q.data ? (
        <Loading rows={2} />
      ) : list.length ? (
        list.map((m) => (
          <div key={m.id} className="card p-4">
            <div className="flex flex-wrap items-center gap-2">
              <b>{m.title}</b>
              <Badge tone={m.status === "live" ? "up" : m.status === "scheduled" ? "gold" : undefined}>{L(...MSTATUS[m.status])}</Badge>
              {m.recording && <Badge tone="warn">{L("يُسجَّل بموافقة", "Recorded with consent")}</Badge>}
              <span className="ms-auto text-sm text-ink-2">
                {d.full(m.at)} · <span className="num">{m.minutes}</span> {L("د", "min")}
              </span>
            </div>
            {m.topic && <p className="mt-1 text-sm text-ink-2">{m.topic}</p>}
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span className="text-xs text-ink-3">
                {L("المضيف", "Host")} {m.host.displayName} · {L("الحضور", "Attendance")} <span className="num">{m.attendance}</span>
                {m.recording && ` · ${L("موافقات", "Consents")} ${m.consents}`}
              </span>
              <span className="ms-auto flex flex-wrap gap-2">
                {(m.status === "scheduled" || m.status === "live") && (
                  <button className="btn" disabled={busy} onClick={() => void join(m)}>
                    {m.joined ? L("دخول مجددًا", "Join again") : L("دخول", "Join")}
                  </button>
                )}
                {m.mine && m.status === "scheduled" && (
                  <>
                    <button className="btn-line" onClick={() => patch(m, { status: "live" })}>
                      {L("بدء", "Start")}
                    </button>
                    <button className="btn-ghost" onClick={() => patch(m, { status: "cancelled" })}>
                      {L("إلغاء", "Cancel")}
                    </button>
                  </>
                )}
                {m.mine && (m.status === "live" || m.status === "ended") && (
                  <button className="btn-line" onClick={() => setSum({ id: m.id, text: m.summary })}>
                    {m.status === "live" ? L("إنهاء وكتابة الملخص", "End and write summary") : L("تعديل الملخص", "Edit summary")}
                  </button>
                )}
              </span>
            </div>
            {m.summary && <p className="matte mt-3 whitespace-pre-line p-3 text-sm leading-7">{m.summary}</p>}
          </div>
        ))
      ) : (
        <Card>
          <Empty icon="calendar" title={L("لا اجتماعات", "No meetings")} />
        </Card>
      )}
      {add && (
        <Dialog
          title={L("اجتماع جديد", "New meeting")}
          icon="calendar"
          onClose={() => setAdd(false)}
          footer={
            <button
              className="btn"
              disabled={busy || f.title.trim().length < 2 || !f.at}
              onClick={() =>
                void run(
                  () =>
                    call("POST", `/spaces/${id}/meetings`, {
                      title: f.title,
                      topic: f.topic,
                      at: f.at * 1000,
                      minutes: f.minutes ?? 60,
                      link: f.link || undefined,
                      recording: f.recording,
                    }),
                  L("جُدول وأُبلغ الأعضاء", "Scheduled; members notified"),
                ).then((r) => r && (setAdd(false), void q.reload()))
              }
            >
              {L("جدولة", "Schedule")}
            </button>
          }
        >
          <div className="space-y-3">
            <Field label={L("العنوان", "Title")}>
              <input className="input" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
            </Field>
            <Field label={L("الموضوع", "Topic")}>
              <textarea className="input" rows={2} value={f.topic} onChange={(e) => setF({ ...f, topic: e.target.value })} />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label={L("الموعد", "When")}>
                <WhenInput value={f.at} set={(v) => setF({ ...f, at: (v as number) ?? 0 })} />
              </Field>
              <Field label={L("المدة (دقيقة)", "Minutes")}>
                <NumInput value={f.minutes} min={5} max={480} onChange={(minutes) => setF({ ...f, minutes })} />
              </Field>
            </div>
            <Field label={L("رابط الاجتماع (https)", "Meeting link (https)")}>
              <input
                className="input"
                dir="ltr"
                value={f.link}
                onChange={(e) => setF({ ...f, link: e.target.value })}
                placeholder="https://"
              />
            </Field>
            <Switch
              on={f.recording}
              onChange={(recording) => setF({ ...f, recording })}
              label={L("سيُسجَّل", "It will be recorded")}
              hint={L("لا يدخل أحد قبل موافقته الصريحة.", "Nobody joins before agreeing explicitly.")}
            />
          </div>
        </Dialog>
      )}
      {sum && (
        <Dialog
          title={L("ملخص الاجتماع", "Meeting summary")}
          icon="edit"
          onClose={() => setSum(undefined)}
          footer={
            <button
              className="btn"
              onClick={() =>
                void run(() => call("PATCH", `/spaces/${id}/meetings/${sum.id}`, { summary: sum.text, status: "ended" })).then(
                  (r) => r && (setSum(undefined), void q.reload()),
                )
              }
            >
              {L("حفظ", "Save")}
            </button>
          }
        >
          <textarea
            className="input"
            rows={8}
            maxLength={5000}
            value={sum.text}
            onChange={(e) => setSum({ ...sum, text: e.target.value })}
            aria-label={L("الملخص", "Summary")}
          />
        </Dialog>
      )}
    </div>
  );
}
function Files({ id, lead }: { id: string; lead: boolean }) {
  const { L } = useL();
  const d = useDates();
  const q = useApi<{
    files: { id: string; file: string; name: string; size: number; mime: string; createdAt: number; author: Author; mine: boolean }[];
  }>(`/spaces/${id}/files`);
  const { run } = useAction();
  return (
    <Card
      title={L("الملفات المشتركة", "Shared files")}
      icon="file"
      actions={
        <UploadButton
          onDone={(f) =>
            void run(() => call("POST", `/spaces/${id}/files`, { file: f.id }), L("أُضيف الملف", "File added")).then(() => q.reload())
          }
        >
          {L("رفع ملف", "Upload file")}
        </UploadButton>
      }
    >
      {!q.data ? (
        <Loading rows={1} />
      ) : q.data.files.length ? (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {q.data.files.map((f) => (
            <li key={f.id} className="raised overflow-hidden">
              {f.mime.startsWith("image/") ? (
                <FileImage id={f.file} alt={f.name} className="h-36 w-full object-cover" />
              ) : (
                <div className="grid h-36 place-items-center text-ink-3">
                  <Icon name="file" size={36} />
                </div>
              )}
              <div className="flex items-center gap-1 p-2">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm">{f.name}</span>
                  <span className="text-xs text-ink-3">
                    {f.author.displayName} · {d.date(f.createdAt)}
                  </span>
                </span>
                <IconBtn
                  icon="download"
                  label={L("تنزيل", "Download")}
                  onClick={() => void run(() => download(`/files/${f.file}`, f.name))}
                />
                {(f.mine || lead) && (
                  <IconBtn
                    icon="trash"
                    label={L("حذف", "Delete")}
                    onClick={() => void run(() => call("DELETE", `/spaces/${id}/files/${f.id}`)).then(() => q.reload())}
                  />
                )}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <Empty
          icon="file"
          title={L("لا ملفات", "No files")}
          text={L("لا يراها إلا أعضاء هذه المساحة.", "Only members of this space can see them.")}
        />
      )}
    </Card>
  );
}
interface Task {
  id: string;
  title: string;
  detail: string;
  assignee?: string;
  assigneeName?: string;
  due?: string;
  status: "todo" | "doing" | "review" | "done";
  feedback: string;
  private: boolean;
  mine: boolean;
}
const TSTATUS: Record<Task["status"], [string, string]> = {
  todo: ["للعمل", "To do"],
  doing: ["جارية", "Doing"],
  review: ["للمراجعة", "In review"],
  done: ["منجزة", "Done"],
};
function Tasks({ id, role, members }: { id: string; role: SpaceRole; members: Member[] }) {
  const { L } = useL();
  const d = useDates();
  const lead = spaceRank(role) >= spaceRank("coach");
  const q = useApi<{ tasks: Task[] }>(`/spaces/${id}/tasks`);
  const [edit, setEdit] = useState<Partial<Task>>();
  const { busy, run } = useAction();
  const save = () => {
    const { title, detail = "", assignee, due, status = "todo", feedback = "", private: p = false } = edit!;
    const body = { title, detail, assignee: assignee || undefined, due: due || undefined, status, feedback, private: p };
    void run(
      () => (edit!.id ? call("PATCH", `/spaces/${id}/tasks/${edit!.id}`, body) : call("POST", `/spaces/${id}/tasks`, body)),
      L("حُفظت المهمة", "Task saved"),
    ).then((r) => r && (setEdit(undefined), void q.reload()));
  };
  return (
    <>
      {lead && (
        <button className="btn mb-3" onClick={() => setEdit({ title: "", status: "todo" })}>
          <Icon name="plus" size={16} />
          {L("مهمة أو واجب", "Task or assignment")}
        </button>
      )}
      {!q.data ? (
        <Loading />
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          {(Object.keys(TSTATUS) as Task["status"][]).map((s) => (
            <section key={s} className="matte p-3">
              <h3 className="mb-2 flex justify-between text-sm font-semibold">
                {L(...TSTATUS[s])} <span className="num text-ink-3">{q.data!.tasks.filter((t) => t.status === s).length}</span>
              </h3>
              <ul className="space-y-2">
                {q
                  .data!.tasks.filter((t) => t.status === s)
                  .map((t) => (
                    <li key={t.id} className="card p-3">
                      <button
                        className="text-start text-sm font-semibold hover:text-accent-ink"
                        disabled={!lead}
                        onClick={() => setEdit(t)}
                      >
                        {t.title}
                      </button>
                      {t.detail && <p className="mt-1 line-clamp-3 text-xs text-ink-2">{t.detail}</p>}
                      <p className="mt-1.5 text-xs text-ink-3">
                        {t.assigneeName ?? L("بلا مسؤول", "Unassigned")} {t.due && `· ${d.plain(t.due)}`}{" "}
                        {t.private && <Icon name="lock" size={11} className="inline" />}
                      </p>
                      {t.feedback && <p className="mt-1.5 border-s-2 border-accent ps-2 text-xs">{t.feedback}</p>}
                      {(t.mine || lead) && (
                        <select
                          className="input mt-2 !h-9 text-xs"
                          value={t.status}
                          aria-label={L("الحالة", "Status")}
                          onChange={(e) =>
                            void run(() => call("PATCH", `/spaces/${id}/tasks/${t.id}`, { status: e.target.value })).then(() => q.reload())
                          }
                        >
                          {(Object.keys(TSTATUS) as Task["status"][])
                            .filter((x) => lead || x !== "done")
                            .map((x) => (
                              <option key={x} value={x}>
                                {L(...TSTATUS[x])}
                              </option>
                            ))}
                        </select>
                      )}
                    </li>
                  ))}
              </ul>
            </section>
          ))}
        </div>
      )}
      {edit && (
        <Dialog
          title={edit.id ? L("تعديل المهمة", "Edit task") : L("مهمة جديدة", "New task")}
          icon="check"
          onClose={() => setEdit(undefined)}
          footer={
            <>
              {edit.id && (
                <button
                  className="btn-ghost me-auto"
                  onClick={() =>
                    void run(() => call("DELETE", `/spaces/${id}/tasks/${edit.id}`)).then(() => (setEdit(undefined), void q.reload()))
                  }
                >
                  {L("حذف", "Delete")}
                </button>
              )}
              <button className="btn" disabled={busy || !edit.title?.trim()} onClick={save}>
                {L("حفظ", "Save")}
              </button>
            </>
          }
        >
          <div className="grid grid-cols-2 gap-3">
            <Field label={L("العنوان", "Title")} className="col-span-2">
              <input className="input" value={edit.title ?? ""} onChange={(e) => setEdit({ ...edit, title: e.target.value })} />
            </Field>
            <Field label={L("التفاصيل", "Details")} className="col-span-2">
              <textarea
                className="input"
                rows={3}
                value={edit.detail ?? ""}
                onChange={(e) => setEdit({ ...edit, detail: e.target.value })}
              />
            </Field>
            <Field label={L("المسؤول", "Assigned to")}>
              <select className="input" value={edit.assignee ?? ""} onChange={(e) => setEdit({ ...edit, assignee: e.target.value })}>
                <option value="">—</option>
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.displayName}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={L("الموعد", "Due")}>
              <input className="input" type="date" value={edit.due ?? ""} onChange={(e) => setEdit({ ...edit, due: e.target.value })} />
            </Field>
            <Field label={L("ملاحظات المدرب", "Coach's feedback")} className="col-span-2">
              <textarea
                className="input"
                rows={2}
                value={edit.feedback ?? ""}
                onChange={(e) => setEdit({ ...edit, feedback: e.target.value })}
              />
            </Field>
            <div className="col-span-2">
              <Switch
                on={!!edit.private}
                onChange={(p) => setEdit({ ...edit, private: p })}
                label={L("خاصة", "Private")}
                hint={L("يراها المسؤول عنها والمدربون فقط.", "Seen by its assignee and the coaches only.")}
              />
            </div>
          </div>
        </Dialog>
      )}
    </>
  );
}
function People({ d: x, reload, onLeft }: { d: Detail; reload: () => void; onLeft: () => void }) {
  const { L, T } = useL();
  const d = useDates();
  const me = useApp((s) => s.user?.id);
  const { space, members, invites, log } = x;
  const rank = spaceRank(space.role!);
  const lead = rank >= spaceRank("moderator");
  const manage = rank >= spaceRank("manager");
  const [inv, setInv] = useState<{ role: SpaceRole; hours: number; maxUses: number | undefined }>();
  const [code, setCode] = useState<string>();
  const { busy, run } = useAction();
  const below = (Object.keys(SPACE_ROLE_LABELS) as SpaceRole[]).filter((r) => spaceRank(r) < rank);
  const link = code && `${window.location.origin}/community/${space.kind === "team" ? "teams" : "rooms"}?invite=${code}`;
  return (
    <div className="space-y-4">
      <Card
        title={`${L("الأعضاء", "Members")} (${members.length})`}
        icon="user"
        actions={
          lead && (
            <button className="btn" onClick={() => setInv({ role: "member", hours: 72, maxUses: 1 })}>
              {L("دعوة", "Invite")}
            </button>
          )
        }
      >
        <ul className="divide-y divide-hair">
          {members.map((m) => (
            <li key={m.id} className="flex flex-wrap items-center gap-2 py-2">
              <Who a={m} />
              <span className="ms-auto flex items-center gap-2">
                {manage && spaceRank(m.spaceRole) < rank && m.id !== me ? (
                  <select
                    className="input !h-9 w-32 text-xs"
                    value={m.spaceRole}
                    aria-label={L("الدور", "Role")}
                    onChange={(e) =>
                      void run(() => call("PATCH", `/spaces/${space.id}/members/${m.id}`, { role: e.target.value })).then(reload)
                    }
                  >
                    {below.map((r) => (
                      <option key={r} value={r}>
                        {T(SPACE_ROLE_LABELS[r])}
                      </option>
                    ))}
                  </select>
                ) : (
                  <Badge tone={m.spaceRole === "owner" ? "gold" : undefined}>{T(SPACE_ROLE_LABELS[m.spaceRole])}</Badge>
                )}
                {space.role === "owner" && m.id !== me && (
                  <button
                    className="btn-ghost"
                    onClick={() =>
                      void confirm({
                        title: L("نقل الملكية؟", "Transfer ownership?"),
                        text: m.displayName,
                        yes: L("نقل", "Transfer"),
                        danger: true,
                      }).then(
                        (ok) => ok && void run(() => call("PATCH", `/spaces/${space.id}/members/${m.id}`, { role: "owner" })).then(reload),
                      )
                    }
                  >
                    {L("نقل الملكية", "Make owner")}
                  </button>
                )}
                {lead && spaceRank(m.spaceRole) < rank && m.id !== me && (
                  <IconBtn
                    icon="close"
                    label={L("إزالة", "Remove")}
                    onClick={() => void run(() => call("DELETE", `/spaces/${space.id}/members/${m.id}`)).then(reload)}
                  />
                )}
              </span>
            </li>
          ))}
        </ul>
        {space.role !== "owner" && (
          <button
            className="btn-danger mt-3"
            onClick={() =>
              void confirm({
                title: L("مغادرة؟", "Leave?"),
                text: L("تفقد الوصول فورًا إلى الرسائل والملفات.", "You lose access to messages and files at once."),
                yes: L("مغادرة", "Leave"),
                danger: true,
              }).then((ok) => ok && void run(() => call("DELETE", `/spaces/${space.id}/members/me`)).then((r) => r && onLeft()))
            }
          >
            {L("مغادرة", "Leave")}
          </button>
        )}
      </Card>
      {lead && invites.length > 0 && (
        <Card title={L("دعوات مفتوحة", "Open invites")} icon="link">
          <ul className="space-y-2 text-sm">
            {invites.map((i) => (
              <li key={i.id} className="flex items-center gap-2">
                <span className="num">{i.hint}…</span> {T(SPACE_ROLE_LABELS[i.role])} ·{" "}
                <span className="num">
                  {i.uses}/{i.maxUses}
                </span>
                <span className="text-xs text-ink-3">
                  {L("تنتهي", "Expires")} {d.full(i.expiresAt)}
                </span>
                <span className="ms-auto">
                  <IconBtn
                    icon="trash"
                    label={L("إلغاء الدعوة", "Revoke")}
                    onClick={() => void run(() => call("DELETE", `/spaces/${space.id}/invites/${i.id}`)).then(reload)}
                  />
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}
      {log.length > 0 && (
        <Card title={L("سجل المساحة", "Space log")} icon="history">
          <ul className="max-h-64 space-y-1 overflow-y-auto text-xs text-ink-2">
            {log.map((l, i) => (
              <li key={i}>
                <span className="text-ink-3">{d.full(l.at)}</span> · {l.by} · {L(...(LOG[l.action] ?? [l.action, l.action]))} {l.detail}
              </li>
            ))}
          </ul>
        </Card>
      )}
      {inv && (
        <Dialog
          title={L("دعوة عضو", "Invite")}
          icon="link"
          onClose={() => (setInv(undefined), setCode(undefined))}
          footer={
            !code && (
              <button
                className="btn"
                disabled={busy}
                onClick={() =>
                  void run(() =>
                    call<{ code: string }>("POST", `/spaces/${space.id}/invites`, {
                      role: inv.role,
                      expiresIn: inv.hours,
                      maxUses: inv.maxUses ?? 1,
                    }),
                  ).then((r) => r && (setCode(r.code), reload()))
                }
              >
                {L("إنشاء رابط", "Create link")}
              </button>
            )
          }
        >
          {code ? (
            <div className="space-y-3">
              <Note tone="gold">{L("يظهر هذا الرابط مرة واحدة فقط. انسخه الآن.", "This link is shown once only. Copy it now.")}</Note>
              <input
                className="input"
                dir="ltr"
                readOnly
                value={link}
                onFocus={(e) => e.target.select()}
                aria-label={L("رابط الدعوة", "Invite link")}
              />
              <button
                className="btn w-full"
                onClick={() => void navigator.clipboard?.writeText(link!).then(() => toast(L("نُسخ", "Copied"), "up"))}
              >
                {L("نسخ الرابط", "Copy link")}
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-3">
              <Field label={L("الدور", "Role")}>
                <select className="input" value={inv.role} onChange={(e) => setInv({ ...inv, role: e.target.value as SpaceRole })}>
                  {below.map((r) => (
                    <option key={r} value={r}>
                      {T(SPACE_ROLE_LABELS[r])}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label={L("الصلاحية", "Valid for")}>
                <select className="input" value={inv.hours} onChange={(e) => setInv({ ...inv, hours: Number(e.target.value) })}>
                  <option value={24}>{L("يوم", "1 day")}</option>
                  <option value={72}>{L("3 أيام", "3 days")}</option>
                  <option value={168}>{L("أسبوع", "1 week")}</option>
                </select>
              </Field>
              <Field label={L("عدد الاستعمالات", "Uses")}>
                <NumInput value={inv.maxUses} min={1} max={500} onChange={(maxUses) => setInv({ ...inv, maxUses })} />
              </Field>
            </div>
          )}
        </Dialog>
      )}
    </div>
  );
}
function Feed({ id }: { id: string }) {
  const { L } = useL();
  const q = useApi<{ posts: Post[] }>(`/posts?space=${id}`);
  const [add, setAdd] = useState(false);
  const [open, setOpen] = useState<string>();
  if (open) return <PostPage id={open} onBack={() => (setOpen(undefined), void q.reload())} />;
  return (
    <div className="space-y-3">
      <button className="btn" onClick={() => setAdd(true)}>
        <Icon name="plus" size={16} />
        {L("منشور", "Post")}
      </button>
      {!q.data ? (
        <Loading rows={2} />
      ) : q.data.posts.length ? (
        q.data.posts.map((p) => <PostCard key={p.id} p={p} onOpen={() => setOpen(p.id)} onChange={() => void q.reload()} />)
      ) : (
        <Card>
          <Empty icon="community" title={L("لا منشورات بعد", "No posts yet")} />
        </Card>
      )}
      {add && <Composer space={id} onClose={() => setAdd(false)} onDone={() => void q.reload()} />}
    </div>
  );
}
function SpacePage({ id, onBack }: { id: string; onBack: () => void }) {
  const { L, T } = useL();
  const q = useApi<Detail>(`/spaces/${id}`);
  const [tab, setTab] = useParam("tab");
  const [edit, setEdit] = useState(false);
  if (q.error)
    return (
      <Card>
        <Empty
          icon="lock"
          title={L("غير متاحة", "Not available")}
          text={L("هذه المساحة غير موجودة أو لست عضوًا فيها.", "This space doesn't exist or you aren't a member.")}
          action={
            <button className="btn" onClick={onBack}>
              {L("رجوع", "Back")}
            </button>
          }
        />
      </Card>
    );
  if (!q.data) return <Loading />;
  const s = q.data.space;
  const role = s.role!;
  const team = s.kind === "team";
  const cur = tab ?? (team ? "tasks" : "chat");
  const lead = spaceRank(role) >= spaceRank("moderator");
  return (
    <>
      <div className="card mb-4 overflow-hidden">
        {s.cover && <FileImage id={s.cover} alt="" className="h-36 w-full object-cover" />}
        <div className="flex flex-wrap items-start gap-3 p-4">
          <button className="btn-icon" onClick={onBack} aria-label={L("رجوع", "Back")}>
            <Icon name="back" size={17} />
          </button>
          <div className="min-w-0 flex-1">
            <h1 className="text-xl font-semibold">{s.name}</h1>
            <p className="text-sm text-ink-2">{s.description}</p>
          </div>
          <Badge tone="gold">{T(SPACE_ROLE_LABELS[role])}</Badge>
          {spaceRank(role) >= spaceRank("manager") && <IconBtn icon="settings" label={L("تعديل", "Edit")} onClick={() => setEdit(true)} />}
        </div>
        {s.rules && (
          <details className="border-t border-hair px-4 py-2 text-sm">
            <summary className="cursor-pointer">{L("قواعد المساحة", "Rules")}</summary>
            <p className="mt-2 whitespace-pre-line text-ink-2">{s.rules}</p>
          </details>
        )}
      </div>
      <Tabs
        value={cur}
        onChange={setTab}
        items={[
          ...(team ? [{ id: "tasks", label: L("المهام", "Tasks"), icon: "check" as const }] : []),
          { id: "chat", label: L("المحادثة", "Chat"), icon: "chat" },
          { id: "posts", label: L("المنشورات", "Posts"), icon: "community" },
          { id: "meetings", label: L("الاجتماعات", "Meetings"), icon: "calendar" },
          { id: "files", label: L("الملفات", "Files"), icon: "file" },
          { id: "people", label: L("الأعضاء", "Members"), icon: "user" },
        ]}
      />
      <div className="mt-4">
        {cur === "tasks" && team && <Tasks id={id} role={role} members={q.data.members} />}
        {cur === "chat" && <Chat id={id} lead={lead} />}
        {cur === "posts" && <Feed id={id} />}
        {cur === "meetings" && <Meetings id={id} role={role} />}
        {cur === "files" && <Files id={id} lead={lead} />}
        {cur === "people" && <People d={q.data} reload={() => void q.reload()} onLeft={onBack} />}
      </div>
      {edit && <SpaceDialog kind={s.kind} cur={s} onClose={() => setEdit(false)} onSaved={() => void q.reload()} />}
    </>
  );
}
function Inner({ kind }: { kind: "room" | "team" }) {
  const { L, T } = useL();
  const [id, setId] = useParam("id");
  const [invite, setInvite] = useParam("invite");
  const [code, setCode] = useState("");
  const q = useApi<{ spaces: Space[]; limit: Record<"room" | "team", number> }>(`/spaces?kind=${kind}`);
  const [add, setAdd] = useState(false);
  const { busy, run } = useAction();
  const room = kind === "room";
  const join = (c: string) => {
    // a pasted link or the bare code
    const x = /invite=([\w-]+)/.exec(c)?.[1] ?? c.trim();
    void run(async () => {
      try {
        return await call<{ space: Space }>("POST", `/invites/${encodeURIComponent(x)}`, {});
      } catch (e) {
        if (e instanceof ApiError && e.code === "INVITE_EXPIRED")
          throw new Error(L("الدعوة منتهية أو مستخدمة. اطلب رابطًا جديدًا.", "The invite has expired or was used. Ask for a new link."));
        throw e;
      }
    }).then((r) => {
      setInvite(undefined);
      if (r) {
        setCode("");
        void q.reload();
        setId(r.space.id);
      }
    });
  };
  if (id) return <SpacePage id={id} onBack={() => (setId(undefined), void q.reload())} />;
  return (
    <>
      <PageHead
        icon={room ? "camera" : "user"}
        title={room ? L("الغرف والاجتماعات", "Rooms and meetings") : L("الفرق", "Teams")}
        sub={
          room
            ? L(
                "غرف بدعوة: محادثة واجتماعات وحضور، والتسجيل بموافقة كل مشارك.",
                "Invite-only rooms: chat, meetings and attendance; recording only with each person's consent.",
              )
            : L(
                "أدوار ومهام وملفات. كل فريق معزول، ومن يغادر يفقد الوصول فورًا.",
                "Roles, tasks and files. Each team is isolated, and leaving ends access at once.",
              )
        }
        actions={
          <button className="btn" onClick={() => setAdd(true)}>
            <Icon name="plus" size={16} />
            {room ? L("غرفة جديدة", "New room") : L("فريق جديد", "New team")}
          </button>
        }
      />
      {invite && (
        <div className="card mb-4 flex flex-wrap items-center gap-3 border-accent-line p-4">
          <Icon name="link" size={18} className="text-accent" />
          {L("وصلتك دعوة للانضمام.", "You have been invited to join.")}
          <button className="btn ms-auto" disabled={busy} onClick={() => join(invite)}>
            {L("قبول الدعوة", "Accept invite")}
          </button>
        </div>
      )}
      <div className="grid gap-4 lg:grid-cols-[1fr_300px]">
        <div>
          {q.error ? (
            <Failed error={q.error} retry={() => void q.reload()} />
          ) : !q.data ? (
            <Loading />
          ) : q.data.spaces.length ? (
            <ul className="grid gap-3 sm:grid-cols-2">
              {q.data.spaces.map((s) => (
                <li key={s.id}>
                  <button className="tile w-full overflow-hidden !p-0 text-start" onClick={() => setId(s.id)}>
                    {s.cover ? (
                      <FileImage id={s.cover} alt="" className="h-24 w-full object-cover" />
                    ) : (
                      <div className="h-2 bg-gradient-to-r from-accent/60 to-transparent" />
                    )}
                    <span className="block p-4">
                      <span className="flex items-center gap-2 font-semibold">
                        {s.name}
                        <Badge tone="gold">{T(SPACE_ROLE_LABELS[s.role!])}</Badge>
                      </span>
                      <span className="mt-1 line-clamp-2 block text-sm text-ink-2">{s.description}</span>
                      <span className="mt-2 block text-xs text-ink-3">
                        <span className="num">{s.members}</span> {L("عضو", "members")}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <Card>
              <Empty
                icon="community"
                title={room ? L("لست في أي غرفة", "You aren't in any room") : L("لست في أي فريق", "You aren't in any team")}
                text={L("أنشئ واحدة أو انضم برابط دعوة.", "Create one or join with an invite link.")}
              />
            </Card>
          )}
        </div>
        <Card title={L("انضم بدعوة", "Join with an invite")} icon="link">
          <input
            className="input"
            dir="ltr"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder={L("الرابط أو الرمز", "Link or code")}
            aria-label={L("رابط الدعوة", "Invite link")}
          />
          <button className="btn-line mt-2 w-full" disabled={busy || code.trim().length < 6} onClick={() => join(code)}>
            {L("انضمام", "Join")}
          </button>
        </Card>
      </div>
      {add && <SpaceDialog kind={kind} onClose={() => setAdd(false)} onSaved={(x) => (void q.reload(), setId(x))} />}
    </>
  );
}
export const RoomsView = () => (
  <Private>
    <Inner kind="room" />
  </Private>
);
export const TeamsView = () => (
  <Private>
    <Inner kind="team" />
  </Private>
);
