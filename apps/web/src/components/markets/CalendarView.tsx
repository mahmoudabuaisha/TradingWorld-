"use client";
import { useState } from "react";
import Link from "next/link";
import { dateKey, type Role, can } from "@tradingworld/shared";
import { call } from "@/lib/client";
import { useApi } from "@/hooks/useApi";
import { useParam } from "@/hooks/useParam";
import { useApp, zoneOf } from "@/store/useApp";
import { useNow } from "../shell/SheetBar";
import { hms } from "@/store/useTimer";
import { Icon } from "../Icon";
import { AssetIcon } from "../ui/AssetIcon";
import {
  Badge,
  Card,
  Checks,
  Dialog,
  Empty,
  Failed,
  Loading,
  Note,
  PageHead,
  Segments,
  useAction,
  useDates,
  useL,
  type Tone,
} from "../ui/kit";
import { SymbolSelect, type Words } from "../ui/form";

export const IMPORTANCE: Record<"high" | "medium" | "low", [string, string, Tone | undefined]> = {
  high: ["مرتفع", "High", "down"],
  medium: ["متوسط", "Medium", "warn"],
  low: ["منخفض", "Low", undefined],
};
type Imp = keyof typeof IMPORTANCE;
interface Bi {
  ar?: string;
  en?: string;
}
export interface EventRow {
  id: string;
  title: Bi;
  country: string;
  currency: string;
  importance: Imp;
  at: number;
  previous: string;
  forecast: string;
  actual: string;
  revised: string;
  source: string;
  sourceUrl?: string;
  concept: string;
  about: Bi;
}
const LEADS: [number, string, string][] = [
  [0, "وقت الصدور", "At release"],
  [5, "قبل 5 دقائق", "5 min before"],
  [15, "قبل 15 دقيقة", "15 min before"],
  [60, "قبل ساعة", "1 hour before"],
  [1440, "قبل يوم", "1 day before"],
];
export function useEvents(days: number, back = 0) {
  const start = Math.floor(Date.now() / 36e5) * 36e5 - back * 864e5;
  return useApi<{ events: EventRow[]; source: string | null }>(`/calendar?from=${start}&to=${start + (days + back) * 864e5}`, 60_000);
}
export function CalendarView() {
  const { L, T } = useL();
  const d = useDates();
  const app = useApp();
  const tz = zoneOf(app);
  const now = useNow();
  const [span, setSpan] = useState<"day" | "week" | "month">("week");
  const [imp, setImp] = useState<Imp[]>([]);
  const [cur, setCur] = useState<string[]>([]);
  const [id, setId] = useParam("id");
  const q = useEvents(span === "day" ? 1 : span === "week" ? 7 : 31, 1);
  const rem = useApi<{ reminders: Record<string, number> }>(app.token ? "/calendar/reminders" : null);
  const { run } = useAction();
  const all = q.data?.events ?? [];
  const rows = all.filter((e) => (!imp.length || imp.includes(e.importance)) && (!cur.length || cur.includes(e.currency)));
  const days = [...new Set(rows.map((e) => dateKey(e.at, tz)))];
  const next = now ? rows.find((e) => e.at > now) : undefined;
  const ev = all.find((e) => e.id === id);
  const manage = !!app.user && can(app.user.role as Role, "calendar.manage");
  return (
    <>
      <PageHead
        icon="calendar"
        title={L("التقويم الاقتصادي", "Economic calendar")}
        sub={L(`الفعلي والمتوقع والسابق، بتوقيتك (${tz}).`, `Actual, forecast and previous, in your time (${tz}).`)}
        actions={
          manage && (
            <Link className="btn-line" href="/admin?tab=calendar">
              <Icon name="plus" size={15} />
              {L("إضافة حدث", "Add event")}
            </Link>
          )
        }
      />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Segments
          label={L("الفترة", "Period")}
          value={span}
          onChange={setSpan}
          items={[
            { id: "day", label: L("24 ساعة", "24 hours") },
            { id: "week", label: L("أسبوع", "Week") },
            { id: "month", label: L("شهر", "Month") },
          ]}
        />
        <Checks
          options={(Object.keys(IMPORTANCE) as Imp[]).map((k) => ({ id: k, label: L(IMPORTANCE[k][0], IMPORTANCE[k][1]) }))}
          value={imp}
          onChange={(v) => setImp(v as Imp[])}
        />
        {all.length > 0 && (
          <Checks options={[...new Set(all.map((e) => e.currency))].map((c) => ({ id: c, label: c }))} value={cur} onChange={setCur} />
        )}
      </div>
      {next && now && (
        <div className="card mb-4 flex flex-wrap items-center gap-3 border-accent-line p-4">
          <Icon name="timer" size={20} className="text-accent" />
          <span>
            <span className="block text-xs text-ink-3">{L("الحدث القادم", "Next event")}</span>
            <b>{T(next.title)}</b> ({next.currency})
          </span>
          <span className="num ms-auto text-2xl font-semibold text-accent-ink">{hms((next.at - now) / 1000)}</span>
        </div>
      )}
      {q.error ? (
        <Failed error={q.error} retry={() => void q.reload()} />
      ) : !q.data ? (
        <Loading />
      ) : !rows.length ? (
        <Card>
          <Empty
            icon="calendar"
            title={
              all.length
                ? L("لا أحداث بهذه الفلاتر", "No events match")
                : L("لا أحداث مُدخلة لهذه الفترة", "No events entered for this period")
            }
            text={
              all.length
                ? undefined
                : L(
                    "لم يُربط مزود بيانات اقتصادية بعد. تُضاف الأحداث يدويًا من الإدارة مع مصدرها، ولا نعرض مواعيد غير موثقة.",
                    "No economic data provider is connected yet. Events are entered by the admins with their source; nothing unsourced is shown.",
                  )
            }
          />
        </Card>
      ) : (
        <div className="space-y-4">
          {days.map((day) => (
            <Card key={day} title={d.plain(day)} icon="calendar" pad={false}>
              <div className="overflow-x-auto">
                <table className="table">
                  <thead>
                    <tr>
                      {[
                        L("الوقت", "Time"),
                        L("العملة", "Currency"),
                        L("الحدث", "Event"),
                        L("الأهمية", "Importance"),
                        L("الفعلي", "Actual"),
                        L("المتوقع", "Forecast"),
                        L("السابق", "Previous"),
                        L("تذكير", "Reminder"),
                      ].map((h) => (
                        <th key={h}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rows
                      .filter((e) => dateKey(e.at, tz) === day)
                      .map((e) => (
                        <tr key={e.id} className={now && e.at < now ? "opacity-75" : ""}>
                          <td className="num">{d.time(e.at)}</td>
                          <td className="num font-semibold">{e.currency}</td>
                          <td>
                            <button className="text-start hover:text-accent-ink" onClick={() => setId(e.id)}>
                              {T(e.title)}
                            </button>
                          </td>
                          <td>
                            <Badge tone={IMPORTANCE[e.importance][2]}>{L(IMPORTANCE[e.importance][0], IMPORTANCE[e.importance][1])}</Badge>
                          </td>
                          <td className="num font-semibold">{e.actual || "—"}</td>
                          <td className="num">{e.forecast || "—"}</td>
                          <td className="num">
                            {e.previous || "—"}
                            {e.revised && <span className="text-xs text-ink-3"> → {e.revised}</span>}
                          </td>
                          <td>
                            {app.token && now && e.at > now ? (
                              <select
                                className="input !h-9 w-36 text-xs"
                                aria-label={L("تذكير", "Reminder")}
                                value={rem.data?.reminders[e.id] ?? ""}
                                onChange={(x) =>
                                  void run(() =>
                                    call("PUT", `/calendar/${e.id}/reminder`, {
                                      minutes: x.target.value === "" ? null : Number(x.target.value),
                                    }),
                                  ).then(() => rem.reload())
                                }
                              >
                                <option value="">{L("بلا تذكير", "None")}</option>
                                {LEADS.map(([m, a, en]) => (
                                  <option key={m} value={m}>
                                    {L(a, en)}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              "—"
                            )}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </Card>
          ))}
        </div>
      )}
      <Note className="mt-4">
        {L("ما معنى كل مؤشر؟ راجع", "What does each figure mean? See")}{" "}
        <Link className="underline" href="/academy/fundamentals">
          {L("أساسيات الأسواق", "Market fundamentals")}
        </Link>
        .
      </Note>
      {ev && (
        <Dialog title={T(ev.title)} icon="calendar" onClose={() => setId(undefined)}>
          <p className="text-sm text-ink-2">
            {ev.country} · {ev.currency} · {d.full(ev.at)}
          </p>
          <dl className="my-4 grid grid-cols-3 gap-2 text-center">
            {(
              [
                [["الفعلي", "Actual"], ev.actual],
                [["المتوقع", "Forecast"], ev.forecast],
                [["السابق", "Previous"], ev.previous],
              ] as [Words, string][]
            ).map(([k, v]) => (
              <div key={k[1]} className="raised p-3">
                <dt className="text-xs text-ink-3">{L(...k)}</dt>
                <dd className="num text-lg font-semibold">{v || "—"}</dd>
              </div>
            ))}
          </dl>
          {T(ev.about) && <p className="text-sm leading-7">{T(ev.about)}</p>}
          <p className="mt-3 text-xs text-ink-3">
            {L("المصدر", "Source")}:{" "}
            {ev.sourceUrl ? (
              <a className="underline" href={ev.sourceUrl} target="_blank" rel="noopener noreferrer">
                {ev.source}
              </a>
            ) : (
              ev.source
            )}
          </p>
          {ev.concept && (
            <Link className="btn-line mt-3" href={`/academy/fundamentals?q=${encodeURIComponent(ev.concept)}`}>
              <Icon name="learn" size={15} />
              {L("تعلّم المفهوم", "Learn the concept")}
            </Link>
          )}
        </Dialog>
      )}
    </>
  );
}
interface NewsRow {
  id: string;
  title: Bi;
  summary: Bi;
  source: string;
  url: string;
  publishedAt: number;
  symbols: string[];
  currencies: string[];
  topic: string;
  importance: Imp;
  opinion: boolean;
}
export function NewsView() {
  const { L, T } = useL();
  const d = useDates();
  const app = useApp();
  const [text, setText] = useState("");
  const [symbol, setSymbol] = useParam("symbol");
  const [imp, setImp] = useState<"" | Imp>("");
  const p = new URLSearchParams();
  if (text.trim().length > 1) p.set("q", text.trim());
  if (symbol) p.set("symbol", symbol);
  if (imp) p.set("importance", imp);
  const q = useApi<{ items: NewsRow[] }>(`/news?${p.toString()}`, 60_000);
  const manage = !!app.user && can(app.user.role as Role, "calendar.manage");
  return (
    <>
      <PageHead
        icon="news"
        title={L("الأخبار", "News")}
        sub={L(
          "كل خبر بمصدره ووقته ورابطه، والرأي مفصول عن الخبر.",
          "Every item with its source, time and link; opinion is kept apart from news.",
        )}
        actions={
          manage && (
            <Link className="btn-line" href="/admin?tab=news">
              <Icon name="plus" size={15} />
              {L("إضافة خبر", "Add news")}
            </Link>
          )
        }
      />
      <div className="mb-4 flex flex-wrap gap-2">
        <input
          className="input min-w-[180px] flex-1 sm:max-w-sm"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={L("بحث في الأخبار", "Search news")}
          aria-label={L("بحث", "Search")}
        />
        <div className="w-48">
          <SymbolSelect value={symbol ?? ""} optional onChange={(s) => setSymbol(s || undefined)} label={L("الأصل", "Instrument")} />
        </div>
        <Segments
          label={L("الأهمية", "Importance")}
          value={imp}
          onChange={setImp}
          items={[
            { id: "", label: L("الكل", "All") },
            { id: "high", label: L("مرتفع", "High") },
            { id: "medium", label: L("متوسط", "Medium") },
          ]}
        />
      </div>
      {q.error ? (
        <Failed error={q.error} retry={() => void q.reload()} />
      ) : !q.data ? (
        <Loading />
      ) : !q.data.items.length ? (
        <Card>
          <Empty
            icon="news"
            title={L("لا أخبار بعد", "No news yet")}
            text={L(
              "لم يُربط مزود أخبار بعد. تُضاف الأخبار يدويًا من الإدارة مع مصدرها ورابطها الأصلي.",
              "No news provider is connected yet. Items are added by the admins with the source and the original link.",
            )}
          />
        </Card>
      ) : (
        <ul className="grid gap-3 lg:grid-cols-2">
          {q.data.items.map((n) => (
            <li key={n.id} className="card flex flex-col p-4">
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge tone={IMPORTANCE[n.importance][2]}>{L(IMPORTANCE[n.importance][0], IMPORTANCE[n.importance][1])}</Badge>
                {n.topic && <span className="chip">{n.topic}</span>}
                {n.opinion && <Badge tone="warn">{L("رأي", "Opinion")}</Badge>}
                <span className="ms-auto text-xs text-ink-3">{d.full(n.publishedAt)}</span>
              </div>
              <h2 className="mt-2 font-semibold leading-7">{T(n.title)}</h2>
              {T(n.summary) && <p className="mt-1 text-sm leading-7 text-ink-2">{T(n.summary)}</p>}
              <div className="mt-auto flex flex-wrap items-center gap-2 pt-3">
                <a
                  className="flex items-center gap-1 text-xs text-accent-ink underline"
                  href={n.url}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {n.source}
                  <Icon name="external" size={12} />
                </a>
                <span className="ms-auto flex flex-wrap gap-1.5">
                  {n.symbols.map((s) => (
                    <Link
                      key={s}
                      className="chip hover:border-accent"
                      href={`/chart?symbol=${s}&at=${Math.floor(n.publishedAt / 1000)}`}
                      title={L("افتح على الشارت", "Open on the chart")}
                    >
                      <AssetIcon symbol={s} size={14} />
                      {s}
                    </Link>
                  ))}
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
