"use client";
import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  findInstrument,
  REJECT_MESSAGES,
  RISK_MESSAGES,
  sizePosition,
  tradingSpec,
  type DemoStatus,
  type RejectReason,
} from "@tradingworld/shared";
import { ApiError, call } from "@/lib/client";
import { api } from "@/lib/api";
import { useApi } from "@/hooks/useApi";
import { useParam } from "@/hooks/useParam";
import { useApp } from "@/store/useApp";
import { Icon } from "../Icon";
import { AssetIcon } from "../ui/AssetIcon";
import { LineChart } from "../ui/charts";
import {
  Badge,
  Card,
  confirm,
  Dialog,
  Empty,
  Failed,
  Field,
  fmt,
  Loading,
  money,
  Note,
  NumInput,
  PageHead,
  Private,
  Segments,
  signClass,
  signTone,
  Stat,
  Tabs,
  toast,
  useAction,
  useDates,
  useL,
  type Tone,
} from "../ui/kit";
import { SymbolSelect } from "../ui/form";
import { IconBtn, RecordSelect } from "../work/parts";
import { useRiskRules } from "../tools/RiskCalculator";
import { SideBadge, type DemoAcc, type DemoOrderOut } from "./trades";

const ST: Record<DemoStatus, [string, string, Tone | undefined]> = {
  draft: ["مسودة", "Draft", undefined],
  pending: ["معلّق", "Pending", "warn"],
  open: ["مفتوح", "Open", "up"],
  partial: ["مغلق جزئيًا", "Partly closed", "gold"],
  closed: ["مغلق", "Closed", undefined],
  cancelled: ["ملغى", "Cancelled", undefined],
  rejected: ["مرفوض", "Rejected", "down"],
};
const EVENT: Record<string, [string, string]> = {
  created: ["أُنشئ", "Created"],
  filled: ["نُفذ", "Filled"],
  modified: ["عُدل", "Modified"],
  exit: ["إغلاق جزئي", "Part closed"],
  closed: ["أُغلق", "Closed"],
  cancelled: ["أُلغي", "Cancelled"],
  rejected: ["رُفض", "Rejected"],
};
const EXIT: Record<string, [string, string]> = {
  manual: ["يدوي", "By hand"],
  stop: ["الوقف", "Stop"],
  target: ["هدف", "Target"],
  reset: ["تصفير", "Reset"],
};
export function AccountDialog({ acc, onClose, onSaved }: { acc?: DemoAcc; onClose: () => void; onSaved: (id?: string) => void }) {
  const { L } = useL();
  const [name, setName] = useState(acc?.name ?? L("حساب تدريب", "Practice account"));
  const [currency, setCurrency] = useState(acc?.currency ?? "USD");
  const [n, setN] = useState<Record<string, number | undefined>>({
    startBalance: acc?.startBalance ?? 10000,
    leverage: acc?.leverage ?? 100,
    ...(acc?.costs ?? { spreadPips: 1, slippagePips: 0, commissionPerLot: 0 }),
  });
  const { busy, run } = useAction();
  const num = (k: string, a: string, e: string, off?: boolean) => (
    <Field label={L(a, e)}>
      <NumInput value={n[k]} min={0} disabled={off} onChange={(v) => setN({ ...n, [k]: v })} />
    </Field>
  );
  const save = () => {
    const body = {
      name: name.trim(),
      leverage: n.leverage ?? 0,
      costs: { spreadPips: n.spreadPips ?? 0, slippagePips: n.slippagePips ?? 0, commissionPerLot: n.commissionPerLot ?? 0 },
    };
    return run(
      () =>
        acc
          ? call<{ account: DemoAcc }>("PATCH", `/demo/accounts/${acc.id}`, body)
          : call<{ account: DemoAcc }>("POST", "/demo/accounts", { ...body, currency, startBalance: n.startBalance }),
      L("حُفظ الحساب", "Account saved"),
    );
  };
  return (
    <Dialog
      title={acc ? L("إعدادات الحساب", "Account settings") : L("حساب تجريبي جديد", "New demo account")}
      icon="briefcase"
      onClose={onClose}
      footer={
        <button
          className="btn"
          disabled={busy || !name.trim() || !n.startBalance}
          onClick={() => void save().then((r) => r && (onSaved(r.account.id), onClose()))}
        >
          {L("حفظ", "Save")}
        </button>
      }
    >
      <div className="grid grid-cols-2 gap-3">
        <Field label={L("اسم الحساب", "Name")} className="col-span-2">
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        {num("startBalance", "الرصيد الافتراضي", "Virtual balance", !!acc)}
        <Field label={L("العملة", "Currency")}>
          <select className="input" value={currency} disabled={!!acc} onChange={(e) => setCurrency(e.target.value)}>
            {["USD", "EUR", "GBP", "JPY"].map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </Field>
        {num("leverage", "الرافعة (1:)", "Leverage (1:)")}
        {num("spreadPips", "السبريد (نقاط)", "Spread (pips)")}
        {num("slippagePips", "الانزلاق (نقاط)", "Slippage (pips)")}
        {num("commissionPerLot", "العمولة لكل لوت", "Commission per lot")}
      </div>
      <Note className="mt-3">
        {L("مال وهمي بالكامل. التكاليف تجعل النتيجة أقرب للواقع.", "Entirely virtual money. Costs make the result closer to reality.")}
      </Note>
    </Dialog>
  );
}
export interface TicketStart {
  symbol?: string;
  side?: string;
  lots?: string;
  price?: string;
  stop?: string;
  target?: string;
}
/** The one demo ticket: the tracker, the chart and the calculator all place orders through it. */
export function OrderTicket({ acc, start, onDone }: { acc: DemoAcc; start?: TicketStart; onDone: () => void }) {
  const { L, T } = useL();
  const app = useApp();
  const { rules } = useRiskRules();
  const x = (s?: string) => (s && Number(s) > 0 ? Number(s) : undefined);
  const [symbol, setSymbol] = useState(start?.symbol && findInstrument(start.symbol) ? start.symbol : app.symbol);
  const [side, setSide] = useState<"long" | "short">(start?.side === "short" ? "short" : "long");
  const [type, setType] = useState<"market" | "limit" | "stop">("market");
  const [lots, setLots] = useState<number | undefined>(x(start?.lots) ?? 0.1);
  const [price, setPrice] = useState<number | undefined>(x(start?.price));
  const [stop, setStop] = useState<number | undefined>(x(start?.stop));
  const [targets, setTargets] = useState<{ price?: number; share?: number }[]>([{ price: x(start?.target), share: 100 }]);
  const [strategyId, setStrategy] = useState<string>();
  const [note, setNote] = useState("");
  const [last, setLast] = useState<{ price: number; provider: string }>();
  const [refused, setRefused] = useState<RejectReason>();
  const { busy, run } = useAction();
  useEffect(() => {
    let on = true;
    setLast(undefined);
    const load = () =>
      api.candles(symbol, "1m", 2).then(
        (b) => on && b.candles.at(-1) && setLast({ price: b.candles.at(-1)!.close, provider: b.provider }),
        () => undefined,
      );
    void load();
    const t = setInterval(() => void load(), 10_000);
    return () => {
      on = false;
      clearInterval(t);
    };
  }, [symbol]);
  const inst = findInstrument(symbol)!;
  const spec = tradingSpec(inst);
  const entry = type === "market" ? last?.price : price;
  const risk =
    entry && stop
      ? sizePosition({
          spec,
          accountCurrency: acc.currency,
          balance: acc.balance,
          risk: { percent: rules?.perTradePercent ?? 1 },
          side,
          entry,
          stop,
          leverage: acc.leverage || undefined,
        })
      : undefined;
  const loss = risk?.ok && lots ? (risk.lossAtStop / risk.lots) * lots : undefined;
  const pct = loss ? (loss / acc.balance) * 100 : undefined;
  const send = async () => {
    setRefused(undefined);
    const body = {
      symbol,
      side,
      type,
      lots,
      timeframe: app.timeframe,
      price: type === "market" ? undefined : price,
      stop,
      targets: targets.filter((t) => t.price && t.share).map((t) => ({ price: t.price, share: t.share! / 100 })),
      note: note.trim() || undefined,
      links: strategyId ? { strategyId } : undefined,
    };
    const r = await run(() =>
      call("POST", `/demo/accounts/${acc.id}/orders`, body).then(
        () => true,
        (e: unknown) => {
          if (e instanceof ApiError && e.code === "REJECTED") {
            setRefused(e.body.reason as RejectReason);
            return false;
          }
          throw e;
        },
      ),
    );
    if (r) {
      toast(type === "market" ? L("نُفذ الأمر التجريبي", "Demo order filled") : L("وُضع الأمر المعلّق", "Pending order placed"), "up");
      setNote("");
    }
    if (r !== undefined) onDone();
  };
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3">
        <AssetIcon symbol={symbol} size={36} />
        <div className="flex-1">
          <SymbolSelect
            value={symbol}
            label={L("الأصل", "Instrument")}
            onChange={(s) => (setSymbol(s), setStop(undefined), setPrice(undefined), setTargets([{ share: 100 }]))}
          />
        </div>
        <span className="text-end">
          <span className="num block font-semibold">{last?.price.toFixed(inst.pricePrecision) ?? "…"}</span>
          <span className="text-[11px] text-ink-3">
            {last && (last.provider === "synthetic" || last.provider === "demo" ? L("بيانات تجريبية", "Demo data") : last.provider)}
          </span>
        </span>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          aria-pressed={side === "long"}
          onClick={() => setSide("long")}
          className={`min-h-[42px] rounded border text-sm font-semibold ${side === "long" ? "border-up bg-up-wash text-up-ink" : "border-hair text-ink-2"}`}
        >
          {L("شراء", "Buy")}
        </button>
        <button
          type="button"
          aria-pressed={side === "short"}
          onClick={() => setSide("short")}
          className={`min-h-[42px] rounded border text-sm font-semibold ${side === "short" ? "border-down bg-down-wash text-down-ink" : "border-hair text-ink-2"}`}
        >
          {L("بيع", "Sell")}
        </button>
      </div>
      <Segments
        label={L("نوع الأمر", "Order type")}
        value={type}
        onChange={setType}
        items={[
          { id: "market", label: L("سوق", "Market") },
          { id: "limit", label: L("محدد", "Limit") },
          { id: "stop", label: L("إيقاف", "Stop") },
        ]}
      />
      <div className="grid grid-cols-2 gap-3">
        <Field label={L("الحجم (لوت)", "Size (lots)")}>
          <NumInput value={lots} onChange={setLots} min={spec.minLot} max={spec.maxLot} step={spec.lotStep} />
        </Field>
        {type !== "market" && (
          <Field label={L("سعر الأمر", "Order price")}>
            <NumInput value={price} onChange={setPrice} min={0} />
          </Field>
        )}
        <Field label={L("وقف الخسارة", "Stop loss")}>
          <NumInput value={stop} onChange={setStop} min={0} />
        </Field>
      </div>
      {risk?.ok && (
        <button type="button" className="btn-ghost w-full" onClick={() => setLots(risk.lots)}>
          {L("استخدم الحجم المناسب لمخاطرة", "Use the size for a risk of")} {rules?.perTradePercent ?? 1}%:{" "}
          <span className="num">{risk.lots}</span>
        </button>
      )}
      {risk && !risk.ok && risk.issues[0] && <Note tone="warn">{T(RISK_MESSAGES[risk.issues[0]])}</Note>}
      <div>
        <span className="label">{L("الأهداف (السعر ونسبة الإغلاق)", "Targets (price and share)")}</span>
        {targets.map((t, i) => (
          <div key={i} className="mb-1.5 flex items-center gap-1.5">
            <NumInput
              value={t.price}
              aria-label={L("سعر الهدف", "Target price")}
              onChange={(p) => setTargets(targets.map((y, k) => (k === i ? { ...y, price: p } : y)))}
            />
            <NumInput
              value={t.share}
              aria-label={L("النسبة", "Share")}
              min={1}
              max={100}
              onChange={(p) => setTargets(targets.map((y, k) => (k === i ? { ...y, share: p } : y)))}
            />
            <span className="text-xs text-ink-3">%</span>
            <IconBtn
              icon={i ? "close" : "plus"}
              label={i ? L("إزالة", "Remove") : L("هدف آخر", "Another target")}
              onClick={() =>
                i ? setTargets(targets.filter((_, k) => k !== i)) : targets.length < 5 && setTargets([...targets, { share: undefined }])
              }
            />
          </div>
        ))}
      </div>
      <Field label={L("الاستراتيجية", "Strategy")}>
        <RecordSelect kind="strategy" value={strategyId} onChange={setStrategy} />
      </Field>
      <textarea
        className="input"
        rows={2}
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder={L("سبب الدخول", "Reason for entering")}
        aria-label={L("سبب الدخول", "Reason for entering")}
      />
      {loss !== undefined && (
        <p className={`text-sm ${rules?.perTradePercent && pct! > rules.perTradePercent ? "text-down-ink" : "text-ink-2"}`}>
          {L("الخسارة عند الوقف", "Loss at the stop")}: <span className="num font-semibold">{money(loss, acc.currency)}</span> (
          <span className="num">{fmt(pct, 2)}%</span>){" "}
          {rules?.perTradePercent && pct! > rules.perTradePercent ? L("وهذا فوق حدك.", "which is above your limit.") : ""}
        </p>
      )}
      {!stop && (
        <Note tone="warn">{L("بلا وقف خسارة لا يمكن حساب المخاطرة ولا R.", "Without a stop, neither risk nor R can be measured.")}</Note>
      )}
      {refused && <Note tone="down">{T(REJECT_MESSAGES[refused])}</Note>}
      <button className="btn w-full" disabled={busy || !lots || (type !== "market" && !price)} onClick={() => void send()}>
        {L("تنفيذ تجريبي", "Place demo order")}
      </button>
      <p className="text-center text-[11px] text-ink-3">
        {L("أمر افتراضي. لا يصل إلى أي وسيط.", "A virtual order. It never reaches a broker.")}
      </p>
    </div>
  );
}
function OrderDialog({ o, currency, onClose, onDone }: { o: DemoOrderOut; currency: string; onClose: () => void; onDone: () => void }) {
  const { L } = useL();
  const d = useDates();
  const live = o.status === "open" || o.status === "partial";
  const pending = o.status === "pending";
  const [stop, setStop] = useState(o.stop);
  const [price, setPrice] = useState(o.price);
  const [lots, setLots] = useState<number | undefined>(o.remaining);
  const { busy, run } = useAction();
  const act = (f: () => Promise<unknown>, text: string) => void run(f, text).then((r) => r && (onDone(), onClose()));
  return (
    <Dialog title={`${o.symbol} · ${L(ST[o.status][0], ST[o.status][1])}`} icon="briefcase" onClose={onClose}>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <SideBadge side={o.side} />
        <span className="chip">
          {o.remaining}/{o.lots}
        </span>
        <span className="text-sm text-ink-2">
          {L("الدخول", "Entry")} <span className="num">{o.entry ?? o.price ?? "—"}</span>
        </span>
        <span className={`num ms-auto font-semibold ${signClass(o.result.net)}`}>{money(o.result.net, currency, true)}</span>
      </div>
      {(live || pending) && (
        <div className="matte space-y-3 p-3">
          <div className="grid grid-cols-2 gap-3">
            {pending && (
              <Field label={L("سعر الأمر", "Order price")}>
                <NumInput value={price} onChange={setPrice} min={0} />
              </Field>
            )}
            <Field label={L("وقف الخسارة", "Stop loss")}>
              <NumInput value={stop} onChange={setStop} min={0} />
            </Field>
            <button
              className="btn-line self-end"
              disabled={busy || (stop === o.stop && price === o.price)}
              onClick={() =>
                act(
                  () => call("PATCH", `/demo/orders/${o.id}`, { stop: stop ?? null, ...(pending ? { price } : {}) }),
                  L("عُدّل الأمر", "Order changed"),
                )
              }
            >
              {L("حفظ التعديل", "Save change")}
            </button>
          </div>
          {live && (
            <div className="grid grid-cols-[1fr_auto] items-end gap-3 border-t border-hair pt-3">
              <Field label={L("إغلاق بحجم", "Close this size")}>
                <NumInput value={lots} onChange={setLots} min={0} max={o.remaining} step={0.01} />
              </Field>
              <button
                className="btn-danger"
                disabled={busy || !lots || lots > o.remaining}
                onClick={() => act(() => call("POST", `/demo/orders/${o.id}/close`, { lots }), L("أُغلق", "Closed"))}
              >
                {lots === o.remaining ? L("إغلاق كامل", "Close all") : L("إغلاق جزئي", "Close part")}
              </button>
              <div className="col-span-2 flex gap-1.5">
                {[25, 50, 75, 100].map((p) => (
                  <button
                    key={p}
                    className="btn-ghost flex-1"
                    onClick={() => setLots(p === 100 ? o.remaining : Math.max(0.01, Math.floor(o.remaining * p) / 100))}
                  >
                    <span className="num">{p}%</span>
                  </button>
                ))}
              </div>
            </div>
          )}
          {pending && (
            <button
              className="btn-danger w-full"
              disabled={busy}
              onClick={() => act(() => call("POST", `/demo/orders/${o.id}/close`, {}), L("أُلغي الأمر", "Order cancelled"))}
            >
              {L("إلغاء الأمر", "Cancel order")}
            </button>
          )}
        </div>
      )}
      {o.targets.length > 0 && (
        <p className="mt-3 text-sm text-ink-2">
          {L("الأهداف", "Targets")}: {o.targets.map((t) => `${t.price} (${Math.round(t.share * 100)}%)${t.done ? " ✓" : ""}`).join(" · ")}
        </p>
      )}
      {o.exits.length > 0 && (
        <table className="table mt-3">
          <thead>
            <tr>
              <th>{L("الإغلاق", "Exit")}</th>
              <th>{L("السعر", "Price")}</th>
              <th>{L("الحجم", "Lots")}</th>
              <th>{L("الصافي", "Net")}</th>
            </tr>
          </thead>
          <tbody>
            {o.exits.map((e, i) => (
              <tr key={i}>
                <td>{L(...EXIT[e.reason]!)}</td>
                <td className="num">{e.price}</td>
                <td className="num">{e.lots}</td>
                <td className={`num ${signClass(e.net)}`}>{fmt(e.net)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <ol className="mt-3 space-y-1 border-t border-hair pt-3 text-xs text-ink-2">
        {o.events.map((e, i) => (
          <li key={i}>
            <span className="text-ink-3">{d.full(e.at * 1000)}</span> · {L(...(EVENT[e.kind] ?? [e.kind, e.kind]))}{" "}
            {e.price && <span className="num">@ {e.price}</span>} {e.note}
          </li>
        ))}
      </ol>
      {o.journalId && (
        <Link className="btn-line mt-3 w-full" href={`/journal?id=${o.journalId}`}>
          {L("افتحها في السجل", "Open in the journal")}
        </Link>
      )}
    </Dialog>
  );
}
function Inner() {
  const { L } = useL();
  const d = useDates();
  const params = useSearchParams();
  const token = useApp((s) => s.token);
  const list = useApi<{ accounts: DemoAcc[]; limit: number }>(token ? "/demo/accounts" : null);
  const [sel, setSel] = useParam("account");
  const acc = list.data?.accounts.find((a) => a.id === sel) ?? list.data?.accounts[0];
  const one = useApi<{ account: DemoAcc; summary: DemoAcc["summary"]; orders: DemoOrderOut[] }>(
    acc ? `/demo/accounts/${acc.id}` : null,
    8000,
  );
  const [dlg, setDlg] = useState<"new" | "edit">();
  const [open, setOpen] = useState<string>();
  const [tab, setTab] = useState<"live" | "pending" | "history">("live");
  const { busy, run } = useAction();
  if (list.loading && !list.data) return <Loading />;
  if (list.error) return <Failed error={list.error} retry={() => void list.reload()} />;
  const fresh = one.data?.account.id === acc?.id ? one.data : undefined;
  const s = fresh?.summary ?? acc?.summary;
  const cur = acc?.currency ?? "USD";
  const orders = fresh?.orders ?? [];
  const groups = {
    live: orders.filter((o) => o.status === "open" || o.status === "partial"),
    pending: orders.filter((o) => o.status === "pending"),
    history: orders.filter((o) => ["closed", "cancelled", "rejected"].includes(o.status)),
  };
  const closed = groups.history.filter((o) => o.status === "closed").sort((a, b) => (a.closedAt ?? 0) - (b.closedAt ?? 0));
  let bal = acc?.startBalance ?? 0;
  const curve = [
    { t: (acc?.createdAt ?? 0) as number, value: bal },
    ...closed.map((o) => ({ t: (o.closedAt ?? 0) * 1000, value: (bal += o.result.net) })),
  ];
  const done = () => (void one.reload(), void list.reload());
  const order = orders.find((o) => o.id === open);
  const danger = (what: "reset" | "delete") =>
    void confirm({
      title: what === "reset" ? L("تصفير الحساب؟", "Reset the account?") : L("حذف الحساب التجريبي؟", "Delete the demo account?"),
      text:
        what === "reset"
          ? L(
              "يعود الرصيد لبدايته وتُغلق المراكز. الصفقات المسجلة تبقى في السجل.",
              "The balance returns to the start and positions close. Recorded trades stay in the journal.",
            )
          : L("يُحذف الحساب وأوامره. لا يمكن التراجع.", "The account and its orders are deleted. This can't be undone."),
      yes: what === "reset" ? L("تصفير", "Reset") : L("حذف", "Delete"),
      danger: true,
    }).then(
      (ok) =>
        ok &&
        void run(
          () => call("POST", `/demo/accounts/${acc!.id}/${what}`, { confirm: "yes" }),
          what === "reset" ? L("صُفّر الحساب", "Account reset") : L("حُذف الحساب", "Account deleted"),
        ).then(() => (setSel(undefined), done())),
    );
  return (
    <>
      <PageHead
        icon="briefcase"
        title={L("المتابعة والديمو", "Demo and tracking")}
        sub={L(
          "رصيد وهمي وأسعار المنصة الحية. الوقف والأهداف تُنفذ على الخادم حتى لو أغلقت الصفحة.",
          "Virtual money on the platform's live prices. Stops and targets run on the server even with the page closed.",
        )}
        actions={
          <button className="btn" onClick={() => setDlg("new")}>
            <Icon name="plus" size={16} />
            {L("حساب جديد", "New account")}
          </button>
        }
      />
      {!acc ? (
        <Card>
          <Empty
            icon="briefcase"
            title={L("لا حسابات تجريبية بعد", "No demo account yet")}
            text={L("أنشئ حسابًا برصيد وهمي وتدرّب بلا مخاطرة.", "Make an account with virtual money and practise without risk.")}
            action={
              <button className="btn" onClick={() => setDlg("new")}>
                {L("إنشاء حساب", "Create account")}
              </button>
            }
          />
        </Card>
      ) : (
        <>
          <div className="mb-4 flex flex-wrap items-center gap-2">
            {list.data!.accounts.map((a) => (
              <button key={a.id} className={`btn-ghost ${a.id === acc.id ? "sel" : ""}`} onClick={() => setSel(a.id)}>
                {a.name}
              </button>
            ))}
            <span className="ms-auto flex gap-1.5">
              <IconBtn icon="settings" label={L("إعدادات الحساب", "Account settings")} onClick={() => setDlg("edit")} />
              <IconBtn icon="refresh" label={L("تصفير", "Reset")} onClick={() => danger("reset")} />
              <IconBtn icon="trash" label={L("حذف", "Delete")} onClick={() => danger("delete")} />
            </span>
          </div>
          <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-3 2xl:grid-cols-6">
            <Stat
              label={L("الرصيد", "Balance")}
              value={<span className="num whitespace-nowrap max-sm:text-lg">{money(s?.balance, cur)}</span>}
            />
            <Stat
              label={L("حقوق الملكية", "Equity")}
              value={<span className="num whitespace-nowrap max-sm:text-lg">{money(s?.equity, cur)}</span>}
            />
            <Stat
              label={L("ربح عائم", "Floating")}
              tone={signTone(s?.unrealized)}
              value={<span className="num whitespace-nowrap max-sm:text-lg">{money(s?.unrealized, cur, true)}</span>}
            />
            <Stat
              label={L("محقق", "Realised")}
              tone={signTone(s?.realized)}
              value={<span className="num whitespace-nowrap max-sm:text-lg">{money(s?.realized, cur, true)}</span>}
            />
            <Stat
              label={L("الهامش المتاح", "Free margin")}
              value={<span className="num whitespace-nowrap max-sm:text-lg">{money(s?.freeMargin, cur)}</span>}
            />
            <Stat
              label={L("المخاطرة المفتوحة", "Open risk")}
              value={
                <span className="num whitespace-nowrap max-sm:text-lg">
                  {s?.openRisk === null ? L("بلا وقف", "No stop") : money(s?.openRisk, cur)}
                </span>
              }
            />
          </div>
          <div className="grid gap-4 xl:grid-cols-[360px_1fr]">
            <Card title={L("أمر جديد", "New order")} icon="plus">
              <OrderTicket key={acc.id} acc={acc} start={Object.fromEntries(params.entries()) as Record<string, string>} onDone={done} />
            </Card>
            <div className="min-w-0 space-y-4">
              <Card pad={false}>
                <div className="px-3 pt-2">
                  <Tabs
                    value={tab}
                    onChange={setTab}
                    items={[
                      { id: "live", label: L("مفتوحة", "Open"), count: groups.live.length },
                      { id: "pending", label: L("معلّقة", "Pending"), count: groups.pending.length },
                      { id: "history", label: L("السابقة", "History"), count: groups.history.length },
                    ]}
                  />
                </div>
                {one.loading && !fresh ? (
                  <div className="p-4">
                    <Loading rows={2} />
                  </div>
                ) : groups[tab].length ? (
                  <div className="overflow-x-auto">
                    <table className="table">
                      <thead>
                        <tr>
                          {[
                            L("الأصل", "Instrument"),
                            L("الاتجاه", "Side"),
                            L("الحجم", "Lots"),
                            L("الدخول", "Entry"),
                            L("الوقف", "Stop"),
                            L("النتيجة المحققة", "Realised"),
                            "R",
                            L("الحالة", "Status"),
                            L("الوقت", "Time"),
                          ].map((h) => (
                            <th key={h}>{h}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {groups[tab].map((o) => (
                          <tr key={o.id} className="cursor-pointer" onClick={() => setOpen(o.id)}>
                            <td>
                              <button className="flex items-center gap-2 font-semibold">
                                <AssetIcon symbol={o.symbol} size={22} />
                                {o.symbol}
                              </button>
                            </td>
                            <td>
                              <SideBadge side={o.side} />
                            </td>
                            <td className="num">
                              {o.remaining}/{o.lots}
                            </td>
                            <td className="num">{o.entry ?? o.price ?? "—"}</td>
                            <td className="num">{o.stop ?? "—"}</td>
                            <td className={`num ${signClass(o.result.net)}`}>{o.exits.length ? fmt(o.result.net) : "—"}</td>
                            <td className="num">{fmt(o.exits.length ? o.result.r : undefined)}</td>
                            <td>
                              <Badge tone={ST[o.status][2]}>{L(ST[o.status][0], ST[o.status][1])}</Badge>
                            </td>
                            <td className="whitespace-nowrap text-xs text-ink-2">
                              {d.full((o.closedAt ?? o.openedAt ?? o.createdAt) * 1000)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <Empty
                    icon="briefcase"
                    title={
                      tab === "live"
                        ? L("لا مراكز مفتوحة", "No open positions")
                        : tab === "pending"
                          ? L("لا أوامر معلّقة", "No pending orders")
                          : L("لا تاريخ بعد", "No history yet")
                    }
                  />
                )}
              </Card>
              {closed.length > 1 && (
                <Card title={L("منحنى الرصيد", "Balance curve")} icon="trend">
                  <LineChart points={curve} unit={cur} label={L("منحنى الرصيد", "Balance curve")} />
                </Card>
              )}
            </div>
          </div>
        </>
      )}
      {dlg && (
        <AccountDialog
          acc={dlg === "edit" ? acc : undefined}
          onClose={() => setDlg(undefined)}
          onSaved={(id) => (id && setSel(id), done())}
        />
      )}
      {order && (
        <OrderDialog
          key={`${order.id}${order.remaining}${order.stop}`}
          o={order}
          currency={cur}
          onClose={() => setOpen(undefined)}
          onDone={done}
        />
      )}
      {busy && (
        <span className="sr-only" role="status">
          …
        </span>
      )}
    </>
  );
}
export const DemoView = () => (
  <Private>
    <Inner />
  </Private>
);
