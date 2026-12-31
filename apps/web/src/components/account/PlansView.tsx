"use client";
import Link from "next/link";
import type { Plan, PlanLimits } from "@tradingworld/shared";
import { useApi } from "@/hooks/useApi";
import { useApp } from "@/store/useApp";
import { Badge, Bar, Card, Empty, Failed, Loading, Note, PageHead, useDates, useL } from "../ui/kit";
import type { Words } from "../ui/form";

const ROWS: [keyof PlanLimits, Words][] = [
  ["records", ["عناصر محفوظة من كل نوع", "Saved items of each kind"]],
  ["demoAccounts", ["حسابات ديمو", "Demo accounts"]],
  ["alerts", ["تنبيهات", "Alerts"]],
  ["charts", ["شارتات في الشاشة", "Charts on screen"]],
  ["aiDaily", ["أسئلة للمساعد يوميًا", "Assistant questions a day"]],
  ["backtestBars", ["شموع في الاختبار التاريخي", "Bars in a backtest"]],
  ["filesMb", ["تخزين الملفات (م.ب)", "File storage (MB)"]],
  ["rooms", ["غرف", "Rooms"]],
  ["teams", ["فرق", "Teams"]],
];
interface Plans {
  plans: Plan[];
  current: string | null;
  payments: boolean;
}
export function PlanPanel() {
  const { L, T } = useL();
  const d = useDates();
  const token = useApp((s) => s.token);
  const q = useApi<Plans>("/plans");
  const files = useApi<{ used: number; limit: number }>(token ? "/files" : null);
  const h = useApi<{ events: { at: number; from?: string; to?: string; note?: string; plan?: string }[]; invoices: unknown[] }>(
    token ? "/account/plan-history" : null,
  );
  const cur = q.data?.plans.find((p) => p.id === q.data!.current);
  if (!q.data) return <Loading rows={2} />;
  if (!cur)
    return (
      <Note>
        <Link className="underline" href="/login">
          {L("سجّل الدخول", "Sign in")}
        </Link>{" "}
        {L("لترى باقتك.", "to see your plan.")}
      </Note>
    );
  const mb = (files.data?.used ?? 0) / 1048576;
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card title={L("باقتك", "Your plan")} icon="card" actions={<Badge tone="up">{L("فعّالة", "Active")}</Badge>}>
        <p className="text-2xl font-semibold text-accent-ink">{T(cur.name)}</p>
        <p className="text-sm text-ink-2">{T(cur.audience)}</p>
        <dl className="mt-3 space-y-1.5 text-sm">
          {ROWS.map(([k, w]) => (
            <div key={k} className="flex justify-between border-b border-hair pb-1.5">
              <dt className="text-ink-2">{L(...w)}</dt>
              <dd className="num">{cur.limits[k].toLocaleString("en-US")}</dd>
            </div>
          ))}
        </dl>
        <div className="mt-4">
          <p className="mb-1 flex justify-between text-xs text-ink-2">
            {L("التخزين المستعمل", "Storage used")}
            <span className="num">
              {mb.toFixed(1)} / {cur.limits.filesMb} MB
            </span>
          </p>
          <Bar value={(mb / cur.limits.filesMb) * 100} />
        </div>
      </Card>
      <Card title={L("التجديد والفواتير", "Renewal and invoices")} icon="file">
        <Empty
          icon="file"
          title={L("لا فواتير", "No invoices")}
          text={L(
            "لا دفع في المنصة حاليًا، فلا تجديد ولا رسوم على حسابك.",
            "There is no payment on the platform now, so nothing renews and nothing is charged.",
          )}
        />
        {!!h.data?.events.length && (
          <ul className="mt-3 space-y-1.5 border-t border-hair pt-3 text-sm">
            {h.data.events.map((e, i) => (
              <li key={i} className="flex justify-between gap-2">
                <span>{[e.from, e.to ?? e.plan].filter(Boolean).join(" → ")}</span>
                <span className="text-xs text-ink-3">{d.date(e.at)}</span>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-xs leading-6 text-ink-3">
          {L(
            "خفض الباقة أو إلغاؤها لا يحذف شيئًا مما حفظته: يبقى للقراءة والتصدير، ويتوقف فقط ما فوق الحد الجديد.",
            "Lowering or cancelling a plan deletes nothing you saved: it stays readable and exportable; only new items above the limit stop.",
          )}
        </p>
      </Card>
    </div>
  );
}
export function PlansView() {
  const { L, T } = useL();
  const q = useApi<Plans>("/plans");
  return (
    <>
      <PageHead
        icon="card"
        title={L("الباقات", "Plans")}
        sub={L(
          "حقوق وصول واضحة للأدوات والمحتوى. لا باقة تعد بأرباح أو نتائج.",
          "Clear access to tools and content. No plan promises profits or results.",
        )}
      />
      {q.error ? (
        <Failed error={q.error} retry={() => void q.reload()} />
      ) : !q.data ? (
        <Loading />
      ) : (
        <>
          <Note className="mb-4" tone="gold">
            {L(
              "الدفع غير متاح بعد: لم يُعتمد مزود دفع ولا أسعار. الإدارة تفعّل الباقات يدويًا حتى ذلك الحين.",
              "Payment isn't available yet: no provider or prices have been approved. Until then the administration sets plans by hand.",
            )}
          </Note>
          <div className="grid gap-4 md:grid-cols-3">
            {q.data.plans.map((p) => {
              const on = p.id === q.data!.current;
              return (
                <section key={p.id} className={`card p-5 ${on ? "border-accent" : ""}`}>
                  <div className="flex items-center justify-between">
                    <h2 className="text-xl font-semibold">{T(p.name)}</h2>
                    {on && <Badge tone="gold">{L("باقتك", "Yours")}</Badge>}
                  </div>
                  <p className="mt-1 text-sm text-ink-2">{T(p.audience)}</p>
                  <dl className="mt-4 space-y-2 text-sm">
                    {ROWS.map(([k, w]) => (
                      <div key={k} className="flex justify-between gap-2 border-b border-hair pb-2">
                        <dt className="text-ink-2">{L(...w)}</dt>
                        <dd className="num font-semibold">{p.limits[k].toLocaleString("en-US")}</dd>
                      </div>
                    ))}
                  </dl>
                </section>
              );
            })}
          </div>
          <div className="mt-6">
            <PlanPanel />
          </div>
        </>
      )}
    </>
  );
}
