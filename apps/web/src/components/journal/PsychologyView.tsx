"use client";
import { useMemo, useState } from "react";
import type { RecordData } from "@tradingworld/shared";
import { useApi } from "@/hooks/useApi";
import { useRecords } from "@/hooks/useRecords";
import { Icon } from "../Icon";
import { Card, Empty, Loading, Note, PageHead, Private, Segments, useAction, useDates, useL } from "../ui/kit";
import type { Words } from "../ui/form";
import { useRemove } from "../work/parts";

type Key = keyof RecordData<"psychology">["scores"];
const KEYS: [Key, ...Words][] = [
  ["focus", "التركيز", "Focus"],
  ["confidence", "الثقة", "Confidence"],
  ["patience", "الصبر", "Patience"],
  ["sleep", "النوم", "Sleep"],
  ["anxiety", "القلق", "Anxiety"],
  ["rush", "الاستعجال", "Rush"],
  ["fear", "الخوف", "Fear"],
  ["greed", "الطمع", "Greed"],
  ["fatigue", "الإرهاق", "Fatigue"],
];
const WHEN: Record<RecordData<"psychology">["when"], Words> = {
  before: ["قبل التداول", "Before trading"],
  after: ["بعد التداول", "After trading"],
  day: ["عن اليوم كله", "About the day"],
};
interface T {
  id: string;
  openedAt: number;
  rMultiple?: number;
  meta: { followedPlan?: boolean };
}
const MIN = 10;
/** Compares days with a state recorded: only counts what the user entered, and says nothing below ten days on each side. */
function patterns(items: { data: RecordData<"psychology"> }[], trades: T[]) {
  const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  const byDay = new Map<string, { plan: number; n: number }>();
  for (const t of trades)
    if (t.meta.followedPlan !== undefined) {
      const d = byDay.get(day(t.openedAt * 1000)) ?? { plan: 0, n: 0 };
      byDay.set(day(t.openedAt * 1000), { plan: d.plan + Number(t.meta.followedPlan), n: d.n + 1 });
    }
  return KEYS.flatMap(([k]) => {
    const g = { hi: { plan: 0, n: 0, days: 0 }, lo: { plan: 0, n: 0, days: 0 } };
    for (const i of items) {
      const s = i.data.scores[k];
      const d = byDay.get(day(i.data.at));
      if (!s || s === 3 || !d) continue;
      const x = s > 3 ? g.hi : g.lo;
      x.plan += d.plan;
      x.n += d.n;
      x.days++;
    }
    if (g.hi.days < MIN || g.lo.days < MIN) return [];
    const [hi, lo] = [g.hi.plan / g.hi.n, g.lo.plan / g.lo.n];
    return Math.abs(hi - lo) >= 0.15 ? [{ k, hi: hi * 100, lo: lo * 100, days: g.hi.days + g.lo.days }] : [];
  });
}
function Inner() {
  const { L } = useL();
  const d = useDates();
  const q = useRecords("psychology");
  const trades = useApi<{ trades: T[] }>("/journal?mode=all");
  const { busy, run } = useAction();
  const remove = useRemove("psychology", q);
  const [when, setWhen] = useState<RecordData<"psychology">["when"]>("before");
  const [scores, setScores] = useState<RecordData<"psychology">["scores"]>({});
  const [note, setNote] = useState("");
  const found = useMemo(() => patterns(q.items, trades.data?.trades ?? []), [q.items, trades.data]);
  const empty = !Object.values(scores).some(Boolean) && !note.trim();
  return (
    <>
      <PageHead
        icon="heart"
        title={L("النفسية", "State of mind")}
        sub={L(
          "تسجيل اختياري لحالتك. ليس تشخيصًا ولا بديلًا عن مختص، ولا يراه غيرك.",
          "An optional log of how you feel. Not a diagnosis, not a substitute for a professional, and only you can see it.",
        )}
      />
      <div className="grid gap-4 lg:grid-cols-[1.1fr_1fr]">
        <Card title={L("كيف أنت الآن؟", "How are you now?")} icon="heart">
          <Segments
            label={L("الوقت", "When")}
            value={when}
            onChange={setWhen}
            items={(Object.keys(WHEN) as (keyof typeof WHEN)[]).map((id) => ({ id, label: L(...WHEN[id]) }))}
          />
          <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
            {KEYS.map(([k, a, e]) => (
              <div key={k} className="flex items-center justify-between gap-2">
                <span className="text-sm">{L(a, e)}</span>
                <span className="flex gap-1" role="radiogroup" aria-label={L(a, e)}>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button
                      key={n}
                      type="button"
                      role="radio"
                      aria-checked={scores[k] === n}
                      aria-label={`${n}/5`}
                      className={`num grid h-8 w-8 place-items-center rounded-full border text-xs ${scores[k] === n ? "sel border-transparent" : "border-hair text-ink-2 hover:border-accent"}`}
                      onClick={() => setScores({ ...scores, [k]: scores[k] === n ? undefined : n })}
                    >
                      {n}
                    </button>
                  ))}
                </span>
              </div>
            ))}
          </div>
          <textarea
            className="input mt-4"
            rows={3}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={L("ملاحظة اختيارية", "Optional note")}
            aria-label={L("ملاحظة", "Note")}
          />
          <button
            className="btn mt-3"
            disabled={busy || empty}
            onClick={() =>
              void run(() => q.save({ when, scores, note: note.trim(), at: Date.now() }), L("سُجلت حالتك", "Saved")).then(
                (r) => r && (setScores({}), setNote("")),
              )
            }
          >
            {L("تسجيل", "Save")}
          </button>
        </Card>
        <Card title={L("أنماط ظهرت في سجلك", "Patterns in your log")} icon="brain">
          {found.length ? (
            <ul className="space-y-3">
              {found.map((f) => {
                const [, a, e] = KEYS.find((x) => x[0] === f.k)!;
                return (
                  <li key={f.k} className="raised p-3 text-sm">
                    <p className="font-semibold">{L(a, e)}</p>
                    <p className="mt-1 text-ink-2">
                      {L("التزامك بالخطة في الأيام المرتفعة", "Plan kept on high days")} <span className="num">{Math.round(f.hi)}%</span>،{" "}
                      {L("وفي المنخفضة", "on low days")} <span className="num">{Math.round(f.lo)}%</span>.
                    </p>
                    <p className="mt-1 text-xs text-ink-3">
                      {L("من", "From")} {f.days} {L("يومًا مسجلًا. ارتباط وليس سببًا.", "recorded days. A link, not a cause.")}
                    </p>
                  </li>
                );
              })}
            </ul>
          ) : (
            <Empty
              icon="brain"
              title={L("لا نمط واضح بعد", "No clear pattern yet")}
              text={L(
                `يظهر النمط بعد ${MIN} أيام مرتفعة و${MIN} منخفضة مرتبطة بصفقات مسجل فيها الالتزام.`,
                `A pattern needs ${MIN} high and ${MIN} low days tied to trades with plan-following recorded.`,
              )}
            />
          )}
          <Note className="mt-3" icon="info">
            {L(
              "إن كان التداول يؤثر على نومك أو حياتك اليومية، توقف وتحدث مع شخص تثق به أو مختص.",
              "If trading is affecting your sleep or daily life, stop and talk to someone you trust or a professional.",
            )}
          </Note>
        </Card>
      </div>
      <Card className="mt-4" title={L("السجل", "Log")} icon="history">
        {q.loading && !q.items.length ? (
          <Loading rows={2} />
        ) : q.items.length ? (
          <ul className="divide-y divide-hair">
            {q.items.slice(0, 60).map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-2 py-2.5 text-sm">
                <span className="w-32 text-xs text-ink-3">{d.full(r.data.at)}</span>
                <span className="chip">{L(...WHEN[r.data.when])}</span>
                {KEYS.filter(([k]) => r.data.scores[k]).map(([k, a, e]) => (
                  <span key={k} className="chip">
                    {L(a, e)} <span className="num">{r.data.scores[k]}</span>
                  </span>
                ))}
                <span className="min-w-0 flex-1 text-ink-2">{r.data.note}</span>
                <button className="btn-icon" aria-label={L("حذف", "Delete")} onClick={() => void remove(r)}>
                  <Icon name="trash" size={15} />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-ink-3">{L("لا تسجيلات بعد.", "Nothing recorded yet.")}</p>
        )}
      </Card>
    </>
  );
}
export const PsychologyView = () => (
  <Private>
    <Inner />
  </Private>
);
