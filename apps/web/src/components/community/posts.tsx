"use client";
import { useState } from "react";
import Link from "next/link";
import { can, CHANNELS, REPORT_REASONS, type ChannelId, type Role } from "@tradingworld/shared";
import { call } from "@/lib/client";
import { useApi } from "@/hooks/useApi";
import { useParam } from "@/hooks/useParam";
import { useRecords } from "@/hooks/useRecords";
import { useApp } from "@/store/useApp";
import { Icon } from "../Icon";
import { Attachments, Avatar, FileImage } from "../ui/files";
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
  PageHead,
  Segments,
  TagsInput,
  useAction,
  useDates,
  useL,
} from "../ui/kit";
import { SymbolSelect } from "../ui/form";
import { BookmarkBtn } from "../learn/library";
import { IconBtn, RecordSelect } from "../work/parts";

export interface Author {
  username?: string;
  displayName: string;
  member?: string;
  role?: Role;
  verified?: boolean;
  avatar?: string;
}
export interface Post {
  id: string;
  channel?: ChannelId;
  title: string;
  body: string;
  tags: string[];
  symbol?: string;
  timeframe?: string;
  context?: "example" | "live";
  files: string[];
  shared?: { kind: string; symbol?: string; timeframe?: string; title?: string; caption?: string; summary?: string };
  edited: boolean;
  createdAt: number;
  author: Author;
  mine: boolean;
  likes: number;
  comments: number;
  liked: boolean;
}
interface Comment {
  id: string;
  body: string;
  replyTo?: string;
  createdAt: number;
  author: Author;
  mine: boolean;
}
const STAFF: Partial<Record<Role, [string, string]>> = {
  owner: ["المالك", "Owner"],
  admin: ["الإدارة", "Admin"],
  moderator: ["مشرف", "Moderator"],
  coach: ["مدرب", "Coach"],
};
export function Who({ a, at }: { a: Author; at?: number }) {
  const { L } = useL();
  const d = useDates();
  const badge = a.role && STAFF[a.role];
  const body = (
    <>
      <Avatar name={a.displayName} file={a.avatar} size={32} />
      <span className="min-w-0">
        <span className="flex items-center gap-1.5 text-sm font-semibold">
          <span className="truncate">{a.displayName}</span>
          {a.verified && <Icon name="check" size={13} className="text-ink-2" />}
          {badge && <Badge>{L(...badge)}</Badge>}
        </span>
        <span className="flex flex-wrap gap-x-2 text-xs text-ink-2">
          {a.username && <bdi dir="ltr">@{a.username}</bdi>} {at ? <bdi>{d.full(at)}</bdi> : null}
        </span>
      </span>
    </>
  );
  return a.username ? (
    <Link className="flex min-w-0 items-center gap-2.5" href={`/u/${a.username}`}>
      {body}
    </Link>
  ) : (
    <span className="flex min-w-0 items-center gap-2.5">{body}</span>
  );
}
type ReportTarget = "post" | "comment" | "user" | "message";
export function ReportDialog({ target, id, onClose }: { target: ReportTarget; id: string; onClose: () => void }) {
  const { L, T } = useL();
  const [reason, setReason] = useState<keyof typeof REPORT_REASONS>("spam");
  const [detail, setDetail] = useState("");
  const { busy, run } = useAction();
  return (
    <Dialog
      title={L("إبلاغ", "Report")}
      onClose={onClose}
      footer={
        <button
          className="btn"
          disabled={busy}
          onClick={() =>
            void run(
              () => call("POST", "/reports", { target, id, reason, detail }),
              L(
                "وصل بلاغك للإشراف. هويتك لا تظهر للطرف الآخر.",
                "Your report reached the moderators. The other person can't see who reported.",
              ),
            ).then((r) => r && onClose())
          }
        >
          {L("إرسال البلاغ", "Send report")}
        </button>
      }
    >
      <Field label={L("السبب", "Reason")}>
        <select className="input" value={reason} onChange={(e) => setReason(e.target.value as keyof typeof REPORT_REASONS)}>
          {(Object.keys(REPORT_REASONS) as (keyof typeof REPORT_REASONS)[]).map((k) => (
            <option key={k} value={k}>
              {T(REPORT_REASONS[k])}
            </option>
          ))}
        </select>
      </Field>
      <Field label={L("تفاصيل", "Details")} className="mt-3">
        <textarea className="input" rows={3} maxLength={1000} value={detail} onChange={(e) => setDetail(e.target.value)} />
      </Field>
    </Dialog>
  );
}
export function Composer({
  channel: c0,
  space,
  onDone,
  onClose,
}: {
  channel?: ChannelId;
  space?: string;
  onDone: () => void;
  onClose: () => void;
}) {
  const { L, ar } = useL();
  const [f, setF] = useState({
    channel: c0 ?? ("qa" as ChannelId),
    title: "",
    body: "",
    tags: [] as string[],
    symbol: "",
    context: "" as "" | "example" | "live",
    files: [] as string[],
    analysis: undefined as string | undefined,
    snapshot: undefined as string | undefined,
  });
  const { busy, run } = useAction();
  const send = () =>
    void run(
      () =>
        call("POST", "/posts", {
          channel: space ? undefined : f.channel,
          space,
          title: f.title,
          body: f.body,
          tags: f.tags,
          symbol: f.symbol || undefined,
          context: f.context || undefined,
          files: f.files,
          shared: f.analysis ? { kind: "analysis", id: f.analysis } : f.snapshot ? { kind: "snapshot", id: f.snapshot } : undefined,
        }),
      L("نُشر", "Posted"),
    ).then((r) => r && (onDone(), onClose()));
  return (
    <Dialog
      wide
      title={L("منشور جديد", "New post")}
      onClose={onClose}
      footer={
        <button className="btn" disabled={busy || !f.body.trim()} onClick={send}>
          {L("نشر", "Post")}
        </button>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        {!space && (
          <Field label={L("القسم", "Channel")}>
            <select className="input" value={f.channel} onChange={(e) => setF({ ...f, channel: e.target.value as ChannelId })}>
              {CHANNELS.map((c) => (
                <option key={c.id} value={c.id}>
                  {ar ? c.ar : c.en}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label={L("العنوان", "Title")}>
          <input className="input" maxLength={200} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
        </Field>
        <Field label={L("النص", "Text")} className="sm:col-span-2">
          <textarea className="input" rows={6} maxLength={10000} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} />
        </Field>
        <Field label={L("الأصل", "Instrument")}>
          <SymbolSelect value={f.symbol} optional onChange={(symbol) => setF({ ...f, symbol })} />
        </Field>
        <Field label={L("نوع التحليل", "What it is")}>
          <select className="input" value={f.context} onChange={(e) => setF({ ...f, context: e.target.value as typeof f.context })}>
            <option value="">—</option>
            <option value="example">{L("مثال تعليمي", "An example for learning")}</option>
            <option value="live">{L("نظرة على السوق الآن", "A look at the market now")}</option>
          </select>
        </Field>
        <Field label={L("مشاركة تحليل محفوظ", "Share a saved analysis")}>
          <RecordSelect kind="analysis" value={f.analysis} onChange={(analysis) => setF({ ...f, analysis, snapshot: undefined })} />
        </Field>
        <Field label={L("أو لقطة شارت", "Or a chart snapshot")}>
          <RecordSelect kind="snapshot" value={f.snapshot} onChange={(snapshot) => setF({ ...f, snapshot, analysis: undefined })} />
        </Field>
        <Field label={L("وسوم", "Tags")} className="sm:col-span-2">
          <TagsInput value={f.tags} onChange={(tags) => setF({ ...f, tags })} />
        </Field>
        <div className="sm:col-span-2">
          <span className="label">{L("صور (حتى 4)", "Images (up to 4)")}</span>
          <Attachments ids={f.files} onChange={(files) => setF({ ...f, files: files.slice(0, 4) })} />
        </div>
      </div>
      <Note className="mt-3">
        {L(
          "ممنوع: وعود الربح، التوصيات المدفوعة، وانتحال الهوية. لا يُرفق أي شيء من سجلك أو رصيدك تلقائيًا.",
          "Not allowed: profit promises, paid signals and impersonation. Nothing from your journal or balance is attached by itself.",
        )}
      </Note>
    </Dialog>
  );
}
export function PostCard({ p, onOpen, onChange, full }: { p: Post; onOpen?: () => void; onChange: () => void; full?: boolean }) {
  const { L, ar } = useL();
  const token = useApp((s) => s.token);
  const [report, setReport] = useState(false);
  const [like, setLike] = useState({ on: p.liked, n: p.likes });
  const { run } = useAction();
  const ch = CHANNELS.find((c) => c.id === p.channel);
  return (
    <article className={full ? "" : "border-b border-hair pb-6"}>
      {p.title &&
        (onOpen ? (
          <h2>
            <button className="text-start text-xl font-semibold leading-8 underline-offset-4 hover:underline" onClick={onOpen}>
              {p.title}
            </button>
          </h2>
        ) : (
          <h1 className="text-2xl font-semibold leading-10">{p.title}</h1>
        ))}
      <p className={`mt-1 whitespace-pre-line break-words text-base leading-[1.85] ${full ? "" : "line-clamp-6"}`}>{p.body}</p>
      {p.shared && (
        <div className="mt-3 border-s-2 border-control ps-3 text-sm">
          <b className="font-semibold">{p.shared.title ?? p.shared.caption ?? L("تحليل مرفق", "Attached analysis")}</b>{" "}
          <bdi className="num text-ink-2">{[p.shared.symbol, p.shared.timeframe].filter(Boolean).join(" ")}</bdi>
          {p.shared.summary && <p className="text-ink-2">{p.shared.summary}</p>}
        </div>
      )}
      {p.files.length > 0 && (
        <div className={`mt-4 grid gap-2 ${p.files.length > 1 ? "grid-cols-2" : ""}`}>
          {p.files.map((x) => (
            <FileImage
              key={x}
              id={x}
              alt={p.title || L("صورة مرفقة", "Attached image")}
              className="max-h-[420px] w-full rounded object-cover"
            />
          ))}
        </div>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-2">
        {ch && <span className="font-semibold text-ink">{ar ? ch.ar : ch.en}</span>}
        {p.symbol && (
          <Link className="underline underline-offset-4" href={`/chart?symbol=${p.symbol}`}>
            <bdi>
              {p.symbol} {p.timeframe}
            </bdi>
          </Link>
        )}
        {p.context && (
          <span className={p.context === "live" ? "text-warn-ink" : ""}>
            {p.context === "live" ? L("نظرة حالية", "Current view") : L("مثال تعليمي", "Example")}
          </span>
        )}
        {p.edited && <span>{L("معدّل", "edited")}</span>}
        {p.tags.map((t) => (
          <bdi key={t}>#{t}</bdi>
        ))}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-1">
        <Who a={p.author} at={p.createdAt} />
        <span className="ms-auto flex items-center">
          <button
            className={`btn-ghost ${like.on ? "!text-ink" : ""}`}
            disabled={!token}
            aria-pressed={like.on}
            onClick={() =>
              void run(() => call<{ liked: boolean; likes: number }>("POST", `/posts/${p.id}/like`, {})).then(
                (r) => r && setLike({ on: r.liked, n: r.likes }),
              )
            }
          >
            <Icon name="heart" size={15} className={like.on ? "fill-current" : ""} />
            <span className="num">{like.n}</span>
            <span className="sr-only">{L("إعجاب", "Like")}</span>
          </button>
          <button className="btn-ghost" onClick={onOpen}>
            <Icon name="chat" size={15} />
            <span className="num">{p.comments}</span>
            <span className="sr-only">{L("تعليقات", "Comments")}</span>
          </button>
          <BookmarkBtn type="post" target={p.id} title={p.title || p.body.slice(0, 80)} />
          {p.mine ? (
            <IconBtn
              icon="trash"
              label={L("حذف", "Delete")}
              onClick={() =>
                void confirm({ title: L("حذف المنشور؟", "Delete the post?"), text: "", yes: L("حذف", "Delete"), danger: true }).then(
                  (ok) => ok && void run(() => call("DELETE", `/posts/${p.id}`)).then(onChange),
                )
              }
            />
          ) : (
            token && <IconBtn icon="flag" label={L("إبلاغ", "Report")} onClick={() => setReport(true)} />
          )}
        </span>
      </div>
      {report && <ReportDialog target="post" id={p.id} onClose={() => setReport(false)} />}
    </article>
  );
}
export function PostPage({ id, onBack }: { id: string; onBack: () => void }) {
  const { L } = useL();
  const token = useApp((s) => s.token);
  const q = useApi<{ post: Post; comments: Comment[] }>(`/posts/${id}`);
  const [text, setText] = useState("");
  const [reply, setReply] = useState<Comment>();
  const [report, setReport] = useState<string>();
  const { busy, run } = useAction();
  if (q.error) return <Failed error={q.error} retry={() => void q.reload()} />;
  if (!q.data) return <Loading />;
  const list = q.data.comments;
  const row = (c: Comment, child?: boolean) => (
    <li key={c.id} className={child ? "ms-8 border-s border-hair ps-3" : ""}>
      <div className="flex items-start gap-2">
        <Who a={c.author} at={c.createdAt} />
        <span className="ms-auto flex">
          {token && !child && <IconBtn icon="chat" label={L("رد", "Reply")} onClick={() => setReply(c)} />}
          {c.mine ? (
            <IconBtn
              icon="trash"
              label={L("حذف", "Delete")}
              onClick={() => void run(() => call("DELETE", `/comments/${c.id}`)).then(() => q.reload())}
            />
          ) : (
            token && <IconBtn icon="flag" label={L("إبلاغ", "Report")} onClick={() => setReport(c.id)} />
          )}
        </span>
      </div>
      <p className="mt-1 whitespace-pre-line break-words text-sm leading-7">{c.body}</p>
    </li>
  );
  return (
    <div className="mx-auto max-w-[680px]">
      <button className="btn-ghost mb-3" onClick={onBack}>
        <Icon name="back" size={15} />
        {L("رجوع", "Back")}
      </button>
      <PostCard full p={q.data.post} onChange={onBack} />
      <Card className="mt-8" title={`${L("التعليقات", "Comments")} (${list.length})`}>
        <ul className="space-y-4">
          {list
            .filter((c) => !c.replyTo || !list.some((x) => x.id === c.replyTo))
            .flatMap((c) => [row(c), ...list.filter((x) => x.replyTo === c.id).map((x) => row(x, true))])}
        </ul>
        {token ? (
          <form
            className="mt-4 border-t border-hair pt-3"
            onSubmit={(e) => {
              e.preventDefault();
              void run(() => call("POST", `/posts/${id}/comments`, { body: text, replyTo: reply?.id })).then(
                (r) => r && (setText(""), setReply(undefined), void q.reload()),
              );
            }}
          >
            {reply && (
              <p className="mb-1 flex items-center gap-2 text-xs text-ink-2">
                {L("رد على", "Replying to")} {reply.author.displayName}
                <button type="button" className="underline" onClick={() => setReply(undefined)}>
                  {L("إلغاء", "Cancel")}
                </button>
              </p>
            )}
            <textarea
              className="input"
              rows={3}
              maxLength={3000}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={L("اكتب تعليقًا", "Write a comment")}
              aria-label={L("تعليق", "Comment")}
            />
            <button className="btn-line mt-2" disabled={busy || !text.trim()}>
              {L("إرسال", "Send")}
            </button>
          </form>
        ) : (
          <p className="mt-3 text-sm text-ink-2">
            <Link className="underline" href="/login">
              {L("سجّل الدخول للتعليق", "Sign in to comment")}
            </Link>
          </p>
        )}
      </Card>
      {report && <ReportDialog target="comment" id={report} onClose={() => setReport(undefined)} />}
    </div>
  );
}
export function CommunityView() {
  const { L, ar } = useL();
  const user = useApp((s) => s.user);
  const [post, setPost] = useParam("post");
  const [ch, setCh] = useParam("channel");
  const [appeal, setAppeal] = useParam("appeal");
  const [text, setText] = useState("");
  const [mine, setMine] = useState<"all" | "mine" | "saved">("all");
  const [add, setAdd] = useState(false);
  const [why, setWhy] = useState("");
  const marks = useRecords("bookmark");
  const { busy, run } = useAction();
  const p = new URLSearchParams();
  if (ch) p.set("channel", ch);
  if (text.trim().length > 1) p.set("q", text.trim());
  if (mine === "mine") p.set("mine", "1");
  const q = useApi<{ posts: Post[]; more: boolean }>(`/posts?${p.toString()}`, 60_000);
  if (post) return <PostPage id={post} onBack={() => (setPost(undefined), void q.reload())} />;
  const saved = new Set(marks.items.filter((b) => b.data.type === "post").map((b) => b.data.target));
  const posts = (q.data?.posts ?? []).filter((x) => mine !== "saved" || saved.has(x.id));
  return (
    <>
      <PageHead
        title={L("المجتمع", "Community")}
        actions={
          <>
            {user && can(user.role as Role, "community.moderate") && (
              <Link className="btn-line" href="/admin?tab=reports">
                <Icon name="shield" size={15} />
                {L("الإشراف", "Moderation")}
              </Link>
            )}
            {user ? (
              <button className="btn" onClick={() => setAdd(true)}>
                <Icon name="plus" size={16} />
                {L("منشور جديد", "New post")}
              </button>
            ) : (
              <Link className="btn" href="/login">
                {L("سجّل الدخول للمشاركة", "Sign in to take part")}
              </Link>
            )}
          </>
        }
      />
      <div className="grid gap-x-12 gap-y-4 lg:grid-cols-[168px_minmax(0,680px)]">
        <aside className="min-w-0">
          <nav className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1 lg:flex-col" aria-label={L("الأقسام", "Channels")}>
            {[{ id: undefined, ar: "كل الأقسام", en: "All channels" }, ...CHANNELS].map((c) => (
              <button
                key={c.id ?? "all"}
                aria-current={ch === c.id ? "true" : undefined}
                className={`flex min-h-[36px] flex-none items-center whitespace-nowrap rounded px-2.5 text-sm hover:text-ink ${ch === c.id ? "bg-hover font-semibold text-ink" : "text-ink-2"}`}
                onClick={() => setCh(c.id)}
              >
                {ar ? c.ar : c.en}
              </button>
            ))}
            <span className="my-2 hidden border-t border-hair lg:block" />
            <Link
              className="flex min-h-[36px] flex-none items-center whitespace-nowrap rounded px-2.5 text-sm text-ink-2 hover:text-ink"
              href="/community/rooms"
            >
              {L("الغرف والاجتماعات", "Rooms and meetings")}
            </Link>
            <Link
              className="flex min-h-[36px] flex-none items-center whitespace-nowrap rounded px-2.5 text-sm text-ink-2 hover:text-ink"
              href="/community/teams"
            >
              {L("الفرق", "Teams")}
            </Link>
          </nav>
        </aside>
        <div className="min-w-0">
          <div className="mb-6 flex flex-wrap items-center gap-2">
            <input
              className="input min-w-[160px] flex-1"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={L("بحث في المنشورات", "Search posts")}
              aria-label={L("بحث", "Search")}
            />
            {user && (
              <Segments
                label={L("ما يظهر", "Show")}
                value={mine}
                onChange={setMine}
                items={[
                  { id: "all", label: L("الكل", "All") },
                  { id: "mine", label: L("منشوراتي", "Mine") },
                  { id: "saved", label: L("المحفوظة", "Saved") },
                ]}
              />
            )}
          </div>
          {q.error ? (
            <Failed error={q.error} retry={() => void q.reload()} />
          ) : !q.data ? (
            <Loading />
          ) : posts.length ? (
            <div className="space-y-6">
              {posts.map((x) => (
                <PostCard key={x.id} p={x} onOpen={() => setPost(x.id)} onChange={() => void q.reload()} />
              ))}
            </div>
          ) : (
            <Empty
              title={L("لا منشورات هنا بعد", "No posts here yet")}
              text={user ? L("ابدأ بسؤال أو شارك تحليلًا تعليميًا.", "Start with a question or share an example analysis.") : undefined}
            />
          )}
        </div>
      </div>
      {add && <Composer channel={ch as ChannelId | undefined} onClose={() => setAdd(false)} onDone={() => void q.reload()} />}
      {appeal && user && (
        <Dialog
          title={L("اعتراض على قرار إشراف", "Appeal a moderation decision")}
          onClose={() => setAppeal(undefined)}
          footer={
            <button
              className="btn"
              disabled={busy || why.trim().length < 5}
              onClick={() =>
                void run(() => call("POST", "/appeals", { text: why }), L("وصل اعتراضك", "Your appeal was sent")).then(
                  (r) => r && setAppeal(undefined),
                )
              }
            >
              {L("إرسال", "Send")}
            </button>
          }
        >
          <textarea
            className="input"
            rows={5}
            maxLength={2000}
            value={why}
            onChange={(e) => setWhy(e.target.value)}
            aria-label={L("سبب الاعتراض", "Why you appeal")}
          />
        </Dialog>
      )}
    </>
  );
}
