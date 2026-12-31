"use client";
import { useState } from "react";
import Link from "next/link";
import type { Performance } from "@tradingworld/shared";
import { call, download } from "@/lib/client";
import { useApi } from "@/hooks/useApi";
import { useParam } from "@/hooks/useParam";
import { useApp } from "@/store/useApp";
import { useRecords } from "@/hooks/useRecords";
import { Icon } from "../Icon";
import { AssetIcon } from "../ui/AssetIcon";
import { FileImage } from "../ui/files";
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
  useAction,
  useDates,
  useL,
} from "../ui/kit";
import { SymbolSelect } from "../ui/form";
import { Facts, IconBtn, LinkChips } from "../work/parts";
import { MODE, SESSION_WORDS, SideBadge, STATUS, TradeDialog, type Trade } from "./trades";

export type Mode = "real" | "demo" | "imported";
export function ModeTabs({ value, onChange }: { value: Mode; onChange: (m: Mode) => void }) {
  const { L } = useL();
  return (
    <Segments
      label={L("نوع السجل", "Kind of record")}
      value={value}
      onChange={onChange}
      items={(["real", "demo", "imported"] as const).map((id) => ({ id, label: L(...MODE[id]) }))}
    />
  );
}
function ExitDialog({ t, onClose, onSaved }: { t: Trade; onClose: () => void; onSaved: (t: Trade) => void }) {
  const { L } = useL();
  const left = +(t.size - (t.meta.exits ?? []).reduce((s, e) => s + e.size, 0)).toFixed(6);
  const [price, setPrice] = useState<number>();
  const [size, setSize] = useState<number | undefined>(left);
  const [fees, setFees] = useState<number>();
  const [reason, setReason] = useState("");
  const { busy, run } = useAction();
  return (
    <Dialog
      title={L("إغلاق كامل أو جزئي", "Close all or part")}
      icon="wallet"
      onClose={onClose}
      footer={
        <button
          className="btn"
          disabled={busy || !price || !size || size > left}
          onClick={() =>
            void run(
              () => call<{ trade: Trade }>("POST", `/journal/${t.id}/exit`, { price, size, fees, reason }),
              L("سُجل الإغلاق", "Exit recorded"),
            ).then((r) => r && (onSaved(r.trade), onClose()))
          }
        >
          {L("تسجيل الإغلاق", "Record exit")}
        </button>
      }
    >
      <div className="grid grid-cols-2 gap-3">
        <Field label={L("سعر الخروج", "Exit price")}>
          <NumInput value={price} onChange={setPrice} min={0} />
        </Field>
        <Field label={L("الحجم", "Size")} hint={`${L("المتبقي", "Left")} ${left}`}>
          <NumInput value={size} onChange={setSize} min={0} max={left} />
        </Field>
        <Field label={L("الرسوم", "Fees")}>
          <NumInput value={fees} onChange={setFees} min={0} />
        </Field>
        <Field label={L("السبب", "Reason")}>
          <input className="input" value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
      </div>
      <Note className="mt-3">
        {L("هذا تسجيل فقط. لا يُرسل أي أمر إلى وسيطك.", "This is a record only. Nothing is sent to your broker.")}
      </Note>
    </Dialog>
  );
}
export function TradeView({
  t,
  onClose,
  onChange,
  onRemoved,
}: {
  t: Trade;
  onClose: () => void;
  onChange: (t: Trade) => void;
  onRemoved: () => void;
}) {
  const { L } = useL();
  const d = useDates();
  const [edit, setEdit] = useState(false);
  const [exit, setExit] = useState(false);
  const { run } = useAction();
  const snaps = useRecords("snapshot");
  const books = useRecords("playbook");
  const file = (id?: string) => snaps.items.find((s) => s.id === id)?.data.fileId;
  const m = t.meta;
  const link = (type: "strategy" | "setup" | "scenario" | "analysis", id: string | undefined, name: string, v?: number) =>
    id ? [{ type, id, label: `${name}${v ? ` v${v}` : ""}` }] : [];
  const [a, e, tone] = STATUS[t.status];
  const rules = books.items.find((b) => b.id === m.playbookId)?.data.rules ?? [];
  if (edit) return <TradeDialog trade={t} onClose={() => setEdit(false)} onSaved={onChange} />;
  if (exit) return <ExitDialog t={t} onClose={() => setExit(false)} onSaved={onChange} />;
  return (
    <Dialog
      title={`${t.symbol} · ${d.date(t.openedAt * 1000)}`}
      icon="journal"
      wide
      onClose={onClose}
      footer={
        <>
          {t.mode !== "demo" && (
            <button
              className="btn-ghost"
              onClick={() =>
                void confirm({
                  title: L("حذف الصفقة؟", "Delete this trade?"),
                  text: L(
                    "ستُحذف من السجل والإحصائيات. لا يمكن التراجع.",
                    "It leaves the journal and the statistics. This can't be undone.",
                  ),
                  yes: L("حذف", "Delete"),
                  danger: true,
                }).then(
                  (ok) =>
                    ok &&
                    void run(() => call("DELETE", `/journal/${t.id}`).then(() => true), L("حُذفت", "Deleted")).then(
                      (r) => r && onRemoved(),
                    ),
                )
              }
            >
              <Icon name="trash" size={15} />
              {L("حذف", "Delete")}
            </button>
          )}
          {t.status === "closed" && (
            <Link className="btn-line" href={`/journal/review?trade=${t.id}`}>
              <Icon name="spark" size={15} />
              {L("مراجعة", "Review")}
            </Link>
          )}
          {t.mode !== "demo" && t.status === "open" && (
            <button className="btn-line" onClick={() => setExit(true)}>
              {L("إغلاق كامل أو جزئي", "Close all or part")}
            </button>
          )}
          <button className="btn" onClick={() => setEdit(true)}>
            <Icon name="edit" size={15} />
            {L("تعديل", "Edit")}
          </button>
        </>
      }
    >
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <AssetIcon symbol={t.symbol} size={36} />
        <SideBadge side={t.direction} />
        <Badge tone={tone}>{L(a, e)}</Badge>
        <Badge>{L(...MODE[t.mode])}</Badge>
        {t.timeframe && <span className="chip">{t.timeframe}</span>}
        <span className={`num ms-auto text-xl font-semibold ${signClass(t.net ?? t.rMultiple)}`}>
          {t.net !== undefined ? money(t.net, t.currency, true) : t.rMultiple !== undefined ? `${fmt(t.rMultiple)}R` : ""}
        </span>
      </div>
      <dl className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[
          [L("الدخول", "Entry"), t.entry],
          [L("الوقف", "Stop"), t.stopLoss],
          [L("الهدف", "Target"), t.takeProfit],
          [L("الحجم", "Size"), t.size],
          [L("الخروج", "Exit"), t.exitPrice],
          ["R", t.rMultiple],
          [L("الرسوم", "Fees"), t.fees],
          [L("المخاطرة", "At risk"), t.riskAmount],
        ].map(([k, v]) => (
          <div key={k as string} className="raised p-2">
            <dt className="text-xs text-ink-3">{k}</dt>
            <dd className="num text-sm font-semibold">{v ?? "—"}</dd>
          </div>
        ))}
      </dl>
      {(file(m.snapshotBefore) || file(m.snapshotAfter)) && (
        <div className="mb-4 grid gap-3 sm:grid-cols-2">
          {(
            [
              [m.snapshotBefore, L("قبل", "Before")],
              [m.snapshotAfter, L("بعد", "After")],
            ] as const
          ).map(
            ([id, name]) =>
              file(id) && (
                <figure key={name}>
                  <FileImage id={file(id)!} alt={name} className="aspect-video w-full rounded border border-hair" />
                  <figcaption className="mt-1 text-xs text-ink-3">{name}</figcaption>
                </figure>
              ),
          )}
        </div>
      )}
      <Facts
        rows={[
          [L("سبب الدخول", "Reason for entering"), t.reason],
          [L("ما كان سيلغي الفكرة", "What would have cancelled it"), m.cancelCondition],
          [L("سبب الخروج", "Reason for the exit"), m.exitReason],
          [
            L("الالتزام بالخطة", "Followed the plan"),
            m.followedPlan === undefined ? undefined : m.followedPlan ? L("نعم", "Yes") : L("لا", "No"),
          ],
          [
            L("قواعد الدفتر", "Playbook rules"),
            m.checks
              ? Object.entries(m.checks).map(([id, ok]) => `${ok ? "✓" : "✗"} ${rules.find((r) => r.id === id)?.text ?? id}`)
              : undefined,
          ],
          [L("الحالة وقتها", "How you felt"), t.emotion],
          [L("الأخطاء", "Mistakes"), m.mistakes],
          [L("الدرس", "Lesson"), m.lesson],
          [L("ملاحظات", "Notes"), t.notes],
          [
            L("الإغلاقات", "Exits"),
            m.exits?.map(
              (x) => `${d.full(x.at * 1000)} · ${x.size} @ ${x.price}${x.net !== undefined ? ` · ${money(x.net, t.currency, true)}` : ""}`,
            ),
          ],
        ]}
      />
      <div className="mt-3">
        <LinkChips
          links={[
            ...link("strategy", m.strategyId, t.strategy ?? L("الاستراتيجية", "Strategy"), m.strategyVersion),
            ...link("setup", m.setupId, L("النموذج", "Setup")),
            ...link("scenario", m.scenarioId, L("السيناريو", "Scenario"), m.scenarioVersion),
            ...link("analysis", m.analysisId, L("التحليل", "Analysis"), m.analysisVersion),
          ]}
        />
      </div>
      {!!m.history?.length && (
        <details className="mt-4 border-t border-hair pt-3">
          <summary className="cursor-pointer text-sm font-semibold">
            {L("سجل التغييرات", "Change history")} ({m.history.length})
          </summary>
          <ul className="mt-2 space-y-1.5 text-xs text-ink-2">
            {[...m.history].reverse().map((h, i) => (
              <li key={i}>
                <span className="text-ink-3">{d.full(h.at)}</span> · <span dir="ltr">{h.change}</span> {h.reason && `· ${h.reason}`}
              </li>
            ))}
          </ul>
        </details>
      )}
    </Dialog>
  );
}
function Inner() {
  const { L } = useL();
  const d = useDates();
  const token = useApp((s) => s.token);
  const [mode, setMode] = useState<Mode>("real");
  const [id, setId] = useParam("id");
  const [f, setF] = useState({ symbol: "", status: "", q: "" });
  const [add, setAdd] = useState(false);
  const { busy, run } = useAction();
  const path = `mode=${mode}${f.symbol ? `&symbol=${f.symbol}` : ""}`;
  const q = useApi<{ trades: Trade[]; stats: unknown }>(token ? `/journal?${path}` : null, 30_000);
  const perf = useApi<{ performance: Performance }>(token ? `/performance?${path}` : null);
  const one = useApi<{ trade: Trade }>(id ? `/journal/${id}` : null);
  const p = perf.data?.performance;
  const list = (q.data?.trades ?? []).filter(
    (t) =>
      (!f.status || t.status === f.status) &&
      (!f.q ||
        `${t.symbol} ${t.strategy ?? ""} ${t.reason ?? ""} ${t.notes ?? ""} ${(t.meta.mistakes ?? []).join(" ")}`
          .toLowerCase()
          .includes(f.q.toLowerCase())),
  );
  const done = () => (void q.reload(), void perf.reload());
  return (
    <>
      <PageHead
        icon="journal"
        title={L("سجل التداول", "Trade journal")}
        sub={L(
          "المصدر الواحد لصفقاتك. الأداء والمراجعة والدروس تقرأ من هنا، والتجريبي لا يختلط بالحقيقي.",
          "The single record of your trades. Performance, reviews and lessons read from here; demo never mixes with real.",
        )}
        actions={
          <>
            <button
              className="btn-line"
              disabled={busy || !q.data?.trades.length}
              onClick={() => void run(() => download(`/journal/export.csv?${path}`, `traderworld-${mode}.csv`))}
            >
              <Icon name="download" size={15} />
              CSV
            </button>
            {mode === "demo" ? (
              <Link className="btn" href="/journal/tracker">
                {L("افتح الديمو", "Open demo")}
              </Link>
            ) : (
              <button className="btn" onClick={() => setAdd(true)}>
                <Icon name="plus" size={16} />
                {L("تسجيل صفقة", "Record a trade")}
              </button>
            )}
          </>
        }
      />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <ModeTabs value={mode} onChange={setMode} />
        <div className="w-48">
          <SymbolSelect value={f.symbol} optional onChange={(symbol) => setF({ ...f, symbol })} label={L("الأصل", "Instrument")} />
        </div>
        <select
          className="input w-36"
          value={f.status}
          aria-label={L("الحالة", "Status")}
          onChange={(e) => setF({ ...f, status: e.target.value })}
        >
          <option value="">{L("كل الحالات", "Any status")}</option>
          {(Object.keys(STATUS) as Trade["status"][]).map((s) => (
            <option key={s} value={s}>
              {L(STATUS[s][0], STATUS[s][1])}
            </option>
          ))}
        </select>
        <input
          className="input min-w-[160px] flex-1 sm:max-w-xs"
          value={f.q}
          onChange={(e) => setF({ ...f, q: e.target.value })}
          placeholder={L("بحث في الأسباب والأخطاء", "Search reasons and mistakes")}
          aria-label={L("بحث", "Search")}
        />
      </div>
      {p && p.n > 0 && (
        <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-5">
          <Stat label={L("صفقات مغلقة", "Closed trades")} value={<span className="num">{p.n}</span>} />
          <Stat
            label={L("نسبة النجاح", "Win rate")}
            value={<span className="num">{p.winRate === null ? "—" : `${fmt(p.winRate * 100, 1)}%`}</span>}
            sub={p.smallSample ? L("عينة صغيرة", "Small sample") : undefined}
          />
          <Stat
            label={L("الصافي", "Net")}
            tone={signTone(p.net)}
            value={<span className="num">{money(p.net, q.data?.trades.find((t) => t.currency)?.currency, true)}</span>}
          />
          <Stat label={L("متوسط R", "Average R")} tone={signTone(p.avgR)} value={<span className="num">{fmt(p.avgR)}</span>} />
          <Stat
            label={L("الالتزام بالخطة", "Plan followed")}
            value={<span className="num">{p.planRate === null ? "—" : `${fmt(p.planRate * 100, 0)}%`}</span>}
            sub={`${p.planSample} ${L("صفقة مقيّمة", "trades judged")}`}
          />
        </div>
      )}
      {!!q.error && <Failed error={q.error} retry={() => void q.reload()} />}
      <Card pad={false}>
        {q.loading && !q.data ? (
          <div className="p-4">
            <Loading />
          </div>
        ) : list.length ? (
          <div className="overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  {[
                    L("الأصل", "Instrument"),
                    L("الاتجاه", "Side"),
                    L("الحالة", "Status"),
                    L("الدخول", "Entry"),
                    L("الوقف", "Stop"),
                    L("الخروج", "Exit"),
                    "R",
                    L("الصافي", "Net"),
                    L("الجلسة", "Session"),
                    L("التاريخ", "Date"),
                    "",
                  ].map((h, i) => (
                    <th key={i}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {list.map((t) => (
                  <tr key={t.id} className="cursor-pointer" onClick={() => setId(t.id)}>
                    <td>
                      <button className="flex items-center gap-2 font-semibold" onClick={() => setId(t.id)}>
                        <AssetIcon symbol={t.symbol} size={22} />
                        {t.symbol}
                      </button>
                    </td>
                    <td>
                      <SideBadge side={t.direction} />
                    </td>
                    <td>{L(STATUS[t.status][0], STATUS[t.status][1])}</td>
                    <td className="num">{t.entry}</td>
                    <td className="num">{t.stopLoss}</td>
                    <td className="num">{t.exitPrice ?? "—"}</td>
                    <td className={`num ${signClass(t.rMultiple)}`}>{fmt(t.rMultiple)}</td>
                    <td className={`num ${signClass(t.net)}`}>{money(t.net, t.currency, true)}</td>
                    <td className="text-xs text-ink-2">
                      {L(...(SESSION_WORDS[(t.meta as { session?: string }).session ?? ""] ?? ["—", "—"]))}
                    </td>
                    <td className="whitespace-nowrap text-xs text-ink-2">{d.full(t.openedAt * 1000)}</td>
                    <td>
                      <IconBtn icon="chevron" label={L("فتح", "Open")} onClick={() => setId(t.id)} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty
            icon="journal"
            title={
              q.data?.trades.length ? L("لا نتائج بهذه الفلاتر", "Nothing matches these filters") : L("السجل فارغ", "The journal is empty")
            }
            text={
              mode === "demo"
                ? L("صفقات الديمو تُسجل هنا وحدها عند تنفيذها.", "Demo trades are recorded here by themselves.")
                : L("لا إحصائيات قبل أول صفقة. سجّل صفقة أو جرّب الديمو.", "No statistics before the first trade. Record one, or try demo.")
            }
            action={
              mode !== "demo" && (
                <button className="btn" onClick={() => setAdd(true)}>
                  {L("تسجيل صفقة", "Record a trade")}
                </button>
              )
            }
          />
        )}
      </Card>
      {add && <TradeDialog initial={{ mode }} onClose={() => setAdd(false)} onSaved={done} />}
      {id && one.data?.trade.id === id && (
        <TradeView
          t={one.data.trade}
          onClose={() => setId(undefined)}
          onChange={(t) => (one.setData(() => ({ trade: t })), done())}
          onRemoved={() => (setId(undefined), done())}
        />
      )}
    </>
  );
}
export const JournalView = () => (
  <Private>
    <Inner />
  </Private>
);
