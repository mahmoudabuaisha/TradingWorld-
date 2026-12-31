"use client";
import { can } from "@tradingworld/shared";
import { call } from "@/lib/client";
import { useApi } from "@/hooks/useApi";
import { useApp } from "@/store/useApp";
import { Icon } from "../Icon";
import { Badge, Card, confirm, Failed, Loading, Note, PageHead, useAction, useDates, useL } from "../ui/kit";
import { Facts } from "../work/parts";
import { StaffOnly } from "./AdminView";

/** What each engine reads and returns, in Arabic (the API gives the English). */
const IO_AR: Record<string, [string, string]> = {
  structure: ["الشموع", "أحداث كسر الهيكل وتغيّره، والانحياز"],
  liquidity: ["الشموع والقمم والقيعان", "مناطق السيولة وسحبها"],
  zones: ["الشموع والفريمات الأعلى", "مناطق بأدلتها وشرط إلغائها"],
  confluence: ["الشموع ومجموعة الشروط", "متحقق، ناقص، متعارض، أو بلا بيانات لكل شرط"],
  scanner: ["الأدوات ومجموعة الشروط", "المطابقات مع سبب كل منها"],
  backtest: ["الشموع والشروط والتكاليف", "الصفقات وإحصاءاتها"],
  assistant: ["نتيجة التحليل", "الشرح وخطوات الرسم"],
};
const RESULT_AR: Record<string, string> = {
  events: "حدث",
  pools: "منطقة سيولة",
  sweeps: "سحب",
  zones: "منطقة",
  trades: "صفقة",
  characters: "حرف",
  "of 2 met": "من 2 متحقق",
};
const resultAr = (s = "") => s.replace(/, /g, "، ").replace(/of 2 met|[a-z]+/g, (w) => RESULT_AR[w] ?? w);

interface Run {
  at: number;
  ok: boolean;
  output?: string;
  error?: string;
  ms: number;
  version: string;
}
interface Engines {
  version: string;
  scoring: string;
  engines: { id: string; ar: string; en: string; input: string; output: string; enabled: boolean; lastRun?: Run }[];
  errors: (Run & { engine: string })[];
}
function Inner() {
  const { L, ar } = useL();
  const d = useDates();
  const role = useApp((s) => s.user?.role);
  const q = useApi<Engines>("/admin/engines");
  const { busy, run } = useAction();
  if (q.error) return <Failed error={q.error} />;
  if (!q.data) return <Loading />;
  const toggle = async (id: string, enabled: boolean) => {
    const reason = await confirm({
      title: enabled ? L("تشغيل المحرك", "Start the engine") : L("إيقاف المحرك", "Stop the engine"),
      text: enabled
        ? undefined
        : L(
            "الأقسام التي تعتمد عليه تعرض رسالة واضحة، وباقي المنصة يعمل.",
            "Sections that depend on it show a clear message; the rest keeps working.",
          ),
      reason: L("السبب", "Reason"),
      danger: !enabled,
      yes: L("تنفيذ", "Apply"),
    });
    if (reason !== false) await run(() => call("POST", `/admin/engines/${id}/enabled`, { enabled, reason })).then(() => q.reload());
  };
  return (
    <>
      <PageHead
        icon="layers"
        title={L("الخوارزميات والمحركات", "Engines")}
        sub={L(
          "كل محرك مستقل بعقده وإصداره واختباره. لا تظهر هنا أكواد ولا أوزان.",
          "Each engine stands alone with its contract, version and test. No code or weights appear here.",
        )}
        actions={
          <button
            className="btn"
            disabled={busy}
            onClick={() =>
              void run(
                async () => {
                  for (const e of q.data!.engines) await call("POST", `/admin/engines/${e.id}/test`);
                  return true;
                },
                L("انتهى اختبار كل المحركات", "All engines tested"),
              ).then(() => q.reload())
            }
          >
            <Icon name="play" size={15} />
            {L("اختبار الكل", "Test all")}
          </button>
        }
      />
      <p className="mb-4 text-sm text-ink-2">
        {L("إصدار المحرك", "Engine version")} <b className="num">{q.data.version}</b> · {L("إصدار التقييم", "Scoring version")}{" "}
        <b className="num">{q.data.scoring}</b>
      </p>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {q.data.engines.map((e) => (
          <Card
            key={e.id}
            title={ar ? e.ar : e.en}
            icon="layers"
            actions={<Badge tone={e.enabled ? "up" : "down"}>{e.enabled ? L("يعمل", "Running") : L("متوقف", "Stopped")}</Badge>}
          >
            <Facts
              rows={[
                [
                  L("المدخلات", "Input"),
                  <span key="i" dir="auto">
                    {L(IO_AR[e.id]?.[0] ?? e.input, e.input)}
                  </span>,
                ],
                [
                  L("المخرجات", "Output"),
                  <span key="o" dir="auto">
                    {L(IO_AR[e.id]?.[1] ?? e.output, e.output)}
                  </span>,
                ],
                [
                  L("آخر اختبار", "Last test"),
                  e.lastRun ? (
                    <span key="t" className={e.lastRun.ok ? "text-up-ink" : "text-down-ink"}>
                      {e.lastRun.ok ? <bdi>{L(resultAr(e.lastRun.output), e.lastRun.output ?? "")}</bdi> : e.lastRun.error} ·{" "}
                      <span className="num">{e.lastRun.ms} ms</span>
                    </span>
                  ) : (
                    L("لم يُختبر", "Not tested")
                  ),
                ],
                [L("وقته", "When"), e.lastRun && d.full(e.lastRun.at)],
              ]}
            />
            <div className="mt-3 flex gap-2">
              <button
                className="btn-line flex-1"
                disabled={busy}
                onClick={() => void run(() => call("POST", `/admin/engines/${e.id}/test`)).then(() => q.reload())}
              >
                {L("اختبار", "Test")}
              </button>
              {can(role, "engines.manage") && (
                <button className={e.enabled ? "btn-danger" : "btn"} disabled={busy} onClick={() => void toggle(e.id, !e.enabled)}>
                  {e.enabled ? L("إيقاف", "Stop") : L("تشغيل", "Start")}
                </button>
              )}
            </div>
          </Card>
        ))}
      </div>
      <Note className="mt-4">
        {L(
          "الاختبار يعمل على بيانات اصطناعية ثابتة: تغيّر الناتج يعني أن المحرك تغيّر. الرجوع لإصدار سابق يتم بإعادة نشر نسخته من المستودع.",
          "The test runs on fixed synthetic data: a different output means the engine changed. An older version is restored by redeploying it from the repository.",
        )}
      </Note>
      {q.data.errors.length > 0 && (
        <Card title={L("سجل الأخطاء", "Error log")} icon="warning" className="mt-4">
          <ul className="space-y-1.5 text-sm">
            {q.data.errors.map((e, i) => (
              <li key={i} className="flex justify-between gap-3">
                <span className="text-down-ink">
                  {e.engine}: {e.error}
                </span>
                <span className="text-xs text-ink-3">{d.full(e.at)}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}
export const EnginesView = () => (
  <StaffOnly need="engines.read">
    <Inner />
  </StaffOnly>
);
