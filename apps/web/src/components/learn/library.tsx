"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import type { ContentKind } from "@tradingworld/shared";
import { call } from "@/lib/client";
import { useApi } from "@/hooks/useApi";
import { useParam } from "@/hooks/useParam";
import { useRecords } from "@/hooks/useRecords";
import { useApp } from "@/store/useApp";
import { Icon } from "../Icon";
import { Badge, Bar, Card, Empty, Failed, Loading, Note, PageHead, Prose, useAction, useDates, useL } from "../ui/kit";
import type { Words } from "../ui/form";
import { FileImage } from "../ui/files";

interface BiT {
  ar?: string;
  en?: string;
}
export interface ItemBrief {
  id: string;
  kind: ContentKind;
  title: BiT;
  summary: BiT;
  track: string;
  order: number;
  level: "beginner" | "intermediate" | "professional";
  topic: string;
  minutes: number;
  abbr: string;
  aliases: string[];
  tags: string[];
  schools: { school: string; text: BiT }[];
  related: string[];
  sources: { title: string; url?: string; date?: string; author?: string }[];
  reviewer: string;
  scope: BiT;
  views: { holder: string; text: BiT }[];
  files: string[];
  version: number;
  updatedAt: number;
  questions: number;
}
interface Item extends Omit<ItemBrief, "questions"> {
  body: BiT;
  example: BiT;
  exercise: BiT;
  questions: { id: string; text: BiT; options: BiT[] }[];
}
interface Prog {
  status: "started" | "completed";
  position: number;
  best: number;
  attempts: number;
}
export interface Library {
  items: ItemBrief[];
  progress: Record<string, Prog>;
}
export const LEVEL: Record<ItemBrief["level"], Words> = {
  beginner: ["مبتدئ", "Beginner"],
  intermediate: ["متوسط", "Intermediate"],
  professional: ["محترف", "Professional"],
};
export const TOPIC: Record<string, Words> = {
  basics: ["أساسيات", "Basics"],
  chart: ["الشارت", "Charts"],
  structure: ["البنية", "Structure"],
  zones: ["المناطق", "Zones"],
  liquidity: ["السيولة", "Liquidity"],
  risk: ["المخاطرة", "Risk"],
  mind: ["النفسية", "Mindset"],
  psychology: ["النفسية", "Mindset"],
  economy: ["الاقتصاد", "Economy"],
  sharia: ["شرعي", "Sharia"],
  testing: ["الاختبار", "Testing"],
  lab: ["المختبر", "Lab"],
  strategy: ["الاستراتيجيات", "Strategies"],
  markets: ["الأسواق", "Markets"],
  market: ["السوق", "Market"],
  indicators: ["المؤشرات", "Indicators"],
  sessions: ["الجلسات", "Sessions"],
  orders: ["الأوامر", "Orders"],
  execution: ["التنفيذ", "Execution"],
  analysis: ["التحليل", "Analysis"],
  ethics: ["أخلاقيات", "Ethics"],
  elliott: ["إليوت", "Elliott"],
  technical: ["فني", "Technical"],
};
export const useLibrary = (kind: ContentKind, q = "") =>
  useApi<Library>(`/content?kind=${kind}${q.trim().length > 1 ? `&q=${encodeURIComponent(q.trim())}` : ""}`);
export const ROUTE_OF: Record<ContentKind, string> = {
  lesson: "/academy",
  guide: "/academy/guide",
  economy: "/academy/fundamentals",
  term: "/academy/dictionary",
  article: "/academy/articles",
  sharia: "/academy/islamic",
  shariaRef: "/academy/shariah",
};
/** Nothing approved yet: say so plainly. Editors get the way to the drafts. */
export function NoContent() {
  const { L } = useL();
  const role = useApp((s) => s.user?.role);
  const editor = role && ["owner", "admin", "coach"].includes(role);
  return (
    <Card>
      <Empty
        title={L("لا محتوى معتمد هنا بعد", "Nothing approved here yet")}
        text={L("لا يظهر للطلاب إلا ما راجعه المالك واعتمده.", "Students only see what the owner has reviewed and approved.")}
        action={
          editor && (
            <Link className="btn" href="/admin?tab=content">
              {L("راجع المسودات واعتمدها", "Review and approve drafts")}
            </Link>
          )
        }
      />
    </Card>
  );
}
export function BookmarkBtn({ type, target, title }: { type: "content" | "post"; target: string; title: string }) {
  const { L } = useL();
  const token = useApp((s) => s.token);
  const q = useRecords("bookmark");
  const { busy, run } = useAction();
  if (!token) return null;
  const cur = q.items.find((b) => b.data.type === type && b.data.target === target);
  return (
    <button
      className={`btn-icon ${cur ? "text-ink" : ""}`}
      disabled={busy}
      aria-pressed={!!cur}
      aria-label={cur ? L("إزالة من المفضلة", "Remove from favourites") : L("أضف إلى المفضلة", "Add to favourites")}
      onClick={() => void run(async () => void (cur ? await q.remove(cur.id) : await q.save({ type, target, title: title.slice(0, 190) })))}
    >
      <Icon name="bookmark" size={17} />
    </button>
  );
}
interface Attempt {
  score: number;
  passed: boolean;
  wrong: string[];
  review: { id: string; answer: number; why: BiT }[];
}
function Quiz({ item, onDone }: { item: Item; onDone: () => void }) {
  const { L, T } = useL();
  const token = useApp((s) => s.token);
  const [ans, setAns] = useState<Record<string, number>>({});
  const [res, setRes] = useState<Attempt>();
  const { busy, run } = useAction();
  return (
    <Card title={L("اختبار الفهم", "Check your understanding")} className="mt-4">
      <ol className="space-y-5">
        {item.questions.map((q, i) => {
          const rv = res?.review.find((r) => r.id === q.id);
          return (
            <li key={q.id}>
              <p className="mb-2 font-semibold">
                {i + 1}. {T(q.text)}
              </p>
              <div className="space-y-1.5">
                {q.options.map((o, k) => {
                  const right = rv && rv.answer === k;
                  const mine = ans[q.id] === k;
                  return (
                    <label
                      key={k}
                      className={`flex cursor-pointer items-center gap-2.5 rounded border px-3 py-2 text-sm ${right ? "border-up bg-up-wash" : rv && mine ? "border-down bg-down-wash" : mine ? "sel" : "border-hair hover:bg-hover"}`}
                    >
                      <input type="radio" name={q.id} disabled={!!res} checked={mine} onChange={() => setAns({ ...ans, [q.id]: k })} />
                      {T(o)}
                    </label>
                  );
                })}
              </div>
              {rv && T(rv.why) && <p className="mt-2 text-sm text-ink-2">{T(rv.why)}</p>}
            </li>
          );
        })}
      </ol>
      {!token ? (
        <Note className="mt-4">
          <Link className="underline" href="/login">
            {L("سجّل الدخول", "Sign in")}
          </Link>{" "}
          {L("ليُصحح الاختبار ويُحفظ تقدمك.", "to have the test marked and your progress kept.")}
        </Note>
      ) : res ? (
        <div className="mt-4 border-y border-hair flex flex-wrap items-center gap-3 p-3">
          <span className={`num text-3xl font-semibold ${res.passed ? "text-up-ink" : "text-warn-ink"}`}>{res.score}%</span>
          <p className="min-w-0 flex-1 text-sm">
            {res.passed
              ? L("أحسنت. اكتمل الدرس.", "Well done. The lesson is complete.")
              : L(
                  "النجاح من 70%. راجع الشرح أعلاه وأعد المحاولة، بلا عقوبة.",
                  "70% passes. Read the explanations and try again; there is no penalty.",
                )}
          </p>
          <button className="btn-line" onClick={() => (setRes(undefined), setAns({}))}>
            {L("إعادة المحاولة", "Try again")}
          </button>
        </div>
      ) : (
        <button
          className="btn mt-4"
          disabled={busy || item.questions.some((q) => ans[q.id] === undefined)}
          onClick={() =>
            void run(() => call<Attempt>("POST", `/content/${item.id}/attempt`, { answers: ans })).then((r) => r && (setRes(r), onDone()))
          }
        >
          {L("صحّح الإجابات", "Mark my answers")}
        </button>
      )}
    </Card>
  );
}
/** One reader for every kind of content: text, example, exercise, test, sources, my notes. */
export function Reader({
  id,
  onBack,
  next,
  onOpen,
  after,
}: {
  id: string;
  onBack: () => void;
  next?: ItemBrief;
  onOpen?: (id: string) => void;
  after?: (i: Item) => ReactNode;
}) {
  const { L, T } = useL();
  const d = useDates();
  const token = useApp((s) => s.token);
  const q = useApi<{ item: Item; progress: { data: { status: string; position: number; note: string } } | null }>(`/content/${id}`);
  const [note, setNote] = useState<string>();
  const end = useRef<HTMLDivElement>(null);
  const { busy, run } = useAction();
  const item = q.data?.item.id === id ? q.data.item : undefined;
  // reaching the end is recorded once; it completes a page only when it has no test
  useEffect(() => {
    if (!item || !token || !end.current) return;
    const o = new IntersectionObserver((e) => {
      if (!e.some((x) => x.isIntersecting)) return;
      o.disconnect();
      void call("PUT", `/content/${id}/progress`, { position: 1 }).catch(() => undefined);
    });
    o.observe(end.current);
    return () => o.disconnect();
  }, [item, id, token]);
  useEffect(() => {
    setNote(undefined);
    window.scrollTo({ top: 0 });
  }, [id]);
  if (q.error) return <Failed error={q.error} retry={() => void q.reload()} />;
  if (!item) return <Loading rows={4} />;
  const mine = note ?? q.data?.progress?.data.note ?? "";
  const sharia = item.kind === "sharia" || item.kind === "shariaRef";
  return (
    <article className="mx-auto max-w-3xl">
      <button className="btn-ghost mb-3" onClick={onBack}>
        <Icon name="back" size={15} />
        {L("رجوع", "Back")}
      </button>
      <div className="max-w-[760px]">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="gold">{L(...LEVEL[item.level])}</Badge>
          {item.topic && <span className="chip">{TOPIC[item.topic] ? L(...TOPIC[item.topic]!) : item.topic}</span>}
          {item.minutes > 0 && (
            <span className="text-xs text-ink-3">
              <span className="num">{item.minutes}</span> {L("دقيقة", "min")}
            </span>
          )}
          {q.data?.progress?.data.status === "completed" && <Badge tone="up">{L("مكتمل", "Completed")}</Badge>}
          <span className="ms-auto">
            <BookmarkBtn type="content" target={item.id} title={T(item.title)} />
          </span>
        </div>
        <h1 className="mt-3 text-2xl font-semibold leading-snug sm:text-3xl">
          {item.abbr && <span className="num text-ink">{item.abbr} </span>}
          {T(item.title)}
        </h1>
        {T(item.summary) && <p className="mt-2 text-ink-2">{T(item.summary)}</p>}
        {sharia && (
          <Note className="mt-4" tone="warn">
            {L(
              "هذا شرح علمي موثق بمصادره، وليس فتوى لحالتك. لحالة شخصية اسأل أهل العلم.",
              "This is a sourced explanation, not a ruling for your own case. For a personal case, ask a qualified scholar.",
            )}
            {T(item.scope) && (
              <span className="mt-1 block">
                <b>{L("النطاق", "Scope")}:</b> {T(item.scope)}
              </span>
            )}
          </Note>
        )}
        <div className="mt-6">
          <Prose text={T(item.body)} />
        </div>
        {item.files.map((f) => (
          <FileImage key={f} id={f} alt={T(item.title)} className="mt-4 w-full rounded border border-hair" />
        ))}
        {item.schools.length > 0 && (
          <div className="mt-6 grid gap-2 sm:grid-cols-2">
            {item.schools.map((s) => (
              <div key={s.school} className="border-t border-hair py-3">
                <p className="text-sm font-semibold text-ink">{s.school}</p>
                <p className="mt-1 text-sm">{T(s.text)}</p>
              </div>
            ))}
          </div>
        )}
        {item.views.length > 0 && (
          <div className="mt-6 space-y-2">
            <h2 className="font-semibold">{L("الأقوال", "Positions")}</h2>
            {item.views.map((v) => (
              <div key={v.holder} className="border-t border-hair py-3">
                <p className="text-sm font-semibold text-ink">{v.holder}</p>
                <p className="mt-1 text-sm leading-7">{T(v.text)}</p>
              </div>
            ))}
          </div>
        )}
        {T(item.example) && (
          <div className="mt-6 border-t border-hair pt-4">
            <p className="mb-1 text-sm font-semibold text-ink">{L("مثال افتراضي", "Worked example")}</p>
            <Prose text={T(item.example)} />
          </div>
        )}
        {T(item.exercise) && (
          <div className="mt-4 rounded border border-hair p-4">
            <p className="mb-1 text-sm font-semibold text-ink">{L("تمرين", "Exercise")}</p>
            <Prose text={T(item.exercise)} />
          </div>
        )}
        {after?.(item)}
        <div ref={end} />
        {(item.sources.length > 0 || item.reviewer) && (
          <footer className="mt-6 border-t border-hair pt-3 text-xs text-ink-3">
            {item.reviewer && (
              <p>
                {L("راجعه", "Reviewed by")}: {item.reviewer}
              </p>
            )}
            {item.sources.map((s) => (
              <p key={s.title}>
                {L("مصدر", "Source")}:{" "}
                {s.url ? (
                  <a className="underline" href={s.url} target="_blank" rel="noopener noreferrer">
                    {s.title}
                  </a>
                ) : (
                  s.title
                )}{" "}
                {s.author} {s.date}
              </p>
            ))}
          </footer>
        )}
        <p className="mt-3 text-xs text-ink-3">
          {L("آخر اعتماد", "Last approved")} {d.date(item.updatedAt)} · v{item.version}
        </p>
      </div>
      {item.questions.length > 0 && <Quiz key={item.id} item={item} onDone={() => void q.reload()} />}
      {token && (
        <Card className="mt-4" title={T(item.exercise) ? L("حلي وملاحظاتي", "My answer and notes") : L("ملاحظاتي", "My notes")}>
          <textarea
            className="input"
            rows={4}
            value={mine}
            onChange={(e) => setNote(e.target.value)}
            aria-label={L("ملاحظاتي", "My notes")}
          />
          <button
            className="btn-line mt-2"
            disabled={busy || note === undefined}
            onClick={() => void run(() => call("PUT", `/content/${id}/progress`, { note }), L("حُفظت", "Saved")).then(() => q.reload())}
          >
            {L("حفظ", "Save")}
          </button>
        </Card>
      )}
      {next && onOpen && (
        <button
          className="mt-4 border-t border-hair hover:bg-sheet flex w-full items-center gap-3 text-start"
          onClick={() => onOpen(next.id)}
        >
          <span className="min-w-0 flex-1">
            <span className="block text-xs text-ink-3">{L("التالي", "Next")}</span>
            <span className="block truncate font-semibold">{T(next.title)}</span>
          </span>
          <Icon name="chevron" size={18} />
        </button>
      )}
    </article>
  );
}
/** A browsable shelf of one kind: search, topic filter, cards, reader. */
export function Shelf({
  kind,
  title,
  sub,
  notice,
  extra,
}: {
  kind: ContentKind;
  title: Words;
  sub: Words;
  notice?: ReactNode;
  extra?: (i: Item) => ReactNode;
}) {
  const { L, T } = useL();
  const d = useDates();
  const [id, setId] = useParam("id");
  const [from, setFrom] = useParam("q");
  const [topic, setTopic] = useState("");
  const [fav, setFav] = useState(false);
  const marks = useRecords("bookmark");
  const q = useLibrary(kind, from ?? "");
  if (id)
    return (
      <Reader
        id={id}
        onBack={() => setId(undefined)}
        onOpen={setId}
        after={extra}
        next={q.data && q.data.items[q.data.items.findIndex((x) => x.id === id) + 1]}
      />
    );
  const all = q.data?.items ?? [];
  const saved = new Set(marks.items.filter((b) => b.data.type === "content").map((b) => b.data.target));
  const list = all.filter((i) => (!topic || i.topic === topic) && (!fav || saved.has(i.id)));
  const topics = [...new Set(all.map((i) => i.topic).filter(Boolean))];
  return (
    <>
      <PageHead title={L(...title)} sub={L(...sub)} />
      {notice}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <input
          className="input min-w-[180px] flex-1 sm:max-w-sm"
          value={from ?? ""}
          onChange={(e) => setFrom(e.target.value || undefined)}
          placeholder={L("بحث", "Search")}
          aria-label={L("بحث", "Search")}
        />
        <button className={`btn-ghost ${fav ? "sel" : ""}`} aria-pressed={fav} onClick={() => setFav(!fav)}>
          <Icon name="bookmark" size={14} />
          {L("المفضلة", "Favourites")}
        </button>
        {topics.length > 1 &&
          topics.map((t) => (
            <button
              key={t}
              className={`btn-ghost ${topic === t ? "sel" : ""}`}
              aria-pressed={topic === t}
              onClick={() => setTopic(topic === t ? "" : t)}
            >
              {TOPIC[t] ? L(...TOPIC[t]!) : t}
            </button>
          ))}
      </div>
      {q.error ? (
        <Failed error={q.error} retry={() => void q.reload()} />
      ) : !q.data ? (
        <Loading />
      ) : !all.length && !from ? (
        <NoContent />
      ) : !list.length ? (
        <Card>
          <Empty title={L("لا نتائج", "No results")} />
        </Card>
      ) : (
        <ul className="max-w-[760px] divide-y divide-hair border-t border-hair">
          {list.map((i) => {
            const p = q.data!.progress[i.id];
            return (
              <li key={i.id}>
                <button className="group flex w-full flex-col items-start py-4 text-start" onClick={() => setId(i.id)}>
                  <span className="mb-2 flex w-full items-center gap-1.5">
                    {i.topic && <span className="chip">{TOPIC[i.topic] ? L(...TOPIC[i.topic]!) : i.topic}</span>}
                    {p?.status === "completed" && <Icon name="check" size={15} className="ms-auto text-up-ink" />}
                  </span>
                  <span className="text-base font-semibold underline-offset-4 group-hover:underline">{T(i.title)}</span>
                  <span className="mt-1 line-clamp-3 text-sm text-ink-2">{T(i.summary)}</span>
                  <span className="flex gap-3 pt-2 text-xs text-ink-3">
                    <span>{d.date(i.updatedAt)}</span>
                    {i.minutes ? <bdi>{`${i.minutes} ${L("د", "min")}`}</bdi> : null}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
export function Progress({ done, total }: { done: number; total: number }) {
  return (
    <div className="flex items-center gap-3">
      <span className="flex-1">
        <Bar value={total ? (done / total) * 100 : 0} />
      </span>
      <span className="num text-sm">
        {done}/{total}
      </span>
    </div>
  );
}
