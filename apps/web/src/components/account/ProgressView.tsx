"use client";
import Link from "next/link";
import { call } from "@/lib/client";
import { useApi } from "@/hooks/useApi";
import { useRecords } from "@/hooks/useRecords";
import { Icon } from "../Icon";
import { Bar, Card, Empty, Failed, Loading, Note, PageHead, Private, Stat, Switch, useAction, useDates, useL } from "../ui/kit";

export interface ProgressData {
  achievements: {
    id: string;
    title: { ar: string; en: string };
    rule: { ar: string; en: string };
    at?: number;
    have: number;
    need: number;
    source?: string;
  }[];
  hidden: string[];
  routine: { due: number; done: number; postponed: number; skipped: number };
  goals: { id: string; progress: { value: number; target: number; percent?: number } | null }[];
}
export function ProgressPanel() {
  const { L, T } = useL();
  const d = useDates();
  const q = useApi<ProgressData>("/progress");
  const { run } = useAction();
  if (q.error) return <Failed error={q.error} retry={() => void q.reload()} />;
  if (!q.data) return <Loading />;
  const { achievements: a, hidden } = q.data;
  return (
    <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {[...a]
        .sort((x, y) => Number(!!y.at) - Number(!!x.at) || y.have / y.need - x.have / x.need)
        .map((x) => (
          <li key={x.id} className={`card p-4 ${x.at ? "border-accent-line" : ""}`}>
            <div className="flex items-start gap-3">
              <span
                className={`grid h-11 w-11 flex-none place-items-center rounded-full border ${x.at ? "border-accent bg-accent-wash text-accent" : "border-hair text-ink-3"}`}
              >
                <Icon name="trophy" size={20} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{T(x.title)}</p>
                <p className="text-xs text-ink-2">{T(x.rule)}</p>
              </div>
            </div>
            {x.at ? (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-hair pt-2 text-xs text-ink-3">
                {d.date(x.at)}
                <Switch
                  on={!hidden.includes(x.id)}
                  label={L("ضمن ملفي العام", "On my public profile")}
                  onChange={(on) =>
                    void run(() =>
                      call("PUT", "/progress/hidden", { hidden: on ? hidden.filter((h) => h !== x.id) : [...hidden, x.id] }),
                    ).then(() => q.reload())
                  }
                />
              </div>
            ) : (
              <div className="mt-3 flex items-center gap-2">
                <span className="flex-1">
                  <Bar value={(x.have / x.need) * 100} />
                </span>
                <span className="num text-xs">
                  {x.have}/{x.need}
                </span>
              </div>
            )}
          </li>
        ))}
    </ul>
  );
}
function Inner() {
  const { L } = useL();
  const q = useApi<ProgressData>("/progress");
  const coach = useApi<{ total: number; completed: number }>("/coach");
  const tests = useRecords("backtest");
  const replays = useRecords("replay");
  const r = q.data?.routine;
  return (
    <>
      <PageHead
        icon="trophy"
        title={L("التقدم والإنجازات", "Progress and achievements")}
        sub={L(
          "مبنية على التعلم والالتزام والمختبر. لا مكافأة على عدد الصفقات أو حجمها أو ربحها.",
          "Built on learning, discipline and the lab. Nothing rewards the number, size or profit of trades.",
        )}
      />
      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat
          label={L("دروس مكتملة", "Lessons done")}
          href="/academy"
          value={<span className="num">{coach.data ? `${coach.data.completed}/${coach.data.total}` : "—"}</span>}
        />
        <Stat
          label={L("اختبارات موثقة", "Documented tests")}
          href="/lab/backtest"
          value={<span className="num">{tests.items.length}</span>}
        />
        <Stat
          label={L("جلسات تدريب", "Practice sessions")}
          href="/lab/replay"
          value={<span className="num">{replays.items.filter((x) => x.data.done).length}</span>}
        />
        <Stat
          label={L("الروتين (7 أيام)", "Routine (7 days)")}
          href="/routine"
          value={<span className="num">{r?.due ? `${Math.round((r.done / r.due) * 100)}%` : "—"}</span>}
        />
      </div>
      {q.data && !q.data.achievements.some((a) => a.at) && (
        <Card className="mb-4">
          <Empty
            icon="trophy"
            title={L("إنجازك الأول قريب", "Your first achievement is close")}
            text={L("أكمل درسًا أو احفظ أول تحليل.", "Finish a lesson or save your first analysis.")}
            action={
              <Link className="btn" href="/academy/from-zero">
                {L("ابدأ", "Start")}
              </Link>
            }
          />
        </Card>
      )}
      <ProgressPanel />
      <Note className="mt-4">
        {L(
          "كل إنجاز يُحسب من سجلاتك المحفوظة وله تاريخ ومصدر، فلا يُمنح بإعادة النقر. ويظهر للآخرين فقط إذا جعلت حقل الإنجازات عامًا في ملفك.",
          "Each achievement is derived from your saved records, with a date and a source, so clicking again earns nothing. Others see them only if you make the achievements field public in your profile.",
        )}
      </Note>
    </>
  );
}
export const ProgressView = () => (
  <Private>
    <Inner />
  </Private>
);
