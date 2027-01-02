"use client";
import { useState } from "react";
import Link from "next/link";
import { useApi } from "@/hooks/useApi";
import { useParam } from "@/hooks/useParam";
import { useApp } from "@/store/useApp";
import { call } from "@/lib/client";
import { Icon } from "../Icon";
import { Badge, Card, Empty, Failed, Loading, Note, PageHead, useAction, useDates, useL } from "../ui/kit";
import { useEvents } from "../markets/CalendarView";
import { LEVEL, NoContent, Progress, Reader, ROUTE_OF, Shelf, TOPIC, useLibrary, type ItemBrief, type Library } from "./library";
import { PlacementCard } from "../account/Placement";

interface Coach {
  level: string | null;
  total: number;
  completed: number;
  next: {
    id: string;
    title: { ar: string; en: string };
    summary: { ar: string; en: string };
    exercise: { ar: string; en: string };
    minutes: number;
  } | null;
  weak: { id: string; title: { ar: string; en: string }; score: number; question: { ar: string; en: string } | null }[];
}
/** The in-platform coach: next step from the student's own results, answers from approved content only. */
/** `bare` leaves out the next step where the page itself already leads with it. */
export function CoachPanel({ compact, bare }: { compact?: boolean; bare?: boolean }) {
  const { L, T, ar } = useL();
  const token = useApp((s) => s.token);
  const q = useApi<Coach>(token ? "/coach" : null);
  const [ask, setAsk] = useState("");
  const [ans, setAns] = useState<{
    answer: string | null;
    sources: { id: string; kind: ItemBrief["kind"]; title: { ar: string; en: string } }[];
  }>();
  const { busy, run } = useAction();
  if (!token)
    return (
      <Card title={L("المدرب", "Coach")}>
        <p className="text-sm text-ink-2">
          <Link className="text-ink underline underline-offset-4" href="/login">
            {L("سجّل الدخول", "Sign in")}
          </Link>{" "}
          {L("ليقترح لك المدرب خطوتك التالية حسب مستواك.", "and the coach suggests your next step for your level.")}
        </p>
      </Card>
    );
  const c = q.data;
  return (
    <Card title={L("المدرب الآلي", "AI coach")} actions={c?.level && <Badge>{L(...LEVEL[c.level as ItemBrief["level"]])}</Badge>}>
      {!c ? (
        <Loading rows={1} q={q} />
      ) : (
        <div className="space-y-4">
          {bare ? null : c.next ? (
            <Link href={`/academy?id=${c.next.id}`} className="block text-sm hover:underline">
              <span className="text-xs text-ink-3">{L("خطوتك التالية", "Your next step")}</span>
              <span className="block font-semibold">{T(c.next.title)}</span>
              {!compact && <span className="mt-1 block text-sm text-ink-2">{T(c.next.summary)}</span>}
            </Link>
          ) : (
            <p className="text-sm text-ink-2">
              {c.total
                ? L("أكملت كل الدروس المتاحة.", "You finished every available lesson.")
                : L("تظهر الاقتراحات بعد اعتماد أول درس.", "Suggestions appear once the first lesson is approved.")}
            </p>
          )}
          {!bare && c.total > 0 && <Progress done={c.completed} total={c.total} />}
          {!compact && c.weak.length > 0 && (
            <div>
              <p className="mb-1.5 text-sm font-semibold">{L("يستحق المراجعة", "Worth another look")}</p>
              <ul className="space-y-1.5">
                {c.weak.map((w) => (
                  <li key={w.id}>
                    <Link
                      href={`/academy?id=${w.id}`}
                      className="flex items-center justify-between gap-2 border-b border-hair py-2 text-sm hover:underline"
                    >
                      {T(w.title)}
                      <span className="num text-warn-ink">{w.score}%</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void run(() => call<NonNullable<typeof ans>>("POST", "/coach/ask", { question: ask, locale: ar ? "ar" : "en" })).then(
                (r) => r && setAns(r),
              );
            }}
          >
            <input
              className="input"
              value={ask}
              onChange={(e) => setAsk(e.target.value)}
              placeholder={L("اسأل عن مفهوم…", "Ask about a concept…")}
              aria-label={L("اسأل المدرب", "Ask the coach")}
            />
            <button className="btn-line" disabled={busy || ask.trim().length < 2} aria-label={L("اسأل", "Ask")}>
              <Icon name="send" size={16} />
            </button>
          </form>
          {ans &&
            (ans.answer ? (
              <div className="border-s-2 border-control ps-3 text-sm leading-7">
                <p className="whitespace-pre-line">{ans.answer}</p>
                <p className="mt-2 flex flex-wrap gap-1.5 text-xs">
                  {ans.sources.map((s) => (
                    <Link key={s.id} className="chip hover:border-control" href={`${ROUTE_OF[s.kind]}?id=${s.id}`}>
                      {T(s.title)}
                    </Link>
                  ))}
                </p>
              </div>
            ) : (
              <Note>
                {L(
                  "لا جواب معتمدًا لهذا السؤال بعد. المدرب لا يجيب إلا من محتوى راجعه المالك.",
                  "There is no approved answer to that yet. The coach answers only from content the owner has reviewed.",
                )}
              </Note>
            ))}
        </div>
      )}
    </Card>
  );
}
const TRACK: Record<string, [string, string]> = {
  zero: ["ابدأ من الصفر", "Start from zero"],
  beginner: ["المستوى المبتدئ", "Beginner level"],
  intermediate: ["المستوى المتوسط", "Intermediate level"],
  professional: ["المستوى المحترف", "Professional level"],
  "": ["دروس عامة", "General lessons"],
};
function Path({ items, progress, onOpen }: { items: ItemBrief[]; progress: Library["progress"]; onOpen: (id: string) => void }) {
  const { L, T } = useL();
  const current = items.find((i) => progress[i.id]?.status !== "completed")?.id;
  return (
    <ol>
      {items.map((i, n) => {
        const p = progress[i.id];
        const done = p?.status === "completed";
        const here = i.id === current;
        return (
          <li key={i.id} className="relative">
            {/* the line says the order is real: each lesson leads to the next */}
            {n < items.length - 1 && (
              <span className={`absolute bottom-0 start-[15px] top-8 w-px ${done ? "bg-up" : "bg-hair"}`} aria-hidden="true" />
            )}
            <button
              className="group flex w-full items-start gap-4 pb-5 text-start"
              aria-current={here ? "step" : undefined}
              onClick={() => onOpen(i.id)}
            >
              <span
                className={`num relative grid h-8 w-8 flex-none place-items-center rounded-full border text-sm ${done ? "border-up bg-up-wash text-up-ink" : here ? "border-control bg-hover text-ink" : "border-hair bg-field text-ink-2"}`}
              >
                {done ? <Icon name="check" size={15} /> : n + 1}
              </span>
              <span className="min-w-0 flex-1 pt-0.5">
                <span className="flex flex-wrap items-baseline justify-between gap-x-4">
                  <span className={`underline-offset-4 group-hover:underline ${here ? "text-base font-semibold" : "font-medium"}`}>
                    {T(i.title)}
                  </span>
                  <span className="flex gap-3 text-xs text-ink-2">
                    {here && <b className="font-semibold text-ink">{L("أنت هنا", "You are here")}</b>}
                    {done && <span className="text-up-ink">{L("مكتمل", "Done")}</span>}
                    {p && p.attempts > 0 && <bdi className="num">{p.best}%</bdi>}
                    {i.minutes > 0 && (
                      <span>
                        <span className="num">{i.minutes}</span> {L("د", "min")}
                      </span>
                    )}
                  </span>
                </span>
                <span className="mt-0.5 block text-sm leading-6 text-ink-2">{T(i.summary)}</span>
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}
/** Where the student stopped, and the one button that carries on. */
function Resume({ items, progress, onOpen }: { items: ItemBrief[]; progress: Library["progress"]; onOpen: (id: string) => void }) {
  const { L, T } = useL();
  const done = items.filter((i) => progress[i.id]?.status === "completed").length;
  const next = items.find((i) => progress[i.id]?.status !== "completed");
  return (
    <section className="card mb-8 flex flex-wrap items-center gap-x-8 gap-y-4 p-4 md:px-6 md:py-5">
      <div className="min-w-0 flex-1 basis-[280px]">
        <p className="text-sm text-ink-2">
          {!next
            ? L("أكملت كل الدروس المتاحة", "You finished every available lesson")
            : done || progress[next.id]
              ? L("تابع من حيث توقفت", "Carry on where you stopped")
              : L("ابدأ بأول درس", "Start with the first lesson")}
        </p>
        {next && <h2 className="mt-0.5 text-xl font-semibold leading-8">{T(next.title)}</h2>}
        {next && <p className="max-w-[62ch] text-sm leading-7 text-ink-2">{T(next.summary)}</p>}
        <div className="mt-3 max-w-[420px]">
          <Progress done={done} total={items.length} />
        </div>
      </div>
      {next && (
        <button className="btn" onClick={() => onOpen(next.id)}>
          {done || progress[next.id] ? L("تابع الدرس", "Continue the lesson") : L("ابدأ الدرس", "Start the lesson")}
          {next.minutes > 0 && (
            <span className="font-normal">
              <span className="num">{next.minutes}</span> {L("دقائق", "min")}
            </span>
          )}
        </button>
      )}
    </section>
  );
}
export function FromZeroView() {
  const { L } = useL();
  const q = useLibrary("lesson");
  const [id, setId] = useParam("id");
  const items = (q.data?.items ?? []).filter((i) => i.track === "zero");
  if (id) return <Reader id={id} onBack={() => setId(undefined)} onOpen={setId} next={items[items.findIndex((x) => x.id === id) + 1]} />;
  return (
    <>
      <PageHead title={L("ابدأ من الصفر", "Start from zero")} />
      {q.error ? (
        <Failed error={q.error} retry={() => void q.reload()} />
      ) : !q.data ? (
        <Loading />
      ) : (
        <div className="grid items-start gap-x-12 gap-y-8 lg:grid-cols-[minmax(0,1fr)_300px]">
          <div>
            {items.length ? (
              <>
                <Resume items={items} progress={q.data.progress} onOpen={setId} />
                <Path items={items} progress={q.data.progress} onOpen={setId} />
              </>
            ) : (
              <NoContent />
            )}
          </div>
          <div className="space-y-8">
            <PlacementCard />
            <Card title={L("طبّق ما تعلمته", "Practise it")}>
              <div className="grid gap-2">
                <Link className="btn-ghost !justify-start" href="/journal/tracker">
                  {L("حساب ديمو برصيد وهمي", "A demo account with virtual money")}
                </Link>
                <Link className="btn-ghost !justify-start" href="/lab/replay">
                  {L("إعادة السوق شمعة بشمعة", "Market replay, bar by bar")}
                </Link>
                <Link className="btn-ghost !justify-start" href="/academy/dictionary">
                  {L("القاموس", "Dictionary")}
                </Link>
              </div>
            </Card>
          </div>
        </div>
      )}
    </>
  );
}
interface Task {
  id: string;
  title: string;
  due?: string;
  status: string;
  mine: boolean;
}
function Homework() {
  const { L } = useL();
  const token = useApp((s) => s.token);
  const q = useApi<{ spaces: { id: string; name: string }[] }>(token ? "/spaces?kind=team" : null);
  return q.data?.spaces.length ? (
    <Card title={L("واجبات فرقي", "Assignments from my teams")}>
      <ul className="space-y-3">
        {q.data.spaces.map((s) => (
          <TeamTasks key={s.id} id={s.id} name={s.name} />
        ))}
      </ul>
    </Card>
  ) : null;
}
function TeamTasks({ id, name }: { id: string; name: string }) {
  const { L } = useL();
  const d = useDates();
  const q = useApi<{ tasks: Task[] }>(`/spaces/${id}/tasks`);
  const mine = (q.data?.tasks ?? []).filter((t) => t.mine && t.status !== "done");
  return (
    <li>
      <Link className="text-sm font-semibold hover:underline" href={`/community/teams?id=${id}&tab=tasks`}>
        {name}
      </Link>
      {mine.length ? (
        mine.map((t) => (
          <p key={t.id} className="mt-1 flex justify-between text-sm text-ink-2">
            {t.title} {t.due && <span className="text-xs text-ink-3">{d.plain(t.due)}</span>}
          </p>
        ))
      ) : (
        <p className="text-xs text-ink-3">{L("لا واجبات مفتوحة", "No open assignments")}</p>
      )}
    </li>
  );
}
export function AcademyView() {
  const { L, T } = useL();
  const q = useLibrary("lesson");
  const [id, setId] = useParam("id");
  const items = q.data?.items ?? [];
  const [text, setText] = useState("");
  if (id) return <Reader id={id} onBack={() => setId(undefined)} onOpen={setId} next={items[items.findIndex((x) => x.id === id) + 1]} />;
  const found = text.trim()
    ? items.filter((i) => `${T(i.title)} ${T(i.summary)}`.toLowerCase().includes(text.trim().toLowerCase()))
    : items;
  return (
    <>
      <PageHead title={L("الأكاديمية", "Academy")} />
      <div className="grid items-start gap-x-12 gap-y-8 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="min-w-0">
          {q.error ? (
            <Failed error={q.error} retry={() => void q.reload()} />
          ) : !q.data ? (
            <Loading rows={12} h={72} />
          ) : !items.length ? (
            <NoContent />
          ) : (
            <>
              <Resume items={items} progress={q.data.progress} onOpen={setId} />
              <input
                className="input mb-6 sm:max-w-sm"
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder={L("ابحث في الدروس", "Search lessons")}
                aria-label={L("ابحث في الدروس", "Search lessons")}
              />
              {!found.length && <Empty title={L("لا درس بهذا البحث", "No lesson matches")} />}
              {Object.keys(TRACK)
                .filter((t) => found.some((i) => i.track === t))
                .map((t) => {
                  const l = found.filter((i) => i.track === t);
                  const n = l.filter((i) => q.data!.progress[i.id]?.status === "completed").length;
                  return (
                    <section key={t} className="mb-6">
                      <div className="mb-4 flex items-baseline justify-between gap-4 border-b border-hair pb-2">
                        <h2 className="text-base font-semibold">{L(...TRACK[t]!)}</h2>
                        <span className="text-sm text-ink-2">
                          <span className="num">{n}</span> {L("من", "of")} <span className="num">{l.length}</span>
                        </span>
                      </div>
                      <Path items={l} progress={q.data!.progress} onOpen={setId} />
                    </section>
                  );
                })}
            </>
          )}
        </div>
        <div className="space-y-8">
          <nav aria-label={L("أقسام التعليم", "Learning sections")} className="border-t border-hair pt-2">
            {(
              [
                ["/academy/from-zero", "ابدأ من الصفر", "From zero"],
                ["/academy/guide", "خريطة التداول", "Trading map"],
                ["/academy/fundamentals", "أساسيات الأسواق", "Fundamentals"],
                ["/academy/dictionary", "القاموس", "Dictionary"],
                ["/academy/islamic", "التداول الشرعي", "Islamic trading"],
                ["/academy/articles", "المقالات", "Articles"],
              ] as const
            ).map(([href, a, e]) => (
              <Link
                key={href}
                href={href}
                className="flex min-h-[38px] items-center justify-between border-b border-hair text-sm hover:underline"
              >
                {L(a, e)}
                <Icon name="chevron" size={14} className="text-ink-2" />
              </Link>
            ))}
          </nav>
          <CoachPanel compact bare />
          <Homework />
          <PlacementCard />
        </div>
      </div>
    </>
  );
}
/** The map: topics as stations on one road; every station opens its own pages. */
export function GuideView() {
  const { L, T } = useL();
  const q = useLibrary("guide");
  const lessons = useLibrary("lesson");
  const [id, setId] = useParam("id");
  const [sel, setSel] = useState<string>();
  const items = q.data?.items ?? [];
  if (id) return <Reader id={id} onBack={() => setId(undefined)} onOpen={setId} next={items[items.findIndex((x) => x.id === id) + 1]} />;
  const cur = items.find((i) => i.id === sel) ?? items[0];
  const cols = 4;
  const pos = (n: number) => {
    const row = Math.floor(n / cols);
    const c = n % cols;
    return { x: 110 + (row % 2 ? cols - 1 - c : c) * 200, y: 70 + row * 130 };
  };
  const h = 140 + Math.floor(Math.max(0, items.length - 1) / cols) * 130;
  return (
    <>
      <PageHead
        title={L("دليل التداول", "Trading guide")}
        sub={L(
          "خريطة تعلم: اضغط أي محطة لترى ما فيها وما يرتبط بها.",
          "A learning map: press a station to see what it holds and what it links to.",
        )}
      />
      {q.error ? (
        <Failed error={q.error} retry={() => void q.reload()} />
      ) : !q.data ? (
        <Loading />
      ) : !items.length ? (
        <NoContent />
      ) : (
        <div className="grid items-start gap-8 xl:grid-cols-[minmax(0,1fr)_340px]">
          <div className="hidden overflow-x-auto md:block" dir="ltr">
            <svg viewBox={`0 0 820 ${h}`} className="min-w-[720px]" role="group" aria-label={L("خريطة التعلم", "Learning map")}>
              <polyline
                fill="none"
                stroke="var(--line-control)"
                strokeWidth={3}
                strokeDasharray="2 8"
                strokeLinecap="round"
                points={items.map((_, n) => `${pos(n).x},${pos(n).y}`).join(" ")}
              />
              {items.map((i, n) => {
                const p = pos(n);
                const on = i.id === cur?.id;
                const done = q.data!.progress[i.id]?.status === "completed";
                const name = T(i.title);
                return (
                  <g
                    key={i.id}
                    role="button"
                    tabIndex={0}
                    aria-label={name}
                    className="cursor-pointer"
                    onClick={() => setSel(i.id)}
                    onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), setSel(i.id))}
                  >
                    <circle
                      cx={p.x}
                      cy={p.y}
                      r={on ? 27 : 23}
                      fill={done ? "var(--up-wash)" : "var(--raised)"}
                      stroke={on ? "var(--ink)" : done ? "var(--up)" : "var(--hair)"}
                      strokeWidth={on ? 3 : 1.5}
                    />
                    <text x={p.x} y={p.y + 5} textAnchor="middle" fontSize={15} fill={on ? "var(--ink)" : "var(--ink-2)"}>
                      {done ? "✓" : n + 1}
                    </text>
                    <text x={p.x} y={p.y + 48} textAnchor="middle" fontSize={12.5} fill="var(--ink)" direction="rtl">
                      {name.length > 26 ? `${name.slice(0, 25)}…` : name}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
          <ol className="space-y-2 md:hidden">
            {items.map((i, n) => (
              <li key={i.id}>
                <button
                  className={`tile flex w-full items-center gap-3 text-start ${i.id === cur?.id ? "!border-control" : ""}`}
                  onClick={() => setId(i.id)}
                >
                  <span className="num text-ink">{n + 1}</span>
                  {T(i.title)}
                </button>
              </li>
            ))}
          </ol>
          {cur && (
            <Card title={T(cur.title)} className="hidden md:block">
              <p className="text-sm leading-7 text-ink-2">{T(cur.summary)}</p>
              <button className="btn mt-3 w-full" onClick={() => setId(cur.id)}>
                {L("افتح المحطة", "Open station")}
              </button>
              <div className="mt-4 space-y-1.5 border-t border-hair pt-3">
                <p className="text-xs text-ink-3">{L("دروس مرتبطة", "Related lessons")}</p>
                {(lessons.data?.items ?? [])
                  .filter((l) => l.topic === cur.topic || cur.related.includes(l.id))
                  .slice(0, 5)
                  .map((l) => (
                    <Link key={l.id} className="block text-sm hover:underline" href={`/academy?id=${l.id}`}>
                      {T(l.title)}
                    </Link>
                  ))}
              </div>
            </Card>
          )}
        </div>
      )}
    </>
  );
}
function Upcoming({ words }: { words: string[] }) {
  const { L, T } = useL();
  const d = useDates();
  const q = useEvents(60);
  const w = words.filter((x) => x.length > 2).map((x) => x.toLowerCase());
  const hits = (q.data?.events ?? [])
    .filter((e) => w.some((x) => `${e.concept} ${e.title.ar} ${e.title.en}`.toLowerCase().includes(x)))
    .slice(0, 4);
  return (
    <div className="mt-6 rounded border border-hair p-4">
      <p className="mb-2 flex items-center gap-2 text-sm font-semibold text-ink">
        <Icon name="calendar" size={16} />
        {L("في التقويم", "On the calendar")}
      </p>
      {hits.length ? (
        hits.map((e) => (
          <Link key={e.id} href={`/calendar?id=${e.id}`} className="flex justify-between gap-2 py-1 text-sm hover:underline">
            {T(e.title)}
            <span className="text-xs text-ink-3">{d.full(e.at)}</span>
          </Link>
        ))
      ) : (
        <p className="text-sm text-ink-3">{L("لا صدور قادم مُدخل لهذا المفهوم.", "No coming release is entered for this concept.")}</p>
      )}
    </div>
  );
}
export const FundamentalsView = () => (
  <Shelf
    kind="economy"
    title={["أساسيات الأسواق", "Market fundamentals"]}
    sub={[
      "ما وراء حركة السعر: الفائدة والتضخم والتوظيف، مع مواعيد صدورها من التقويم.",
      "What moves price: rates, inflation, jobs, linked to their releases on the calendar.",
    ]}
    extra={(i) => <Upcoming words={[i.title.ar ?? "", i.title.en ?? "", i.abbr, ...i.aliases, ...i.tags]} />}
  />
);
export const IslamicView = () => {
  const { L } = useL();
  return (
    <Shelf
      kind="sharia"
      title={["التداول الشرعي", "Islamic trading"]}
      sub={["شرح موثق للمسائل بأقوالها ومصادرها.", "Sourced explanations of the questions and the positions on them."]}
      notice={
        <Note className="mb-4" tone="warn">
          {L(
            "لا نصدر فتاوى شخصية. كل صفحة تذكر نطاقها ومصدرها ومن راجعها، ولا تُنشر قبل ذلك.",
            "We don't issue personal rulings. Every page names its scope, sources and reviewer, and isn't published before that.",
          )}
        </Note>
      }
    />
  );
};
export const ShariahView = () => {
  const { L } = useL();
  return (
    <Shelf
      kind="shariaRef"
      title={["الضوابط الشرعية", "Sharia references"]}
      sub={["مراجع ومعايير وقرارات، بمراجعة مختص مُسمّى.", "Standards, resolutions and references, checked by a named specialist."]}
      notice={
        <Note className="mb-4">
          {L(
            "المرجع يُعرض كما هو مع رابطه وتاريخه، ولا نستنتج منه حكمًا لحالتك.",
            "A reference is shown as it is, with its link and date; we don't derive a ruling for your case from it.",
          )}
        </Note>
      }
    />
  );
};
export const ArticlesView = () => (
  <Shelf
    kind="article"
    title={["المقالات", "Articles"]}
    sub={["مقالات راجعها فريق المنصة. احفظ ما يهمك في المفضلة.", "Articles reviewed by the platform's team. Save what matters to you."]}
  />
);
export function DictionaryView() {
  const { L, T, ar } = useL();
  const [text, setText] = useParam("q");
  const [id, setId] = useParam("id");
  const [topic, setTopic] = useState("");
  const q = useLibrary("term");
  const all = q.data?.items ?? [];
  const n = (text ?? "").trim().toLowerCase();
  const list = all.filter(
    (i) =>
      (!topic || i.topic === topic) &&
      (!n || [i.title.ar, i.title.en, i.abbr, ...i.aliases, i.summary.ar, i.summary.en].some((s) => s?.toLowerCase().includes(n))),
  );
  if (id) return <Reader id={id} onBack={() => setId(undefined)} />;
  return (
    <>
      <PageHead
        title={L("القاموس", "Dictionary")}
        sub={L(
          "المصطلح بالعربية والإنجليزية، ومعناه عند كل مدرسة حين يختلف.",
          "Each term in Arabic and English, with what each school means by it when they differ.",
        )}
      />
      <div className="mb-4 flex flex-wrap gap-2">
        <input
          className="input min-w-[200px] flex-1 sm:max-w-md"
          value={text ?? ""}
          onChange={(e) => setText(e.target.value || undefined)}
          placeholder={L("ابحث: BOS، سيولة، سبريد…", "Search: BOS, liquidity, spread…")}
          aria-label={L("بحث في القاموس", "Search the dictionary")}
        />
        {[...new Set(all.map((i) => i.topic))].filter(Boolean).map((t) => (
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
      ) : !all.length ? (
        <NoContent />
      ) : !list.length ? (
        <Card>
          <Empty title={L("لا مصطلح بهذا الاسم", "No such term")} />
        </Card>
      ) : (
        <ul className="gap-x-12 lg:columns-2">
          {list.map((i) => (
            <li key={i.id} className="break-inside-avoid border-b border-hair py-4">
              <button className="flex w-full items-baseline gap-2 text-start hover:underline" onClick={() => setId(i.id)}>
                {i.abbr && <span className="num font-semibold text-ink">{i.abbr}</span>}
                <span className="font-semibold">{T(i.title)}</span>
                <span className="ms-auto text-xs text-ink-3" dir={ar ? "ltr" : "rtl"}>
                  {ar ? i.title.en : i.title.ar}
                </span>
              </button>
              <p className="mt-1.5 text-sm leading-7 text-ink-2">{T(i.summary)}</p>
              {i.schools.length > 0 && (
                <dl className="mt-2 space-y-1 text-xs">
                  {i.schools.map((s) => (
                    <div key={s.school}>
                      <dt className="inline font-semibold text-ink">{s.school}: </dt>
                      <dd className="inline text-ink-2">{T(s.text)}</dd>
                    </div>
                  ))}
                </dl>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
