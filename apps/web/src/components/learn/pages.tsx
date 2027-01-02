"use client";
import { useState } from "react";
import Link from "next/link";
import { useApi } from "@/hooks/useApi";
import { useParam } from "@/hooks/useParam";
import { useApp } from "@/store/useApp";
import { call } from "@/lib/client";
import { Icon } from "../Icon";
import { Ring } from "../ui/charts";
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
export function CoachPanel({ compact }: { compact?: boolean }) {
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
      <Card title={L("المدرب", "Coach")} icon="spark">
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
    <Card
      title={L("المدرب الآلي", "AI coach")}
      icon="spark"
      actions={c?.level && <Badge tone="gold">{L(...LEVEL[c.level as ItemBrief["level"]])}</Badge>}
    >
      {!c ? (
        <Loading rows={1} />
      ) : (
        <div className="space-y-4">
          {c.next ? (
            <Link href={`/academy?id=${c.next.id}`} className={compact ? "block text-sm hover:underline" : "tile block"}>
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
          {c.total > 0 && <Progress done={c.completed} total={c.total} />}
          {!compact && c.weak.length > 0 && (
            <div>
              <p className="mb-1.5 text-sm font-semibold">{L("يستحق المراجعة", "Worth another look")}</p>
              <ul className="space-y-1.5">
                {c.weak.map((w) => (
                  <li key={w.id}>
                    <Link
                      href={`/academy?id=${w.id}`}
                      className="raised flex items-center justify-between gap-2 px-3 py-2 text-sm hover:border-accent"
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
            <button className={compact ? "btn-line" : "btn"} disabled={busy || ask.trim().length < 2} aria-label={L("اسأل", "Ask")}>
              <Icon name="send" size={16} />
            </button>
          </form>
          {ans &&
            (ans.answer ? (
              <div className="matte p-3 text-sm leading-7">
                <p className="whitespace-pre-line">{ans.answer}</p>
                <p className="mt-2 flex flex-wrap gap-1.5 text-xs">
                  {ans.sources.map((s) => (
                    <Link key={s.id} className="chip hover:border-accent" href={`${ROUTE_OF[s.kind]}?id=${s.id}`}>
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
    <ol className="relative space-y-2">
      {items.map((i, n) => {
        const p = progress[i.id];
        const done = p?.status === "completed";
        return (
          <li key={i.id}>
            <button
              className={`tile flex w-full items-center gap-3 text-start ${i.id === current ? "!border-accent" : ""}`}
              onClick={() => onOpen(i.id)}
            >
              <span
                className={`num grid h-9 w-9 flex-none place-items-center rounded-full border ${done ? "border-up bg-up-wash text-up-ink" : i.id === current ? "border-accent text-accent-ink" : "border-hair text-ink-3"}`}
              >
                {done ? <Icon name="check" size={16} /> : n + 1}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{T(i.title)}</span>
                <span className="block truncate text-sm text-ink-2">{T(i.summary)}</span>
              </span>
              <span className="flex-none text-end text-xs text-ink-3">
                {i.minutes > 0 && (
                  <span className="block">
                    <span className="num">{i.minutes}</span> {L("د", "min")}
                  </span>
                )}
                {p && p.attempts > 0 && <span className="num text-accent-ink">{p.best}%</span>}
                {i.id === current && <span className="block text-accent-ink">{L("أنت هنا", "You are here")}</span>}
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}
export function FromZeroView() {
  const { L } = useL();
  const q = useLibrary("lesson");
  const [id, setId] = useParam("id");
  const items = (q.data?.items ?? []).filter((i) => i.track === "zero");
  if (id) return <Reader id={id} onBack={() => setId(undefined)} onOpen={setId} next={items[items.findIndex((x) => x.id === id) + 1]} />;
  const done = items.filter((i) => q.data?.progress[i.id]?.status === "completed").length;
  return (
    <>
      <PageHead
        icon="learn"
        title={L("ابدأ من الصفر", "Start from zero")}
        sub={L(
          "مسار متدرج: شرح ومثال وتمرين واختبار قصير لكل درس. بلا إيداع وبلا مخاطرة مالية.",
          "A step-by-step path: explanation, example, exercise and a short test. No deposit, no money at risk.",
        )}
      />
      {q.error ? (
        <Failed error={q.error} retry={() => void q.reload()} />
      ) : !q.data ? (
        <Loading />
      ) : (
        <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
          <div>{items.length ? <Path items={items} progress={q.data.progress} onOpen={setId} /> : <NoContent />}</div>
          <div className="space-y-4">
            {items.length > 0 && (
              <Card title={L("تقدمك", "Your progress")} icon="target">
                <div className="grid place-items-center">
                  <Ring value={Math.round((done / items.length) * 100)} size={120} label={L("المسار", "Path")} />
                </div>
              </Card>
            )}
            <PlacementCard />
            <Card title={L("طبّق ما تعلمته", "Practise it")} icon="briefcase">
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
    <Card title={L("واجبات فرقي", "Assignments from my teams")} icon="check">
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
      <Link className="text-sm font-semibold hover:text-accent-ink" href={`/community/teams?id=${id}&tab=tasks`}>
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
      <PageHead
        icon="cap"
        title={L("الأكاديمية", "Academy")}
        sub={L(
          "دروس معتمدة وواجبات وتقييم. إكمال الدرس يعني اجتياز اختباره، لا مجرد قراءته.",
          "Approved lessons, assignments and assessment. Finishing a lesson means passing its test, not just reading it.",
        )}
      />
      <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
        <div className="space-y-5">
          <div className="grid gap-2 sm:grid-cols-3">
            {(
              [
                ["/academy/from-zero", "learn", "ابدأ من الصفر", "From zero"],
                ["/academy/guide", "map", "خريطة التداول", "Trading map"],
                ["/academy/fundamentals", "markets", "أساسيات الأسواق", "Fundamentals"],
                ["/academy/dictionary", "search", "القاموس", "Dictionary"],
                ["/academy/islamic", "scale", "التداول الشرعي", "Islamic trading"],
                ["/academy/articles", "news", "المقالات", "Articles"],
              ] as const
            ).map(([href, icon, a, e]) => (
              <Link key={href} href={href} className="tile flex items-center gap-2.5 text-sm font-semibold">
                <Icon name={icon} size={18} className="text-accent" />
                {L(a, e)}
              </Link>
            ))}
          </div>
          {q.error ? (
            <Failed error={q.error} retry={() => void q.reload()} />
          ) : !q.data ? (
            <Loading />
          ) : !items.length ? (
            <NoContent />
          ) : (
            <>
              <input
                className="input"
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder={L("ابحث في الدروس", "Search lessons")}
                aria-label={L("ابحث في الدروس", "Search lessons")}
              />
              {Object.keys(TRACK)
                .filter((t) => found.some((i) => i.track === t))
                .map((t) => {
                  const l = found.filter((i) => i.track === t);
                  return (
                    <section key={t}>
                      <div className="mb-2 flex items-center gap-4">
                        <h2 className="font-semibold">{L(...TRACK[t]!)}</h2>
                        <span className="w-40">
                          <Progress done={l.filter((i) => q.data!.progress[i.id]?.status === "completed").length} total={l.length} />
                        </span>
                      </div>
                      <Path items={l} progress={q.data!.progress} onOpen={setId} />
                    </section>
                  );
                })}
            </>
          )}
        </div>
        <div className="space-y-4">
          <CoachPanel />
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
        icon="map"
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
        <div className="grid gap-4 xl:grid-cols-[1fr_340px]">
          <div className="card hidden overflow-x-auto p-3 md:block" dir="ltr">
            <svg viewBox={`0 0 820 ${h}`} className="min-w-[720px]" role="group" aria-label={L("خريطة التعلم", "Learning map")}>
              <polyline
                fill="none"
                stroke="var(--accent-line)"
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
                      stroke={on ? "var(--accent)" : done ? "var(--up)" : "var(--hair)"}
                      strokeWidth={on ? 3 : 1.5}
                    />
                    <text x={p.x} y={p.y + 5} textAnchor="middle" fontSize={15} fill={on ? "var(--accent-ink)" : "var(--ink-2)"}>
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
                  className={`tile flex w-full items-center gap-3 text-start ${i.id === cur?.id ? "!border-accent" : ""}`}
                  onClick={() => setId(i.id)}
                >
                  <span className="num text-accent-ink">{n + 1}</span>
                  {T(i.title)}
                </button>
              </li>
            ))}
          </ol>
          {cur && (
            <Card title={T(cur.title)} icon="map" className="hidden md:block">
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
                    <Link key={l.id} className="block text-sm hover:text-accent-ink" href={`/academy?id=${l.id}`}>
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
    <div className="mt-6 rounded border border-accent-line p-4">
      <p className="mb-2 flex items-center gap-2 text-sm font-semibold text-accent-ink">
        <Icon name="calendar" size={16} />
        {L("في التقويم", "On the calendar")}
      </p>
      {hits.length ? (
        hits.map((e) => (
          <Link key={e.id} href={`/calendar?id=${e.id}`} className="flex justify-between gap-2 py-1 text-sm hover:text-accent-ink">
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
    icon="markets"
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
      icon="scale"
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
      icon="shield"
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
    icon="news"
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
        icon="search"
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
          <Empty icon="search" title={L("لا مصطلح بهذا الاسم", "No such term")} />
        </Card>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {list.map((i) => (
            <li key={i.id} className="card p-4">
              <button className="flex w-full items-baseline gap-2 text-start hover:text-accent-ink" onClick={() => setId(i.id)}>
                {i.abbr && <span className="num font-semibold text-accent-ink">{i.abbr}</span>}
                <span className="font-semibold">{T(i.title)}</span>
                <span className="ms-auto text-xs text-ink-3" dir={ar ? "ltr" : "rtl"}>
                  {ar ? i.title.en : i.title.ar}
                </span>
              </button>
              <p className="mt-1.5 text-sm leading-7 text-ink-2">{T(i.summary)}</p>
              {i.schools.length > 0 && (
                <dl className="mt-2 space-y-1 border-t border-hair pt-2 text-xs">
                  {i.schools.map((s) => (
                    <div key={s.school}>
                      <dt className="inline font-semibold text-accent-ink">{s.school}: </dt>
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
