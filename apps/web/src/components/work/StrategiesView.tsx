"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import type { StrategyRules, Timeframe } from "@tradingworld/shared";
import { call } from "@/lib/client";
import { useApp } from "@/store/useApp";
import { useParam } from "@/hooks/useParam";
import { useRecords, type Rec } from "@/hooks/useRecords";
import { useApi } from "@/hooks/useApi";
import { Icon } from "../Icon";
import { Badge, Card, Empty, Loading, PageHead, Private, Tabs, useAction, useDates, useL } from "../ui/kit";
import { RecordDialog, SymbolSelect, TimeframeSelect, type FieldDef } from "../ui/form";
import { Actions, Facts, IconBtn, RecordList, useRemove, Versions } from "./parts";
import { CheckRows, DEFAULT_RULES, RuleBuilder, type CheckSheet } from "./RuleBuilder";

const FIELDS: FieldDef[] = [
  { name: "name", label: ["اسم الاستراتيجية", "Strategy name"], type: "text" },
  { name: "school", label: ["المدرسة", "School"], type: "text", half: true, hint: ["مثل SMC أو كلاسيكي", "Such as SMC or classic"] },
  {
    name: "level",
    label: ["المستوى", "Level"],
    type: "select",
    half: true,
    options: [
      ["beginner", "مبتدئ", "Beginner"],
      ["intermediate", "متوسط", "Intermediate"],
      ["advanced", "متقدم", "Advanced"],
    ],
  },
  { name: "markets", label: ["الأسواق", "Markets"], type: "symbols" },
  { name: "timeframes", label: ["الفريمات", "Timeframes"], type: "timeframes" },
  { name: "idea", label: ["الفكرة", "Idea"], type: "area" },
  { name: "h1", label: ["الشروط المكتوبة", "Written conditions"], type: "heading" },
  { name: "context", label: ["شروط السياق", "Context"], type: "list" },
  { name: "poi", label: ["منطقة الاهتمام", "Area of interest"], type: "text" },
  { name: "entry", label: ["شروط الدخول", "Entry"], type: "list" },
  { name: "confirm", label: ["التأكيد", "Confirmation"], type: "list" },
  { name: "cancel", label: ["ما يلغي الفكرة", "What cancels it"], type: "list" },
  { name: "avoid", label: ["متى لا تُستخدم", "When not to use it"], type: "list" },
  { name: "h2", label: ["إدارة الصفقة", "Managing the trade"], type: "heading" },
  { name: "stop", label: ["وقف الخسارة", "Stop"], type: "text", half: true },
  { name: "targets", label: ["الأهداف", "Targets"], type: "text", half: true },
  { name: "minRR", label: ["أقل عائد مقابل المخاطرة", "Lowest reward to risk"], type: "number", half: true, min: 0, max: 50, step: 0.1 },
  { name: "management", label: ["إدارة المركز", "Position management"], type: "area" },
  { name: "goodExample", label: ["مثال صحيح", "A correct example"], type: "area", half: true },
  { name: "badExample", label: ["مثال خاطئ", "A wrong example"], type: "area", half: true },
  { name: "h3", label: ["القواعد القابلة للقياس", "Measurable rules"], type: "heading" },
  {
    name: "rules",
    label: ["يفهمها الفاحص والمختبر وورقة التوافق", "Used by the scanner, the lab and the confluence sheet"],
    type: "custom",
    render: (v, set) => <RulesField value={v as StrategyRules | undefined} set={set} />,
  },
];
function RulesField({ value, set }: { value?: StrategyRules; set: (v: unknown) => void }) {
  const { L } = useL();
  return value ? (
    <div>
      <RuleBuilder value={value} onChange={set} />
      <button type="button" className="btn-ghost mt-3" onClick={() => set(undefined)}>
        {L("إزالة القواعد القابلة للقياس", "Remove the measurable rules")}
      </button>
    </div>
  ) : (
    <button type="button" className="btn-line" onClick={() => set(DEFAULT_RULES)}>
      <Icon name="plus" size={15} />
      {L("أضف قواعد يفحصها النظام", "Add rules the platform can check")}
    </button>
  );
}
interface ConfluenceReply {
  time?: number;
  price?: number;
  feed: { provider: string; state: string };
  results: (CheckSheet & { conflicts: number; unknown: number })[];
}
/** The strategy's conditions against the market now: what holds, what is missing, what contradicts. */
export function LiveChecks({ rules, symbol, timeframe }: { rules: StrategyRules; symbol: string; timeframe: Timeframe }) {
  const { L } = useL();
  const d = useDates();
  const { run, busy } = useAction();
  const [r, setR] = useState<ConfluenceReply>();
  const key = JSON.stringify([rules, symbol, timeframe]);
  useEffect(() => {
    setR(undefined);
    void run(() => call<ConfluenceReply>("POST", "/confluence", { symbol, timeframe, rules })).then(setR);
    // the key holds every input
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  if (!r) return busy ? <Loading rows={2} /> : null;
  return (
    <div className="space-y-4">
      <p className="text-xs text-ink-3">
        {L("على آخر شمعة مغلقة", "On the last closed candle")} {r.time ? d.full(r.time * 1000) : "—"} ·{" "}
        <span className="num">{r.price}</span> · {L("المصدر", "Source")}: {r.feed.provider} ({r.feed.state})
      </p>
      <div className="grid gap-4 lg:grid-cols-2">
        {r.results.map((x) => (
          <div key={x.dir} className="matte p-3">
            <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold">{x.dir === 1 ? L("سيناريو الشراء", "Long case") : L("سيناريو البيع", "Short case")}</span>
              <Badge tone={x.pass ? "up" : undefined}>
                <span className="num">
                  {x.met}/{x.total}
                </span>
                {x.pass ? L("كل الشروط متحققة", "All conditions hold") : L("غير مكتمل", "Incomplete")}
              </Badge>
            </div>
            <CheckRows r={x} />
            {(x.conflicts > 0 || x.unknown > 0) && (
              <p className="mt-2 text-xs text-ink-2">
                {x.conflicts > 0 && `${L("تعارضات", "Conflicts")}: ${x.conflicts}. `}
                {x.unknown > 0 && `${L("شروط بلا بيانات كافية", "Conditions without enough data")}: ${x.unknown}.`}
              </p>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
function Detail({ r, q, back }: { r: Rec<"strategy">; q: ReturnType<typeof useRecords<"strategy">>; back: () => void }) {
  const { L } = useL();
  const app = useApp();
  const [edit, setEdit] = useState(false);
  const [hist, setHist] = useState(false);
  const [tab, setTab] = useState<"sheet" | "check" | "trades">("sheet");
  const [symbol, setSymbol] = useState(r.data.markets[0] ?? app.symbol);
  const [tf, setTf] = useState<Timeframe>(r.data.timeframes[0] ?? app.timeframe);
  const trades = useApi<{
    trades: {
      id: string;
      symbol: string;
      direction: string;
      rMultiple?: number;
      mode: string;
      openedAt: number;
      meta: { strategyVersion?: number };
    }[];
  }>(tab === "trades" ? `/journal/links/strategy/${r.id}` : null);
  const remove = useRemove("strategy", q);
  const { run } = useAction();
  const d = useDates();
  const x = r.data;
  return (
    <>
      <PageHead
        icon="layers"
        title={x.name}
        sub={[x.school, `${L("الإصدار", "Version")} ${r.version}`, d.date(r.updatedAt)].filter(Boolean).join(" · ")}
        actions={
          <>
            <button className="btn-ghost" onClick={back}>
              <Icon name="chevron" size={15} className="rotate-180" />
              {L("كل الاستراتيجيات", "All strategies")}
            </button>
            <button className="btn-ghost" onClick={() => setHist(true)}>
              <Icon name="history" size={15} />
              {L("الإصدارات", "Versions")}
            </button>
            <button
              className="btn-ghost"
              onClick={() =>
                void run(
                  () => q.save({ ...x, name: `${x.name} (${L("نسخة", "copy")})`, basedOn: { id: r.id, version: r.version } }),
                  L("أُنشئت نسخة مستقلة", "A separate copy was made"),
                )
              }
            >
              <Icon name="copy" size={15} />
              {L("نسخ", "Copy")}
            </button>
            <button className="btn-ghost" onClick={() => void remove(r).then((ok) => ok && back())}>
              <Icon name="trash" size={15} />
              {L("حذف", "Delete")}
            </button>
            <button className="btn" onClick={() => setEdit(true)}>
              <Icon name="edit" size={15} />
              {L("تعديل", "Edit")}
            </button>
          </>
        }
      />
      <Tabs
        value={tab}
        onChange={setTab}
        items={[
          { id: "sheet", label: L("بطاقة الاستراتيجية", "Strategy sheet"), icon: "sheet" },
          { id: "check", label: L("الشروط الآن", "Conditions now"), icon: "check" },
          { id: "trades", label: L("الصفقات المرتبطة", "Linked trades"), icon: "journal" },
        ]}
      />
      {tab === "sheet" && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card title={L("الفكرة والشروط", "Idea and conditions")} icon="sheet">
            <Facts
              rows={[
                [L("الفكرة", "Idea"), x.idea],
                [L("الأسواق والفريمات", "Markets and timeframes"), [...x.markets, ...x.timeframes].join(" · ")],
                [L("السياق", "Context"), x.context],
                [L("منطقة الاهتمام", "Area of interest"), x.poi],
                [L("الدخول", "Entry"), x.entry],
                [L("التأكيد", "Confirmation"), x.confirm],
                [L("ما يلغي الفكرة", "What cancels it"), x.cancel],
                [L("متى لا تُستخدم", "When not to use it"), x.avoid],
              ]}
            />
          </Card>
          <Card title={L("الإدارة والأمثلة", "Management and examples")} icon="scale">
            <Facts
              rows={[
                [L("وقف الخسارة", "Stop"), x.stop],
                [L("الأهداف", "Targets"), x.targets],
                [L("أقل عائد مقابل المخاطرة", "Lowest reward to risk"), x.minRR ? `${x.minRR}R` : undefined],
                [L("إدارة المركز", "Position management"), x.management],
                [L("مثال صحيح", "A correct example"), x.goodExample],
                [L("مثال خاطئ", "A wrong example"), x.badExample],
              ]}
            />
            <div className="mt-4 flex flex-wrap gap-2">
              <Link className="btn-line" href={`/lab/strategy?strategy=${r.id}`}>
                <Icon name="lab" size={15} />
                {L("اختبرها في المختبر", "Test it in the lab")}
              </Link>
              <Link className="btn-line" href={`/scanner?strategy=${r.id}`}>
                <Icon name="filter" size={15} />
                {L("ابحث عنها في الأسواق", "Scan the markets for it")}
              </Link>
            </div>
          </Card>
        </div>
      )}
      {tab === "check" && (
        <Card
          title={L("قائمة الشروط: المتحقق والناقص", "Checklist: met and missing")}
          icon="check"
          actions={
            <>
              <div className="w-44">
                <SymbolSelect value={symbol} onChange={setSymbol} label={L("الأصل", "Instrument")} />
              </div>
              <div className="w-24">
                <TimeframeSelect value={tf} onChange={setTf} label={L("الفريم", "Timeframe")} />
              </div>
            </>
          }
        >
          {x.rules ? (
            <LiveChecks rules={x.rules} symbol={symbol} timeframe={tf} />
          ) : (
            <Empty
              icon="check"
              title={L("لا قواعد قابلة للقياس", "No measurable rules")}
              text={L(
                "أضف قواعد من زر التعديل ليفحصها النظام على السوق.",
                "Add rules from Edit so the platform can check them on the market.",
              )}
              action={
                <button className="btn" onClick={() => setEdit(true)}>
                  {L("أضف القواعد", "Add rules")}
                </button>
              }
            />
          )}
        </Card>
      )}
      {tab === "trades" && (
        <Card title={L("صفقات نُفذت بهذه الاستراتيجية", "Trades made with this strategy")} icon="journal" pad={false}>
          {trades.data?.trades.length ? (
            <div className="overflow-x-auto">
              <table className="table">
                <thead>
                  <tr>
                    <th>{L("التاريخ", "Date")}</th>
                    <th>{L("الأصل", "Instrument")}</th>
                    <th>{L("النوع", "Kind")}</th>
                    <th>{L("إصدار الاستراتيجية", "Strategy version")}</th>
                    <th>R</th>
                  </tr>
                </thead>
                <tbody>
                  {trades.data.trades.map((t) => (
                    <tr key={t.id}>
                      <td>{d.date(t.openedAt * 1000)}</td>
                      <td>
                        <Link className="text-accent-ink" href={`/journal?id=${t.id}`}>
                          {t.symbol}
                        </Link>
                      </td>
                      <td>{t.mode === "demo" ? L("تجريبية", "Demo") : L("مسجلة", "Recorded")}</td>
                      <td className="num">{t.meta.strategyVersion ?? "—"}</td>
                      <td className="num">{t.rMultiple ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : trades.loading ? (
            <div className="p-4">
              <Loading rows={2} />
            </div>
          ) : (
            <Empty icon="journal" title={L("لا صفقات مرتبطة بعد", "No linked trades yet")} />
          )}
        </Card>
      )}
      {edit && (
        <RecordDialog
          kind="strategy"
          title={L("تعديل الاستراتيجية", "Edit strategy")}
          defs={FIELDS}
          initial={{}}
          record={r}
          save={q.save}
          onClose={() => setEdit(false)}
        />
      )}
      {hist && <Versions kind="strategy" record={r} save={q.save} onClose={() => setHist(false)} />}
    </>
  );
}
function Inner() {
  const { L } = useL();
  const q = useRecords("strategy");
  const [id, setId] = useParam("id");
  const [create, setCreate] = useState(false);
  const { run } = useAction();
  const cur = q.items.find((x) => x.id === id);
  if (id && cur) return <Detail r={cur} q={q} back={() => setId(undefined)} />;
  const make = (
    <button className="btn" onClick={() => setCreate(true)}>
      <Icon name="plus" size={16} />
      {L("استراتيجية جديدة", "New strategy")}
    </button>
  );
  return (
    <>
      <PageHead
        icon="layers"
        title={L("الاستراتيجيات", "Strategies")}
        sub={L(
          "اكتب طريقتك بشروط واضحة. كل تعديل إصدار محفوظ، وكل صفقة تبقى مرتبطة بالإصدار الذي نُفذت به.",
          "Write your method as clear conditions. Every edit is a saved version, and a trade stays tied to the version it was made under.",
        )}
        actions={make}
      />
      <RecordList
        q={q}
        find={(d) => `${d.name} ${d.school} ${d.markets.join(" ")}`}
        empty={
          <Empty
            icon="layers"
            title={L("لا استراتيجيات بعد", "No strategies yet")}
            text={L("ابدأ باستراتيجية واحدة واكتب متى تدخل ومتى لا تدخل.", "Start with one and write when you enter and when you don't.")}
            action={make}
          />
        }
        render={(r) => (
          <article className="card flex h-full flex-col p-4">
            <div className="flex items-start justify-between gap-2">
              <button className="min-w-0 text-start font-semibold hover:text-accent-ink" onClick={() => setId(r.id)}>
                {r.data.name}
              </button>
              <IconBtn
                icon="star"
                label={L("مفضلة", "Favourite")}
                on={r.data.favorite}
                onClick={() => void run(() => q.save({ ...r.data, favorite: !r.data.favorite }, r))}
              />
            </div>
            <p className="mt-1 line-clamp-3 flex-1 text-sm text-ink-2">{r.data.idea || L("بلا وصف", "No description")}</p>
            <div className="mt-3 flex flex-wrap gap-1.5">
              <span className="chip">v{r.version}</span>
              {r.data.school && <span className="chip">{r.data.school}</span>}
              {r.data.markets.slice(0, 3).map((m) => (
                <span key={m} className="chip">
                  {m}
                </span>
              ))}
              {r.data.rules ? <Badge tone="gold">{L("قابلة للاختبار", "Testable")}</Badge> : <Badge>{L("نص فقط", "Text only")}</Badge>}
            </div>
            <div className="mt-3">
              <Actions>
                <button className="btn-line w-full" onClick={() => setId(r.id)}>
                  {L("فتح", "Open")}
                </button>
              </Actions>
            </div>
          </article>
        )}
      />
      {create && (
        <RecordDialog
          kind="strategy"
          title={L("استراتيجية جديدة", "New strategy")}
          defs={FIELDS}
          initial={{ level: "intermediate", rules: DEFAULT_RULES }}
          save={q.save}
          onClose={() => setCreate(false)}
          onSaved={(r) => setId(r.id)}
        />
      )}
    </>
  );
}
export const StrategiesView = () => (
  <Private>
    <Inner />
  </Private>
);
