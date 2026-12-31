"use client";
import { useEffect, useState, type RefObject } from "react";
import Link from "next/link";
import type { AnalysisResult } from "@tradingworld/analysis-engine";
import type { Drawing } from "@tradingworld/shared";
import { saveBlob, upload } from "@/lib/client";
import { useApi } from "@/hooks/useApi";
import { blank, saveRecord, type Rec } from "@/hooks/useRecords";
import { Dialog, Empty, Field, Loading, Note, Segments, useAction, useL } from "../ui/kit";
import { Fields } from "../ui/form";
import { AlertForm } from "../AlertsView";
import { OrderTicket, type TicketStart } from "../journal/DemoView";
import type { DemoAcc } from "../journal/trades";
import type { ChartHandle } from "./TradingChart";

export interface ChartNow {
  symbol: string;
  frame: string;
  source: string;
  price?: number;
  barTime?: number;
  drawings: Drawing[];
  analysis?: AnalysisResult;
  chart: RefObject<ChartHandle | null>;
}
type Phase = "before" | "after" | "other";
async function shoot(now: ChartNow, phase: Phase, caption: string, links: { type: "analysis"; id: string }[] = []) {
  const blob = await now.chart.current?.capture();
  if (!blob) throw new Error("NO_IMAGE");
  const f = await upload(blob, `${now.symbol}-${now.frame}.png`);
  return saveRecord(
    "snapshot",
    blank("snapshot", {
      symbol: now.symbol,
      timeframe: now.frame,
      source: now.source || "—",
      barTime: now.barTime ?? Math.floor(Date.now() / 1000),
      price: now.price,
      fileId: f.id,
      phase,
      caption,
      links,
    }),
  );
}
/** the picture about to be saved */
function Preview({ now }: { now: ChartNow }) {
  const [src, setSrc] = useState<string>();
  useEffect(() => {
    let url: string | undefined;
    void now.chart.current?.capture().then((b) => {
      if (b) setSrc((url = URL.createObjectURL(b)));
    });
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
    // the picture is taken once, when the dialog opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element -- a picture made in the browser (blob URL)
    <img src={src} alt={`${now.symbol} ${now.frame}`} className="mb-3 w-full rounded-lg border border-hair" />
  ) : (
    <Loading rows={2} />
  );
}
export function SnapshotDialog({ now, signedIn, onClose }: { now: ChartNow; signedIn: boolean; onClose: () => void }) {
  const { L } = useL();
  const [phase, setPhase] = useState<Phase>("before");
  const [caption, setCaption] = useState("");
  const { busy, run } = useAction();
  return (
    <Dialog
      wide
      icon="camera"
      title={L("لقطة للشارت", "Chart snapshot")}
      onClose={onClose}
      footer={
        <>
          <button
            className="btn-line"
            onClick={() => void now.chart.current?.capture().then((b) => b && saveBlob(b, `${now.symbol}-${now.frame}.png`))}
          >
            {L("تنزيل الصورة", "Download image")}
          </button>
          {signedIn && (
            <button
              className="btn"
              disabled={busy}
              onClick={() => void run(() => shoot(now, phase, caption), L("حُفظت اللقطة", "Snapshot saved")).then((r) => r && onClose())}
            >
              {L("حفظ في لقطاتي", "Save to my snapshots")}
            </button>
          )}
        </>
      }
    >
      <Preview now={now} />
      {signedIn && (
        <div className="space-y-3">
          <Segments
            label={L("المرحلة", "Phase")}
            value={phase}
            onChange={setPhase}
            items={[
              { id: "before", label: L("قبل", "Before") },
              { id: "after", label: L("بعد", "After") },
              { id: "other", label: L("أخرى", "Other") },
            ]}
          />
          <Field label={L("تعليق", "Caption")}>
            <input className="input" value={caption} maxLength={2000} onChange={(e) => setCaption(e.target.value)} />
          </Field>
        </div>
      )}
    </Dialog>
  );
}
export function SaveAnalysisDialog({
  now,
  onClose,
  onSaved,
}: {
  now: ChartNow;
  onClose: () => void;
  onSaved: (r: Rec<"analysis">) => void;
}) {
  const { L } = useL();
  const [d, setD] = useState<Record<string, unknown>>({
    title: `${now.symbol} ${now.frame}`,
    bias: now.analysis ? now.analysis.base.bias : "neutral",
    summary: "",
    primary: "",
    alternative: "",
    cancel: "",
  });
  const [shot, setShot] = useState(true);
  const { busy, run } = useAction();
  const save = async () => {
    const zones = (now.analysis?.zones ?? []).filter((z) => z.status !== "INVALIDATED");
    const r = await saveRecord(
      "analysis",
      blank("analysis", {
        ...(d as { title: string }),
        symbol: now.symbol,
        timeframe: now.frame,
        source: now.source,
        price: now.price,
        levels: now.drawings
          .filter((x) => x.kind === "hline")
          .map((x) => ({ price: x.points[0]!.price, label: L("خط أفقي", "Horizontal line") })),
        zones: zones.map((z) => ({ top: z.top, bottom: z.bottom, direction: z.direction, label: L(z.nameAr, z.name), score: z.score })),
        drawings: now.drawings.map((x) => ({ kind: x.kind, points: x.points, text: x.text })),
        engineVersion: now.analysis?.engineVersion,
      }),
    );
    if (shot) await shoot(now, "before", r.data.title, [{ type: "analysis", id: r.id }]);
    return r;
  };
  return (
    <Dialog
      wide
      icon="bookmark"
      title={L("حفظ التحليل", "Save analysis")}
      onClose={onClose}
      footer={
        <button
          className="btn"
          disabled={busy || !String(d.title).trim()}
          onClick={() =>
            void run(save, L("حُفظ التحليل", "Analysis saved")).then((r) => {
              if (!r) return;
              onSaved(r);
              onClose();
            })
          }
        >
          {L("حفظ", "Save")}
        </button>
      }
    >
      <Fields
        defs={[
          { name: "title", label: ["العنوان", "Title"], type: "text" },
          {
            name: "bias",
            label: ["الاتجاه", "Bias"],
            type: "select",
            options: [
              ["bullish", "صاعد", "Bullish"],
              ["bearish", "هابط", "Bearish"],
              ["neutral", "محايد", "Neutral"],
            ],
          },
          { name: "primary", label: ["السيناريو الأساسي", "Primary scenario"], type: "area" },
          { name: "alternative", label: ["السيناريو البديل", "Alternative scenario"], type: "area" },
          { name: "cancel", label: ["يُلغى التحليل إذا", "Cancelled if"], type: "text" },
          { name: "summary", label: ["ملاحظات", "Notes"], type: "area" },
        ]}
        data={d}
        onChange={setD}
      />
      <label className="mt-3 flex items-center gap-2 text-sm">
        <input type="checkbox" checked={shot} onChange={() => setShot(!shot)} />
        {L("إرفاق صورة الشارت (قبل)", "Attach the chart image (before)")}
      </label>
      <Note className="mt-3">
        {L("يُحفظ مع التحليل", "Saved with it")}: {now.symbol} · {now.frame} · {now.drawings.length} {L("رسمة", "drawings")} ·{" "}
        {now.price ?? "—"}
      </Note>
    </Dialog>
  );
}
export function AlertDialog({ symbol, price, onClose }: { symbol: string; price?: number; onClose: () => void }) {
  const { L } = useL();
  return (
    <Dialog icon="bell" title={L("تنبيه عند مستوى", "Alert at a level")} onClose={onClose}>
      <AlertForm symbol={symbol} price={price} onDone={onClose} />
    </Dialog>
  );
}
export function DemoDialog({ start, onClose }: { start: TicketStart; onClose: () => void }) {
  const { L } = useL();
  const q = useApi<{ accounts: DemoAcc[] }>("/demo/accounts");
  const [id, setId] = useState<string>();
  const list = q.data?.accounts ?? [];
  const acc = list.find((a) => a.id === id) ?? list[0];
  return (
    <Dialog icon="monitor" title={L("صفقة تجريبية", "Demo trade")} onClose={onClose}>
      {!q.data ? (
        <Loading rows={2} />
      ) : !acc ? (
        <Empty
          icon="monitor"
          title={L("لا حساب تجريبي بعد", "No demo account yet")}
          action={
            <Link className="btn" href="/journal/tracker">
              {L("إنشاء حساب ديمو", "Create a demo account")}
            </Link>
          }
        />
      ) : (
        <>
          {list.length > 1 && (
            <Field label={L("الحساب", "Account")} className="mb-3">
              <select className="input" value={acc.id} onChange={(e) => setId(e.target.value)}>
                {list.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </Field>
          )}
          <OrderTicket acc={acc} start={start} onDone={onClose} />
        </>
      )}
    </Dialog>
  );
}
