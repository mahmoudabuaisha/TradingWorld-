"use client";
import { useState } from "react";
import Link from "next/link";
import type { WorkspaceRecord, RecordData } from "@tradingworld/shared";
import { call } from "@/lib/client";
import { useApi } from "@/hooks/useApi";
import { useParam } from "@/hooks/useParam";
import { useRecords } from "@/hooks/useRecords";
import { useApp } from "@/store/useApp";
import { Icon } from "../Icon";
import { Ring } from "../ui/charts";
import { AssetIcon } from "../ui/AssetIcon";
import { Badge, Card, Empty, fmt, Loading, Note, PageHead, Private, signClass, useAction, useDates, useL } from "../ui/kit";
import { MODE, SideBadge, type Trade } from "./trades";

type Review = RecordData<"review">;
const RESULT: Record<Review["result"], [string, string]> = {
  win: ["ربح", "Win"],
  loss: ["خسارة", "Loss"],
  breakeven: ["تعادل", "Break-even"],
  unknown: ["غير معروفة", "Unknown"],
};
function Panel({ t, r, onDone }: { t: Trade; r?: WorkspaceRecord<Review>; onDone: () => void }) {
  const { L } = useL();
  const { busy, run } = useAction();
  const lessons = useRecords("lesson");
  const make = () => run(() => call("POST", `/journal/${t.id}/review`, {}), L("تمت المراجعة", "Reviewed")).then((x) => x && onDone());
  const link = { type: "trade" as const, id: t.id, label: t.symbol };
  if (!r)
    return (
      <Card>
        <Empty
          icon="spark"
          title={L("لم تُراجع هذه الصفقة بعد", "Not reviewed yet")}
          text={L(
            "المراجعة تنظر إلى القرار: الوقف والسبب والمخاطرة والالتزام بقواعدك، قبل أن تنظر إلى الربح.",
            "The review looks at the decision (stop, reason, risk, your own rules) before the profit.",
          )}
          action={
            <button className="btn" disabled={busy} onClick={() => void make()}>
              {L("راجع الصفقة", "Review the trade")}
            </button>
          }
        />
      </Card>
    );
  const v = r.data;
  return (
    <Card
      title={`${t.symbol} · v${r.version}`}
      icon="spark"
      actions={
        <button className="btn-ghost" disabled={busy} onClick={() => void make()}>
          <Icon name="refresh" size={14} />
          {L("إعادة المراجعة", "Review again")}
        </button>
      }
    >
      <div className="flex flex-wrap items-center gap-5">
        <Ring value={v.process} size={104} label={L("جودة القرار", "Decision quality")} />
        <div className="min-w-0 flex-1">
          <p className="text-sm text-ink-2">{L("جودة القرار (بلا اعتبار للربح)", "Decision quality (profit ignored)")}</p>
          <p className="mt-1 text-sm">
            {L("النتيجة منفصلة", "The result, kept apart")}:{" "}
            <Badge tone={v.result === "win" ? "up" : v.result === "loss" ? "down" : undefined}>{L(...RESULT[v.result])}</Badge>{" "}
            <span className={`num ${signClass(t.rMultiple)}`}>{t.rMultiple !== undefined ? `${fmt(t.rMultiple)}R` : ""}</span>
          </p>
          <p className="mt-2 text-sm leading-7">{v.summary}</p>
        </div>
      </div>
      <ul className="mt-4 space-y-1.5 border-t border-hair pt-3">
        {v.checks.map((c) => (
          <li key={c.key} className="flex items-start gap-2 text-sm">
            <Icon
              name={c.state === "ok" ? "check" : c.state === "bad" ? "close" : "info"}
              size={16}
              className={`mt-0.5 flex-none ${c.state === "ok" ? "text-up-ink" : c.state === "bad" ? "text-down-ink" : "text-ink-3"}`}
            />
            {c.text}
          </li>
        ))}
      </ul>
      {v.limits.length > 0 && (
        <Note className="mt-3" tone="warn">
          <p className="font-semibold">{L("ما لم أستطع الحكم عليه", "What could not be judged")}</p>
          <ul className="list-disc ps-4">
            {v.limits.map((x, i) => (
              <li key={i}>{x}</li>
            ))}
          </ul>
        </Note>
      )}
      {v.step && (
        <div className="matte mt-3 p-3">
          <p className="text-xs text-accent-ink">{L("خطوة واحدة للمرة القادمة", "One step for next time")}</p>
          <p className="mt-1 text-sm font-semibold">{v.step}</p>
          <button
            className="btn-line mt-2"
            disabled={busy || lessons.items.some((l) => l.data.links.some((k) => k.id === t.id))}
            onClick={() =>
              void run(
                () =>
                  lessons.save({
                    title: v.step.slice(0, 190),
                    mistake: v.errors.join("\n").slice(0, 1000),
                    rule: "",
                    why: "",
                    next: v.step,
                    exercise: "",
                    status: "practice",
                    approved: false,
                    tags: [],
                    links: [link],
                  }),
                L("أُضيف إلى دروسك بانتظار اعتمادك", "Added to your lessons, awaiting your approval"),
              )
            }
          >
            {lessons.items.some((l) => l.data.links.some((k) => k.id === t.id))
              ? L("أُضيف إلى الدروس", "In your lessons")
              : L("حوّلها إلى درس", "Turn into a lesson")}
          </button>
        </div>
      )}
    </Card>
  );
}
function Inner() {
  const { L } = useL();
  const d = useDates();
  const token = useApp((s) => s.token);
  const q = useApi<{ trades: Trade[] }>(token ? "/journal?mode=all" : null);
  const reviews = useRecords("review");
  const [trade, setTrade] = useParam("trade");
  const [byReview] = useParam("id");
  const [only, setOnly] = useState(false);
  const closed = (q.data?.trades ?? []).filter((t) => t.status === "closed").sort((a, b) => (b.closedAt ?? 0) - (a.closedAt ?? 0));
  const of = (id: string) => reviews.items.find((r) => r.data.tradeId === id);
  const target = trade ?? reviews.items.find((r) => r.id === byReview)?.data.tradeId ?? closed[0]?.id;
  const cur = closed.find((t) => t.id === target);
  if (q.loading && !q.data) return <Loading />;
  return (
    <>
      <PageHead
        icon="spark"
        title={L("مراجعة AI", "AI trade review")}
        sub={L(
          "تقييم الالتزام وجودة القرار بعيدًا عن الربح وحده. صفقة خاسرة ملتزمة أفضل من رابحة عشوائية.",
          "Judges discipline and the quality of the decision, not just profit. A losing trade that kept the rules beats a lucky one.",
        )}
      />
      {!closed.length ? (
        <Card>
          <Empty
            icon="spark"
            title={L("لا صفقات مغلقة لمراجعتها", "No closed trades to review")}
            action={
              <Link className="btn" href="/journal">
                {L("افتح السجل", "Open the journal")}
              </Link>
            }
          />
        </Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[340px_1fr]">
          <Card
            title={L("الصفقات المغلقة", "Closed trades")}
            icon="journal"
            pad={false}
            actions={
              <button className={`btn-ghost ${only ? "sel" : ""}`} aria-pressed={only} onClick={() => setOnly(!only)}>
                {L("غير المراجعة", "Not reviewed")}
              </button>
            }
          >
            <ul className="max-h-[70vh] divide-y divide-hair overflow-y-auto">
              {closed
                .filter((t) => !only || !of(t.id))
                .map((t) => (
                  <li key={t.id}>
                    <button
                      className={`flex w-full items-center gap-2.5 px-3 py-2.5 text-start ${t.id === target ? "sel" : "hover:bg-hover"}`}
                      onClick={() => setTrade(t.id)}
                    >
                      <AssetIcon symbol={t.symbol} size={26} />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1.5 text-sm font-semibold">
                          {t.symbol} <SideBadge side={t.direction} />
                        </span>
                        <span className="text-xs text-ink-3">
                          {d.date((t.closedAt ?? t.openedAt) * 1000)} · {L(...MODE[t.mode]).split(" ")[0]}
                        </span>
                      </span>
                      {of(t.id) ? (
                        <span className="num text-sm font-semibold text-accent-ink">{of(t.id)!.data.process ?? "—"}</span>
                      ) : (
                        <Badge>{L("جديدة", "New")}</Badge>
                      )}
                    </button>
                  </li>
                ))}
            </ul>
          </Card>
          <div>{cur && <Panel key={cur.id} t={cur} r={of(cur.id)} onDone={() => void reviews.reload()} />}</div>
        </div>
      )}
    </>
  );
}
export const ReviewView = () => (
  <Private>
    <Inner />
  </Private>
);
