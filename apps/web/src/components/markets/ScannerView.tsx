"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { DEFAULT_INSTRUMENTS, TIMEFRAMES, findInstrument, type StrategyRules, type Timeframe } from "@tradingworld/shared";
import { call } from "@/lib/client";
import { useParam } from "@/hooks/useParam";
import { useRecords } from "@/hooks/useRecords";
import { useApp } from "@/store/useApp";
import { Icon } from "../Icon";
import { AssetIcon } from "../ui/AssetIcon";
import { Badge, Card, Checks, Dialog, Empty, Field, Loading, NumInput, PageHead, Switch, useAction, useDates, useL } from "../ui/kit";
import { IconBtn, RecordSelect } from "../work/parts";
import { CheckRows, DEFAULT_RULES, RuleBuilder, type CheckSheet } from "../work/RuleBuilder";
import { FeedBadge } from "./MarketsView";

interface Row extends CheckSheet {
  id: string;
  symbol: string;
  timeframe: Timeframe;
  time: number;
  price: number;
  feed: { provider: string; state: string };
}
interface Result {
  rows: Row[];
  missing: { symbol: string; timeframe: string; reason: string }[];
  scanned: number;
  generatedAt: number;
}
export function ScannerView() {
  const { L } = useL();
  const d = useDates();
  const token = useApp((s) => s.token);
  const [strategy, setStrategy] = useParam("strategy");
  const [scanId, setScanId] = useParam("id");
  const strategies = useRecords("strategy");
  const scans = useRecords("scan");
  const [rules, setRules] = useState<StrategyRules>(DEFAULT_RULES);
  const [symbols, setSymbols] = useState<string[]>([]);
  const [tfs, setTfs] = useState<Timeframe[]>(["15m", "1h"]);
  const [min, setMin] = useState<number | undefined>(1);
  const [watch, setWatch] = useState(false);
  const [name, setName] = useState<string>();
  const [res, setRes] = useState<Result>();
  const [open, setOpen] = useState<string>();
  const { busy, run } = useAction();
  const st = strategies.items.find((s) => s.id === strategy);
  const sc = scans.items.find((s) => s.id === scanId);
  useEffect(() => {
    if (st?.data.rules) setRules(st.data.rules);
  }, [st?.id, st?.version]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!sc) return;
    setRules(sc.data.rules);
    setSymbols(sc.data.symbols);
    setTfs(sc.data.timeframes);
    setMin(sc.data.minMatch);
    setWatch(sc.data.watch);
  }, [sc?.id, sc?.version]); // eslint-disable-line react-hooks/exhaustive-deps
  const scan = () =>
    void run(() => call<Result>("POST", "/scanner", { symbols, timeframes: tfs, rules, minMatch: min ?? 1 })).then((r) => r && setRes(r));
  const save = () =>
    void run(
      () =>
        scans.save(
          {
            name: name!.trim(),
            symbols,
            timeframes: tfs,
            rules,
            minMatch: min ?? 1,
            watch,
            strategyId: st?.id,
            strategyVersion: st?.version,
          },
          sc && sc.data.name === name!.trim() ? sc : undefined,
        ),
      L("حُفظ البحث", "Scan saved"),
    ).then((r) => {
      if (r) {
        setScanId(r.id);
        setName(undefined);
      }
    });
  const full = res?.rows.filter((r) => r.pass).length ?? 0;
  return (
    <>
      <PageHead
        icon="search"
        title={L("فاحص الأسواق", "Market scanner")}
        sub={L(
          "اختر الشروط، ويعرض الفاحص أين تحققت ولماذا وما الناقص. كل شرط يُحكم عليه على شمعة مغلقة.",
          "Choose conditions; the scanner shows where they hold, why, and what is missing. Every condition is judged on closed bars.",
        )}
      />
      <div className="grid gap-4 xl:grid-cols-[420px_1fr]">
        <div className="space-y-4">
          <Card title={L("الفلاتر", "Filters")} icon="filter">
            <div className="space-y-4">
              {token && (
                <Field label={L("ابدأ من استراتيجية", "Start from a strategy")}>
                  <RecordSelect kind="strategy" value={strategy} onChange={(v) => setStrategy(v)} />
                </Field>
              )}
              <div>
                <span className="label">{L("الأصول (بلا اختيار = الكل)", "Instruments (none = all)")}</span>
                <Checks
                  options={DEFAULT_INSTRUMENTS.map((i) => ({ id: i.symbol, label: i.symbol }))}
                  value={symbols}
                  onChange={setSymbols}
                />
              </div>
              <div>
                <span className="label">{L("الفريمات (حتى 4)", "Timeframes (up to 4)")}</span>
                <Checks
                  options={TIMEFRAMES.map((t) => ({ id: t, label: t }))}
                  value={tfs}
                  onChange={(v) => v.length && v.length <= 4 && setTfs(v as Timeframe[])}
                />
              </div>
              <RuleBuilder value={rules} onChange={setRules} exits={false} />
              <Field label={L("اعرض ما تحقق منه على الأقل (عدد الشروط)", "Show rows with at least this many conditions")}>
                <NumInput value={min} onChange={setMin} min={1} max={12} />
              </Field>
              <div className="flex gap-2">
                <button className="btn flex-1" disabled={busy} onClick={scan}>
                  <Icon name="search" size={16} />
                  {busy ? L("يفحص…", "Scanning…") : L("افحص الآن", "Scan now")}
                </button>
                {token && (
                  <button className="btn-line" onClick={() => setName(sc?.data.name ?? "")}>
                    {L("حفظ البحث", "Save scan")}
                  </button>
                )}
              </div>
            </div>
          </Card>
          {scans.items.length > 0 && (
            <Card title={L("بحوثي المحفوظة", "Saved scans")} icon="bookmark">
              <ul className="space-y-1.5">
                {scans.items.map((s) => (
                  <li key={s.id} className="flex items-center gap-2">
                    <button
                      className={`btn-ghost min-w-0 flex-1 !justify-start ${s.id === scanId ? "sel" : ""}`}
                      onClick={() => setScanId(s.id)}
                    >
                      <span className="truncate">{s.data.name}</span>
                      {s.data.watch && <Icon name="bell" size={13} />}
                    </button>
                    <IconBtn icon="trash" label={L("حذف", "Delete")} onClick={() => void run(() => scans.remove(s.id))} />
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
        <Card
          title={L("النتائج", "Results")}
          icon="target"
          pad={false}
          actions={res && <span className="text-xs text-ink-3">{d.time(res.generatedAt)}</span>}
        >
          {busy && !res ? (
            <div className="p-4">
              <Loading rows={4} />
            </div>
          ) : !res ? (
            <Empty
              icon="search"
              title={L("لم يُجرَ فحص بعد", "Nothing scanned yet")}
              text={L("اضبط الشروط ثم اضغط «افحص الآن».", "Set the conditions and press Scan now.")}
            />
          ) : !res.rows.length ? (
            <Empty
              icon="search"
              title={L("لا مطابقات الآن", "No matches now")}
              text={L(
                `فُحص ${res.scanned} سوقًا وفريمًا. جرّب شروطًا أقل.`,
                `${res.scanned} market and timeframe pairs checked. Try fewer conditions.`,
              )}
            />
          ) : (
            <>
              <p className="px-4 pb-2 text-sm text-ink-2">
                {L(`${full} مطابقة كاملة من ${res.rows.length} نتيجة`, `${full} full matches of ${res.rows.length} rows`)}
              </p>
              <ul className="divide-y divide-hair border-t border-hair">
                {res.rows.map((r) => (
                  <li key={r.id}>
                    <button
                      className="flex w-full flex-wrap items-center gap-3 px-4 py-3 text-start hover:bg-hover"
                      aria-expanded={open === r.id}
                      onClick={() => setOpen(open === r.id ? undefined : r.id)}
                    >
                      <AssetIcon symbol={r.symbol} size={32} />
                      <span className="min-w-[90px]">
                        <span className="block font-semibold">{r.symbol}</span>
                        <span className="num text-xs text-ink-3">
                          {r.timeframe} · {r.price.toFixed(findInstrument(r.symbol)?.pricePrecision ?? 2)}
                        </span>
                      </span>
                      <Badge tone={r.dir === 1 ? "up" : "down"}>{r.dir === 1 ? L("شراء", "Long") : L("بيع", "Short")}</Badge>
                      <span className="flex items-center gap-1" aria-label={`${r.met}/${r.total}`}>
                        {Array.from({ length: r.total }, (_, i) => (
                          <span key={i} className={`h-2 w-4 rounded-sm ${i < r.met ? "bg-accent" : "bg-hair"}`} />
                        ))}
                        <span className="num ms-1 text-xs">
                          {r.met}/{r.total}
                        </span>
                      </span>
                      {r.pass && <Badge tone="gold">{L("مطابقة كاملة", "Full match")}</Badge>}
                      <Icon name="down" size={15} className={`ms-auto transition-transform ${open === r.id ? "rotate-180" : ""}`} />
                    </button>
                    {open === r.id && (
                      <div className="matte mx-4 mb-3 p-3">
                        <CheckRows r={r} />
                        <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-hair pt-2">
                          <FeedBadge {...r.feed} />
                          <span className="text-xs text-ink-3">{d.full(r.time * 1000)}</span>
                          <Link className="btn-line ms-auto" href={`/chart?symbol=${r.symbol}&tf=${r.timeframe}`}>
                            {L("افتح الشارت", "Open chart")}
                          </Link>
                        </div>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
              {res.missing.length > 0 && (
                <p className="border-t border-hair px-4 py-3 text-xs text-warn-ink">
                  {L("بلا بيانات كافية", "Not enough data")}: {res.missing.map((m) => `${m.symbol} ${m.timeframe}`).join(" · ")}
                </p>
              )}
            </>
          )}
        </Card>
      </div>
      {name !== undefined && (
        <Dialog
          title={L("حفظ البحث", "Save scan")}
          icon="bookmark"
          onClose={() => setName(undefined)}
          footer={
            <button className="btn" disabled={busy || !name.trim()} onClick={save}>
              {L("حفظ", "Save")}
            </button>
          }
        >
          <Field label={L("الاسم", "Name")}>
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          <div className="mt-3">
            <Switch
              on={watch}
              onChange={setWatch}
              label={L("راقب هذا البحث", "Watch this scan")}
              hint={L("يصلك إشعار عند تطابق كامل جديد، مرة واحدة لكل حدث.", "You are notified of a new full match, once per event.")}
            />
          </div>
        </Dialog>
      )}
    </>
  );
}
