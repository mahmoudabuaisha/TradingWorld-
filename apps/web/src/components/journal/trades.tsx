"use client";
import { useState } from "react";
import {
  journalTradeSchema,
  type DemoEvent,
  type DemoExit,
  type DemoStatus,
  type DemoSummary,
  type DemoTarget,
} from "@tradingworld/shared";
import { call } from "@/lib/client";
import { useApp } from "@/store/useApp";
import { useRecords } from "@/hooks/useRecords";
import { Dialog, Badge, useAction, useL, type Tone } from "../ui/kit";
import { Fields, type FieldDef, type Words } from "../ui/form";
import { RecordSelect } from "../work/parts";
import { CURRENCIES } from "../tools/RiskCalculator";

/** A trade as the server sends it. */
export interface Trade {
  id: string;
  symbol: string;
  direction: "long" | "short";
  entry: number;
  stopLoss: number;
  takeProfit?: number;
  size: number;
  riskAmount?: number;
  openedAt: number;
  closedAt?: number;
  exitPrice?: number;
  rMultiple?: number;
  setup?: string;
  strategy?: string;
  reason?: string;
  emotion?: string;
  notes?: string;
  mode: "real" | "demo" | "imported";
  status: "planned" | "open" | "closed" | "cancelled";
  accountId?: string;
  timeframe?: string;
  currency?: string;
  gross?: number;
  fees?: number;
  net?: number;
  createdAt: number;
  meta: {
    targets?: { price: number; share: number }[];
    exits?: { at: number; price: number; size: number; reason?: string; net?: number }[];
    exitReason?: string;
    cancelCondition?: string;
    followedPlan?: boolean;
    mistakes?: string[];
    lesson?: string;
    strategyId?: string;
    strategyVersion?: number;
    setupId?: string;
    scenarioId?: string;
    scenarioVersion?: number;
    analysisId?: string;
    analysisVersion?: number;
    playbookId?: string;
    playbookVersion?: number;
    snapshotBefore?: string;
    snapshotAfter?: string;
    checks?: Record<string, boolean>;
    history?: { at: number; change: string; reason?: string }[];
  };
}
export interface DemoAcc {
  id: string;
  name: string;
  currency: string;
  startBalance: number;
  balance: number;
  leverage: number;
  resets: number;
  createdAt: number;
  costs: { spreadPips: number; slippagePips: number; commissionPerLot: number };
  summary: DemoSummary;
}
export interface DemoOrderOut {
  id: string;
  symbol: string;
  timeframe?: string;
  side: "long" | "short";
  type: "market" | "limit" | "stop";
  lots: number;
  remaining: number;
  price?: number;
  stop?: number;
  targets: DemoTarget[];
  status: DemoStatus;
  entry?: number;
  createdAt: number;
  openedAt?: number;
  closedAt?: number;
  exits: DemoExit[];
  events: DemoEvent[];
  note?: string;
  journalId?: string;
  result: { gross: number; fees: number; net: number; r?: number; averageExit?: number };
}
export const MODE: Record<Trade["mode"], Words> = {
  real: ["حقيقي (إدخال يدوي)", "Real (entered by hand)"],
  demo: ["تجريبي", "Demo"],
  imported: ["مستورد", "Imported"],
};
export const STATUS: Record<Trade["status"], [string, string, Tone | undefined]> = {
  planned: ["مخططة", "Planned", "gold"],
  open: ["مفتوحة", "Open", "warn"],
  closed: ["مغلقة", "Closed", undefined],
  cancelled: ["ملغاة", "Cancelled", undefined],
};
export const SESSION_WORDS: Record<string, Words> = {
  sydney: ["سيدني", "Sydney"],
  tokyo: ["طوكيو", "Tokyo"],
  london: ["لندن", "London"],
  newyork: ["نيويورك", "New York"],
  off: ["خارج الجلسات", "Off session"],
};
export function SideBadge({ side }: { side: "long" | "short" }) {
  const { L } = useL();
  return <Badge tone={side === "long" ? "up" : "down"}>{side === "long" ? L("شراء", "Long") : L("بيع", "Short")}</Badge>;
}
export const toLocal = (s?: number) =>
  s ? new Date(s * 1000 - new Date(s * 1000).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : "";
export function WhenInput({ value, set }: { value?: number; set: (v: unknown) => void }) {
  return (
    <input
      className="input"
      type="datetime-local"
      value={toLocal(value)}
      onChange={(e) => set(e.target.value ? Math.floor(new Date(e.target.value).getTime() / 1000) : undefined)}
    />
  );
}
const rec = (kind: Parameters<typeof RecordSelect>[0]["kind"]) => {
  const Select = (v: unknown, set: (x: unknown) => void) => <RecordSelect kind={kind} value={v as string} onChange={set} />;
  return Select;
};
const PLAN: FieldDef[] = [
  { name: "h1", label: ["الصفقة", "The trade"], type: "heading" },
  { name: "symbol", label: ["الأصل", "Instrument"], type: "symbol", half: true },
  {
    name: "direction",
    label: ["الاتجاه", "Direction"],
    type: "select",
    half: true,
    options: [
      ["long", "شراء", "Long"],
      ["short", "بيع", "Short"],
    ],
  },
  {
    name: "status",
    label: ["الحالة", "Status"],
    type: "select",
    half: true,
    options: Object.entries(STATUS).map(([k, w]) => [k, w[0], w[1]]),
  },
  { name: "timeframe", label: ["الفريم", "Timeframe"], type: "timeframe", half: true },
  { name: "entry", label: ["الدخول", "Entry"], type: "number", half: true, min: 0 },
  { name: "stopLoss", label: ["وقف الخسارة", "Stop"], type: "number", half: true, min: 0 },
  { name: "takeProfit", label: ["الهدف", "Target"], type: "number", half: true, min: 0 },
  { name: "size", label: ["الحجم (لوت)", "Size (lots)"], type: "number", half: true, min: 0 },
  {
    name: "currency",
    label: ["عملة الحساب", "Account currency"],
    type: "select",
    half: true,
    optional: true,
    options: CURRENCIES.map((c) => [c, c, c]),
  },
  { name: "riskAmount", label: ["المبلغ المخاطر به", "Amount at risk"], type: "number", half: true, min: 0 },
  {
    name: "openedAt",
    label: ["وقت الدخول", "Opened"],
    type: "custom",
    half: true,
    render: (v, set) => <WhenInput value={v as number} set={set} />,
  },
];
const RESULT: FieldDef[] = [
  { name: "h2", label: ["النتيجة", "The result"], type: "heading", when: (d) => d.status === "closed" },
  { name: "exitPrice", label: ["سعر الخروج", "Exit price"], type: "number", half: true, min: 0, when: (d) => d.status === "closed" },
  {
    name: "closedAt",
    label: ["وقت الخروج", "Closed"],
    type: "custom",
    half: true,
    when: (d) => d.status === "closed",
    render: (v, set) => <WhenInput value={v as number} set={set} />,
  },
  {
    name: "gross",
    label: ["الربح أو الخسارة قبل الرسوم", "Profit or loss before fees"],
    type: "number",
    half: true,
    when: (d) => d.status === "closed",
  },
  { name: "fees", label: ["الرسوم", "Fees"], type: "number", half: true, min: 0 },
];
export const STORY: FieldDef[] = [
  { name: "h3", label: ["لماذا ومتى", "Why and when"], type: "heading" },
  { name: "reason", label: ["سبب الدخول", "Reason for entering"], type: "area" },
  { name: "meta.cancelCondition", label: ["ما كان سيلغي الفكرة", "What would have cancelled it"], type: "area", half: true },
  { name: "meta.exitReason", label: ["سبب الخروج", "Reason for the exit"], type: "area", half: true },
  { name: "meta.strategyId", label: ["الاستراتيجية", "Strategy"], type: "custom", half: true, render: rec("strategy") },
  { name: "meta.setupId", label: ["نموذج الفرصة", "Setup"], type: "custom", half: true, render: rec("setup") },
  { name: "meta.scenarioId", label: ["السيناريو", "Scenario"], type: "custom", half: true, render: rec("scenario") },
  { name: "meta.analysisId", label: ["التحليل", "Analysis"], type: "custom", half: true, render: rec("analysis") },
  { name: "meta.snapshotBefore", label: ["لقطة قبل", "Snapshot before"], type: "custom", half: true, render: rec("snapshot") },
  { name: "meta.snapshotAfter", label: ["لقطة بعد", "Snapshot after"], type: "custom", half: true, render: rec("snapshot") },
  {
    name: "meta.followedPlan",
    label: ["هل التزمت بالخطة؟", "Did you follow the plan?"],
    type: "custom",
    half: true,
    render: (v, set) => <YesNo v={v as boolean | undefined} set={set} />,
  },
  { name: "emotion", label: ["حالتك وقتها", "How you felt"], type: "text", half: true },
  { name: "meta.mistakes", label: ["الأخطاء", "Mistakes"], type: "tags" },
  { name: "meta.lesson", label: ["الدرس", "Lesson"], type: "area", half: true },
  { name: "notes", label: ["ملاحظات", "Notes"], type: "area", half: true },
];
function YesNo({ v, set }: { v?: boolean; set: (x: unknown) => void }) {
  const { L } = useL();
  return (
    <div className="flex gap-1.5">
      {(
        [
          [true, L("نعم", "Yes")],
          [false, L("لا", "No")],
        ] as const
      ).map(([x, t]) => (
        <button
          key={t}
          type="button"
          aria-pressed={v === x}
          className={`btn-ghost flex-1 ${v === x ? "sel" : ""}`}
          onClick={() => set(v === x ? undefined : x)}
        >
          {t}
        </button>
      ))}
    </div>
  );
}
const EDITABLE = [
  "symbol",
  "direction",
  "status",
  "timeframe",
  "entry",
  "stopLoss",
  "takeProfit",
  "size",
  "currency",
  "riskAmount",
  "openedAt",
  "exitPrice",
  "closedAt",
  "gross",
  "fees",
  "reason",
  "emotion",
  "notes",
  "meta",
  "mode",
  "setup",
  "strategy",
] as const;
export function TradeDialog({
  trade,
  initial,
  onClose,
  onSaved,
}: {
  trade?: Trade;
  initial?: Partial<Trade>;
  onClose: () => void;
  onSaved: (t: Trade) => void;
}) {
  const { L } = useL();
  const app = useApp();
  const strategies = useRecords("strategy");
  const books = useRecords("playbook");
  const demo = trade?.mode === "demo";
  const [data, setData] = useState<Record<string, unknown>>(() => {
    const src = (trade ?? {
      symbol: app.symbol,
      direction: "long",
      status: "open",
      mode: "real",
      currency: "USD",
      openedAt: Math.floor(Date.now() / 1000),
      meta: {},
      ...initial,
    }) as Record<string, unknown>;
    return Object.fromEntries(EDITABLE.filter((k) => src[k] !== undefined).map((k) => [k, src[k]]));
  });
  const [why, setWhy] = useState("");
  const [bad, setBad] = useState<Record<string, string>>({});
  const { busy, run } = useAction();
  const book = books.items[0];
  const meta = (data.meta ?? {}) as Trade["meta"];
  const submit = async () => {
    const strategy = strategies.items.find((s) => s.id === meta.strategyId)?.data.name;
    // the server keeps what it wrote itself (exits, history)
    const { exits: _e, history: _h, ...m } = meta as Trade["meta"] & { demoOrderId?: string };
    delete (m as { demoOrderId?: string }).demoOrderId;
    const full = JSON.parse(JSON.stringify({ ...data, strategy: strategy ?? data.strategy, meta: m })) as Record<string, unknown>;
    const body = demo
      ? Object.fromEntries(Object.entries(full).filter(([k]) => ["reason", "emotion", "notes", "meta", "strategy", "setup"].includes(k)))
      : full;
    const r = (demo ? journalTradeSchema.partial() : journalTradeSchema).safeParse(body);
    if (!r.success)
      return setBad(Object.fromEntries(r.error.issues.map((i) => [i.path.join("."), L("راجع هذا الحقل", "Check this field")])));
    if (!demo && body.status === "closed" && (!body.exitPrice || !body.closedAt))
      return setBad({ exitPrice: L("الصفقة المغلقة تحتاج سعر خروج ووقتًا", "A closed trade needs an exit price and time") });
    setBad({});
    const x = await run(
      () =>
        trade
          ? call<{ trade: Trade }>("PATCH", `/journal/${trade.id}`, { ...body, why: why.trim() || undefined })
          : call<{ trade: Trade }>("POST", "/journal", body),
      L("حُفظت الصفقة", "Trade saved"),
    );
    if (x) {
      onSaved(x.trade);
      onClose();
    }
  };
  const rules = book?.data.rules.filter((r) => r.active) ?? [];
  return (
    <Dialog
      title={trade ? L("تعديل الصفقة", "Edit trade") : L("تسجيل صفقة", "Record a trade")}
      icon="journal"
      wide
      onClose={onClose}
      footer={
        <>
          {Object.keys(bad).length > 0 && (
            <span className="me-auto text-xs text-down-ink">{L("راجع الحقول المعلّمة.", "Check the marked fields.")}</span>
          )}
          <button className="btn-ghost" onClick={onClose}>
            {L("إلغاء", "Cancel")}
          </button>
          <button className="btn" disabled={busy} onClick={() => void submit()}>
            {L("حفظ", "Save")}
          </button>
        </>
      }
    >
      <Fields defs={demo ? STORY : [...PLAN, ...RESULT, ...STORY]} data={data} onChange={setData} errors={bad} />
      {rules.length > 0 && (
        <fieldset className="matte mt-4 p-3">
          <legend className="px-1 text-sm font-semibold text-accent-ink">
            {L("قواعد دفترك وقت القرار", "Your playbook at the decision")} (v{book!.version})
          </legend>
          {rules.map((r, i) => (
            <label key={r.id} className="flex min-h-[34px] cursor-pointer items-center gap-2.5 text-sm">
              <input
                type="checkbox"
                className="h-4 w-4"
                checked={!!meta.checks?.[r.id]}
                onChange={(e) => {
                  // the first tick records every rule, so an unticked one means "did not hold" and not "not asked"
                  const all = meta.checks ?? Object.fromEntries(rules.map((x) => [x.id, false]));
                  setData({ ...data, meta: { ...meta, checks: { ...all, [r.id]: e.target.checked } } });
                }}
              />
              <span className="num text-xs text-ink-3">{i + 1}</span>
              {r.text}
            </label>
          ))}
        </fieldset>
      )}
      {trade && (
        <label className="mt-4 block">
          <span className="label">{L("سبب التعديل (يظهر في سجل التغييرات)", "Why the change (kept in the history)")}</span>
          <input className="input" value={why} onChange={(e) => setWhy(e.target.value)} />
        </label>
      )}
    </Dialog>
  );
}
