"use client";
import { useState } from "react";
import Link from "next/link";
import { call } from "@/lib/client";
import { useApi } from "@/hooks/useApi";
import { useApp } from "@/store/useApp";
import { Icon } from "./Icon";
import { NotificationInbox } from "./NotificationInbox";
import { AssetIcon } from "./ui/AssetIcon";
import { Badge, Bar, Card, Empty, Field, Loading, NumInput, PageHead, Private, Segments, toast, useAction, useDates, useL } from "./ui/kit";
import { SymbolSelect } from "./ui/form";
import { IconBtn } from "./work/parts";

export interface AlertRow {
  id: string;
  symbol: string;
  kind: "price_above" | "price_below" | "zone_enter";
  price?: number;
  zoneTop?: number;
  zoneBottom?: number;
  note?: string;
  active: boolean;
  createdAt: number;
  triggeredAt?: number;
}
export function AlertForm({ symbol: fixed, price: p0, onDone }: { symbol?: string; price?: number; onDone?: () => void }) {
  const { L } = useL();
  const app = useApp();
  const [symbol, setSymbol] = useState(fixed ?? app.symbol);
  const [kind, setKind] = useState<"price_above" | "price_below">("price_above");
  const [price, setPrice] = useState<number | undefined>(p0);
  const [note, setNote] = useState("");
  const { busy, run } = useAction();
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        void run(() => call<{ duplicate?: boolean }>("POST", "/alerts", { symbol, kind, price, note: note || undefined })).then((r) => {
          if (!r) return;
          toast(
            r.duplicate
              ? L("هذا التنبيه موجود، ولم يُكرَّر", "That alert already exists, so it wasn't repeated")
              : L("أُضيف التنبيه", "Alert added"),
            r.duplicate ? "warn" : "up",
          );
          setPrice(undefined);
          setNote("");
          onDone?.();
        });
      }}
    >
      {!fixed && (
        <Field label={L("الأصل", "Instrument")}>
          <SymbolSelect value={symbol} onChange={setSymbol} />
        </Field>
      )}
      <Segments
        label={L("الشرط", "Condition")}
        value={kind}
        onChange={setKind}
        items={[
          { id: "price_above", label: L("السعر يتجاوز", "Rises above") },
          { id: "price_below", label: L("السعر ينزل تحت", "Falls below") },
        ]}
      />
      <Field label={L("السعر", "Price")}>
        <NumInput value={price} onChange={setPrice} min={0} />
      </Field>
      <Field label={L("ملاحظة", "Note")}>
        <input className="input" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} />
      </Field>
      <button className="btn w-full" disabled={busy || !price}>
        <Icon name="bell" size={16} />
        {L("إضافة التنبيه", "Add alert")}
      </button>
    </form>
  );
}
function Inner() {
  const { L } = useL();
  const d = useDates();
  const token = useApp((s) => s.token);
  const [tab, setTab] = useState<"active" | "fired">("active");
  const q = useApi<{ alerts: AlertRow[]; limit: number }>(token ? "/alerts" : null, 20_000);
  const { run } = useAction();
  const all = q.data?.alerts ?? [];
  const active = all.filter((a) => a.active);
  const list = tab === "active" ? active : all.filter((a) => !a.active);
  const act = (f: () => Promise<unknown>) => void run(f).then(() => q.reload());
  return (
    <>
      <PageHead
        icon="bell"
        title={L("التنبيهات", "Alerts")}
        sub={L(
          "محرك واحد على الخادم لكل تنبيهاتك. كل حدث يُسجل ويصلك مرة واحدة، حتى والصفحة مغلقة.",
          "One engine on the server for every alert. Each event is recorded and sent once, even with the page closed.",
        )}
        actions={
          <Link className="btn-line" href="/settings#notifications">
            {L("قنوات الإشعار", "Channels")}
          </Link>
        }
      />
      <div className="grid gap-4 lg:grid-cols-[320px_1fr]">
        <Card title={L("تنبيه جديد", "New alert")} icon="plus">
          <AlertForm onDone={() => void q.reload()} />
          {q.data && (
            <div className="mt-4 border-t border-hair pt-3">
              <p className="mb-1 flex justify-between text-xs text-ink-2">
                <span>{L("المفعّلة من حد باقتك", "Active, of your plan's limit")}</span>
                <span className="num">
                  {active.length}/{q.data.limit}
                </span>
              </p>
              <Bar value={(active.length / q.data.limit) * 100} />
            </div>
          )}
        </Card>
        <div className="space-y-4">
          <Card
            pad={false}
            title={L("تنبيهاتي", "My alerts")}
            icon="bell"
            actions={
              <Segments
                label={L("الحالة", "State")}
                value={tab}
                onChange={setTab}
                items={[
                  { id: "active", label: `${L("مفعّلة", "Active")} ${active.length}` },
                  { id: "fired", label: `${L("متوقفة", "Stopped")} ${all.length - active.length}` },
                ]}
              />
            }
          >
            {!q.data ? (
              <div className="p-4">
                <Loading rows={2} />
              </div>
            ) : list.length ? (
              <ul className="divide-y divide-hair">
                {list.map((a) => (
                  <li key={a.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                    <AssetIcon symbol={a.symbol} size={30} />
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold">
                        {a.symbol}{" "}
                        <span className="font-normal text-ink-2">
                          {a.kind === "price_above"
                            ? L("يتجاوز", "above")
                            : a.kind === "price_below"
                              ? L("تحت", "below")
                              : L("يدخل المنطقة", "enters the zone")}
                        </span>{" "}
                        <span className="num">{a.price ?? `${a.zoneBottom} – ${a.zoneTop}`}</span>
                      </span>
                      <span className="text-xs text-ink-3">
                        {a.note && `${a.note} · `}
                        {a.triggeredAt
                          ? `${L("انطلق", "Fired")} ${d.full(a.triggeredAt)}`
                          : `${L("أُنشئ", "Created")} ${d.full(a.createdAt)}`}
                      </span>
                    </span>
                    {a.active ? (
                      <Badge tone="up">{L("مفعّل", "Active")}</Badge>
                    ) : a.triggeredAt ? (
                      <Badge tone="gold">{L("انطلق", "Fired")}</Badge>
                    ) : (
                      <Badge>{L("موقوف", "Off")}</Badge>
                    )}
                    <IconBtn
                      icon={a.active ? "pause" : "play"}
                      label={a.active ? L("إيقاف", "Turn off") : L("إعادة التفعيل", "Turn on again")}
                      onClick={() => act(() => call("PATCH", `/alerts/${a.id}`, { active: !a.active }))}
                    />
                    <Link className="btn-icon" href={`/chart?symbol=${a.symbol}`} aria-label={L("افتح الشارت", "Open chart")}>
                      <Icon name="analysis" size={16} />
                    </Link>
                    <IconBtn icon="trash" label={L("حذف", "Delete")} onClick={() => act(() => call("DELETE", `/alerts/${a.id}`))} />
                  </li>
                ))}
              </ul>
            ) : (
              <Empty icon="bell" title={tab === "active" ? L("لا تنبيهات مفعّلة", "No active alerts") : L("لا شيء هنا", "Nothing here")} />
            )}
          </Card>
          <NotificationInbox refreshKey={all.length} />
        </div>
      </div>
    </>
  );
}
export const AlertsView = () => (
  <Private>
    <Inner />
  </Private>
);
