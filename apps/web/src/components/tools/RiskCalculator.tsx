"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { DEFAULT_INSTRUMENTS, findInstrument, RISK_MESSAGES, sizePosition, tradingSpec, type SizeResult } from "@tradingworld/shared";
import { useApi, useMounted } from "@/hooks/useApi";
import { useRecords } from "@/hooks/useRecords";
import { useApp } from "@/store/useApp";
import { api } from "@/lib/api";
import { Dimension } from "./Dimension";
import { Icon } from "../Icon";
import {
  Bar,
  Card,
  Dialog,
  Empty,
  Field,
  fmt,
  ListInput,
  Loading,
  money,
  Note,
  NumInput,
  PageHead,
  Rows,
  Segments,
  useAction,
  useDates,
  useL,
} from "../ui/kit";
import { SymbolSelect } from "../ui/form";
import { IconBtn } from "../work/parts";

export const CURRENCIES = ["USD", "EUR", "GBP", "JPY", "CHF", "AUD", "CAD", "ILS", "JOD", "SAR", "AED", "KWD", "EGP"];
/** The user's own limits: written once, used by the calculator, the demo ticket and the daily sheet. */
export function useRiskRules() {
  const q = useRecords("riskRules");
  return { q, rules: q.items[0]?.data, record: q.items[0] };
}
export function RiskRulesDialog({ onClose }: { onClose: () => void }) {
  const { L } = useL();
  const { q, rules, record } = useRiskRules();
  const [r, setR] = useState(rules ?? { stopRules: [] as string[] });
  const { busy, run } = useAction();
  const n = (k: "perTradePercent" | "perDayPercent" | "maxDailyLoss" | "maxTrades" | "maxConsecutiveLosses", a: string, e: string) => (
    <Field label={L(a, e)}>
      <NumInput value={r[k as keyof typeof r] as number | undefined} min={0} onChange={(v) => setR({ ...r, [k]: v || undefined })} />
    </Field>
  );
  return (
    <Dialog
      title={L("حدود المخاطرة", "Risk limits")}
      onClose={onClose}
      footer={
        <button
          className="btn"
          disabled={busy}
          onClick={() =>
            void run(() => q.save({ ...r, stopRules: r.stopRules ?? [] }, record), L("حُفظت حدودك", "Limits saved")).then(
              (x) => x && onClose(),
            )
          }
        >
          {L("حفظ", "Save")}
        </button>
      }
    >
      <div className="grid grid-cols-2 gap-3">
        {n("perTradePercent", "أقصى مخاطرة للصفقة %", "Most risk per trade %")}
        {n("perDayPercent", "أقصى مخاطرة لليوم %", "Most risk per day %")}
        {n("maxDailyLoss", "أقصى خسارة يومية (مبلغ)", "Most daily loss (amount)")}
        {n("maxTrades", "أقصى عدد صفقات في اليوم", "Most trades per day")}
        {n("maxConsecutiveLosses", "أقصى خسائر متتالية", "Most losses in a row")}
      </div>
      <div className="mt-4">
        <span className="label">{L("متى أتوقف عن التداول؟", "When do I stop trading?")}</span>
        <ListInput value={r.stopRules ?? []} max={20} onChange={(stopRules) => setR({ ...r, stopRules })} />
      </div>
    </Dialog>
  );
}
interface Acc {
  id: string;
  data: { name: string; currency: string; balance: number; leverage: number };
}
/** It opens on the instrument saved in this browser, which the server cannot know: it draws after the first paint. */
export function RiskCalculator(p: { mode?: "risk" | "position" }) {
  return useMounted() ? <Calculator {...p} /> : <Loading />;
}
function Calculator({ mode = "risk" }: { mode?: "risk" | "position" }) {
  const { L, T, ar } = useL();
  const d = useDates();
  const token = useApp((s) => s.token);
  const start = useApp.getState().symbol;
  const { rules } = useRiskRules();
  const [symbol, setSymbol] = useState(findInstrument(start) ? start : "XAUUSD");
  const [cur, setCur] = useState("USD");
  const [f, setF] = useState<Record<string, number | undefined>>({ balance: 10000, percent: 1, amount: 100, leverage: 100 });
  const [by, setBy] = useState<"percent" | "amount">("percent");
  const [side, setSide] = useState<"long" | "short">("long");
  const [targets, setTargets] = useState<{ price?: number; share?: number }[]>([{ share: 100 }]);
  const [limits, setLimits] = useState(false);
  const saved = useRecords("calculation");
  const accounts = useApi<{ accounts: (Acc["data"] & { id: string })[] }>(token ? "/demo/accounts" : null);
  const { busy, run } = useAction();
  const inst = findInstrument(symbol) ?? DEFAULT_INSTRUMENTS[0]!;
  const spec = useMemo(() => tradingSpec(inst), [inst]);
  const set = (k: string) => (v: number | undefined) => setF((x) => ({ ...x, [k]: v }));
  const needRate = spec.quote !== cur && spec.base !== cur;
  const ready = !!f.balance && !!f.entry && !!f.stop && !!(by === "percent" ? f.percent : f.amount);
  const r: SizeResult | undefined = ready
    ? sizePosition({
        spec,
        accountCurrency: cur,
        balance: f.balance!,
        risk: by === "percent" ? { percent: f.percent! } : { amount: f.amount! },
        side,
        entry: f.entry!,
        stop: f.stop!,
        targets: targets.filter((t) => t.price && t.share).map((t) => ({ price: t.price!, share: t.share! / 100 })),
        costs: { spread: (f.spread ?? 0) * spec.pipSize, slippage: (f.slippage ?? 0) * spec.pipSize, commissionPerLot: f.commission ?? 0 },
        leverage: f.leverage,
        rate: needRate ? f.rate : undefined,
        limits: { maxPercent: rules?.perTradePercent, maxDailyAmount: rules?.maxDailyLoss },
      })
    : undefined;
  const num = (k: string, a: string, e: string, hint?: string) => (
    <Field label={L(a, e)} hint={hint}>
      <NumInput value={f[k]} onChange={set(k)} min={0} />
    </Field>
  );
  const out: [string, string][] = r?.ok
    ? [
        [L("المخاطرة من الرصيد", "Share of the balance"), `${fmt((r.lossAtStop / f.balance!) * 100, 2)}%`],
        [L("مسافة الوقف", "Stop distance"), `${r.stopDistance} (${fmt(r.stopPips, 1)} ${L("نقطة", "pips")})`],
        [L("قيمة النقطة لهذا الحجم", "Pip value at this size"), money(r.pipValue, cur)],
        [L("التكاليف", "Costs"), money(r.costs, cur)],
        [L("الوحدات", "Units"), fmt(r.units, 2)],
        [L("الهامش التقديري", "Estimated margin"), r.margin === undefined ? "—" : money(r.margin, cur)],
        [L("الربح عند الأهداف", "Profit at the targets"), r.profitAtTargets === undefined ? "—" : money(r.profitAtTargets, cur, true)],
      ]
    : [];
  const mine = saved.items.filter((x) => x.data.kind === mode);
  return (
    <>
      <PageHead
        title={mode === "risk" ? L("حاسبة المخاطرة", "Risk calculator") : L("حجم الصفقة", "Position size")}
        sub={
          mode === "risk"
            ? L(
                "كم أخسر إن ضُرب الوقف، بالتكاليف، وهل هذا ضمن حدودي؟",
                "What do I lose if the stop is hit, costs included, and is it inside my limits?",
              )
            : L(
                "حجم مقرّب للأسفل حسب خطوة اللوت، مع أهداف جزئية وهامش.",
                "A size rounded down to the lot step, with partial targets and margin.",
              )
        }
        actions={
          token && (
            <button className="btn-line" onClick={() => setLimits(true)}>
              <Icon name="shield" size={15} />
              {L("حدودي", "My limits")}
            </button>
          )
        }
      />
      <div className="grid items-start gap-x-10 gap-y-6 lg:grid-cols-[minmax(0,460px)_minmax(0,1fr)]">
        <Card title={L("المدخلات", "Inputs")}>
          <div className="mb-4 flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <SymbolSelect
                value={symbol}
                onChange={(s) => (setSymbol(s), setF({ ...f, entry: undefined, stop: undefined }), setTargets([{ share: 100 }]))}
                label={L("الأصل", "Instrument")}
              />
            </div>
            <Segments
              label={L("الاتجاه", "Direction")}
              value={side}
              onChange={setSide}
              items={[
                { id: "long", label: L("شراء", "Long") },
                { id: "short", label: L("بيع", "Short") },
              ]}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            {num("balance", "الرصيد", "Balance")}
            <Field label={L("عملة الحساب", "Account currency")}>
              <select className="input" value={cur} onChange={(e) => setCur(e.target.value)}>
                {CURRENCIES.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </Field>
            {!!accounts.data?.accounts.length && (
              <p className="col-span-2 -mt-1 flex flex-wrap items-center gap-x-3 text-xs text-ink-2">
                {L("خذ الرصيد من حساب تجريبي", "Take the balance from a demo account")}
                {accounts.data.accounts.map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    className="min-h-[28px] text-ink underline underline-offset-4"
                    onClick={() => (setCur(a.currency), setF({ ...f, balance: a.balance, leverage: a.leverage }))}
                  >
                    {a.name} <span className="num">{fmt(a.balance)}</span>
                  </button>
                ))}
              </p>
            )}
            <div className="col-span-2 grid grid-cols-[auto_1fr] items-end gap-3">
              <Segments
                label={L("طريقة المخاطرة", "Risk by")}
                value={by}
                onChange={setBy}
                items={[
                  { id: "percent", label: L("نسبة %", "Percent") },
                  { id: "amount", label: L("مبلغ", "Amount") },
                ]}
              />
              {by === "percent" ? num("percent", "المخاطرة %", "Risk %") : num("amount", "مبلغ المخاطرة", "Risk amount")}
            </div>
            {num("entry", "سعر الدخول", "Entry")}
            {num("stop", "وقف الخسارة", "Stop")}
            <button
              type="button"
              className="btn-ghost col-span-2"
              disabled={busy}
              onClick={() =>
                void run(() => api.candles(symbol, "5m", 2)).then(
                  (b) => b?.candles.at(-1) && setF((x) => ({ ...x, entry: b.candles.at(-1)!.close })),
                )
              }
            >
              <Icon name="refresh" size={14} />
              {L("استخدم آخر سعر كدخول", "Use the last price as entry")}
            </button>
            {needRate &&
              num(
                "rate",
                `سعر ${spec.quote} بعملة ${cur}`,
                `1 ${spec.quote} in ${cur}`,
                L("لا تستطيع المنصة استنتاجه من هذا الزوج", "Can't be worked out from this pair"),
              )}
          </div>
          <div className="mt-4">
            <span className="label">{L("الأهداف والنسبة المغلقة عند كل هدف", "Targets, and the share closed at each")}</span>
            <div className="space-y-2">
              {targets.map((t, i) => (
                <div key={i} className="flex items-center gap-2">
                  <NumInput
                    value={t.price}
                    placeholder={L("السعر", "Price")}
                    aria-label={L("سعر الهدف", "Target price")}
                    onChange={(price) => setTargets(targets.map((x, k) => (k === i ? { ...x, price } : x)))}
                  />
                  <NumInput
                    value={t.share}
                    min={1}
                    max={100}
                    placeholder="%"
                    aria-label={L("النسبة", "Share")}
                    onChange={(share) => setTargets(targets.map((x, k) => (k === i ? { ...x, share } : x)))}
                  />
                  <span className="text-sm text-ink-3">%</span>
                  <IconBtn icon="close" label={L("إزالة", "Remove")} onClick={() => setTargets(targets.filter((_, k) => k !== i))} />
                </div>
              ))}
            </div>
            {targets.length < 5 && (
              <button
                className="btn-ghost mt-2"
                onClick={() =>
                  setTargets([...targets, { share: Math.max(0, 100 - targets.reduce((s, t) => s + (t.share ?? 0), 0)) || undefined }])
                }
              >
                <Icon name="plus" size={14} />
                {L("هدف آخر", "Another target")}
              </button>
            )}
          </div>
          <details className="mt-4 border-t border-hair pt-3">
            <summary className="cursor-pointer text-sm font-semibold">{L("التكاليف والرافعة", "Costs and leverage")}</summary>
            <div className="mt-3 grid grid-cols-2 gap-3">
              {num("spread", "السبريد (نقاط)", "Spread (pips)")}
              {num("slippage", "الانزلاق (نقاط)", "Slippage (pips)")}
              {num("commission", "العمولة لكل لوت", "Commission per lot")}
              {num("leverage", "الرافعة (1:)", "Leverage (1:)")}
            </div>
          </details>
          <p className="mt-3 text-xs text-ink-3">
            {L("مواصفات الأداة", "Instrument specs")}: {L("العقد", "contract")} <span className="num">{spec.contractSize}</span> {spec.base}
            {L("، النقطة", ", pip")} <span className="num">{spec.pipSize}</span>
            {L("، أقل حجم", ", min lot")} <span className="num">{spec.minLot}</span>
            {L("، الخطوة", ", step")} <span className="num">{spec.lotStep}</span>.{" "}
            {L("طابقها مع وسيطك.", "Check them against your broker.")}
          </p>
        </Card>
        <Card panel className="lg:sticky lg:top-[calc(var(--bar-h)+16px)] lg:max-w-[680px]">
          {!r ? (
            <Empty
              title={L("أدخل الدخول والوقف", "Enter the entry and the stop")}
              text={L("تظهر النتيجة فورًا أثناء الكتابة.", "The result shows as you type.")}
            />
          ) : (
            <div className="space-y-4">
              {r.issues.map((w) => (
                <Note key={w} tone="down">
                  {T(RISK_MESSAGES[w])}
                </Note>
              ))}
              {r.ok && (
                <>
                  <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3" aria-live="polite">
                    <div>
                      <h2 className="text-sm text-ink-2">{L("حجم الصفقة", "Position size")}</h2>
                      <p className="flex items-baseline gap-2">
                        <span className="num text-[56px] font-semibold leading-[1.15]">{r.lots}</span>
                        <span className="text-base text-ink-2">{L("لوت", "lots")}</span>
                      </p>
                      <p className="text-xs text-ink-2">
                        {L("قبل التقريب", "Before rounding")} <span className="num">{r.exactLots}</span>
                      </p>
                    </div>
                    <dl className="flex gap-8">
                      <div>
                        <dt className="text-xs text-ink-2">{L("الخسارة عند الوقف", "Loss at the stop")}</dt>
                        <dd className="num text-xl font-semibold">{money(-r.lossAtStop, cur)}</dd>
                      </div>
                      {r.rr !== undefined && (
                        <div>
                          <dt className="text-xs text-ink-2">{L("العائد إلى المخاطرة", "Reward to risk")}</dt>
                          <dd className="num text-xl font-semibold">{r.rr}R</dd>
                        </div>
                      )}
                    </dl>
                  </div>
                  <div className="rounded bg-field p-2" dir="ltr">
                    <Dimension
                      entry={f.entry!}
                      stop={f.stop!}
                      target={r.targets.at(-1)?.price}
                      direction={side}
                      precision={inst.pricePrecision}
                      ar={ar}
                    />
                  </div>
                  {rules?.perTradePercent && (
                    <div>
                      <p className="mb-1 flex justify-between text-xs text-ink-2">
                        <span>{L("من حدك للصفقة", "Of your per-trade limit")}</span>
                        <span className="num">
                          {r.riskPercent}% / {rules.perTradePercent}%
                        </span>
                      </p>
                      <Bar value={(r.riskPercent / rules.perTradePercent) * 100} />
                    </div>
                  )}
                  <Rows className="sm:columns-2 sm:gap-x-8 [&>div]:break-inside-avoid" rows={out} />
                  {r.targets.length > 0 && (
                    <table className="table">
                      <thead>
                        <tr>
                          <th>{L("الهدف", "Target")}</th>
                          <th>{L("الحجم", "Lots")}</th>
                          <th>R</th>
                          <th>{L("الربح", "Profit")}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {r.targets.map((t, i) => (
                          <tr key={i}>
                            <td className="num">
                              {t.price} ({Math.round(t.share * 100)}%)
                            </td>
                            <td className="num">{t.lots}</td>
                            <td className="num">{t.r}</td>
                            <td className="num">{money(t.profit, cur, true)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                  {r.warnings.map((w) => (
                    <Note key={w} tone="warn">
                      {T(RISK_MESSAGES[w])}
                    </Note>
                  ))}
                  {token && (
                    <div className="flex flex-wrap gap-2">
                      <button
                        className="btn-line"
                        disabled={busy}
                        onClick={() =>
                          void run(
                            () =>
                              saved.save({
                                kind: mode,
                                title: `${symbol} ${r.lots} lot`,
                                symbol,
                                input: { ...f, by, side, cur, targets },
                                result: { lots: r.lots, loss: r.lossAtStop, rr: r.rr },
                                links: [],
                              }),
                            L("حُفظ الحساب", "Saved"),
                          )
                        }
                      >
                        {L("حفظ الحساب", "Save calculation")}
                      </button>
                      <Link
                        className="btn"
                        href={`/journal/tracker?${new URLSearchParams({ new: "1", symbol, side, lots: String(r.lots), price: String(f.entry), stop: String(f.stop), target: String(r.targets[0]?.price ?? "") })}`}
                      >
                        {L("نفّذها في الديمو", "Place it on demo")}
                      </Link>
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </Card>
      </div>
      {mine.length > 0 && (
        <Card className="mt-8" title={L("حسابات محفوظة", "Saved calculations")}>
          <ul className="divide-y divide-hair">
            {mine.slice(0, 12).map((x) => (
              <li key={x.id} className="flex items-center gap-3 py-2 text-sm">
                <button
                  className="num flex-1 text-start hover:underline"
                  onClick={() => {
                    const i = x.data.input as Record<string, unknown>;
                    setSymbol(x.data.symbol ?? symbol);
                    setF(Object.fromEntries(Object.entries(i).filter(([, v]) => typeof v === "number")) as Record<string, number>);
                    setBy(i.by === "amount" ? "amount" : "percent");
                    setSide(i.side === "short" ? "short" : "long");
                    if (typeof i.cur === "string") setCur(i.cur);
                    if (Array.isArray(i.targets)) setTargets(i.targets as { price?: number; share?: number }[]);
                  }}
                >
                  {x.data.title}
                </button>
                <span className="text-xs text-ink-3">{d.full(x.createdAt)}</span>
                <IconBtn icon="trash" label={L("حذف", "Delete")} onClick={() => void run(() => saved.remove(x.id))} />
              </li>
            ))}
          </ul>
        </Card>
      )}
      <p className="mt-4 text-xs text-ink-3">
        {ar
          ? "الحساب تقديري. السعر الفعلي والتكاليف يحددها وسيطك وقت التنفيذ."
          : "An estimate. Your broker sets the real price and costs at execution."}
      </p>
      {limits && <RiskRulesDialog onClose={() => setLimits(false)} />}
    </>
  );
}
