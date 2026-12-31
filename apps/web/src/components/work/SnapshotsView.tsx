"use client";
import { useState } from "react";
import Link from "next/link";
import { api } from "@/lib/api";
import type { RecordData } from "@tradingworld/shared";
import { useParam } from "@/hooks/useParam";
import { useRecords, type Rec } from "@/hooks/useRecords";
import { Icon } from "../Icon";
import { FileImage, UploadButton } from "../ui/files";
import {
  Badge,
  Dialog,
  Empty,
  Field,
  Note,
  PageHead,
  Private,
  Segments,
  TagsInput,
  Tabs,
  useAction,
  useDates,
  useL,
  type Tone,
} from "../ui/kit";
import { RecordDialog, SymbolSelect, TimeframeSelect, type Words } from "../ui/form";
import { Facts, IconBtn, LinkChips, LinksInput, linksField, RecordList, RecordSelect, useRemove, Versions } from "./parts";

type Snap = RecordData<"snapshot">;
const PHASE: Record<Snap["phase"], [string, string, Tone | undefined]> = {
  before: ["قبل", "Before", "gold"],
  after: ["بعد", "After", "up"],
  other: ["أخرى", "Other", undefined],
};
const BIAS: Record<RecordData<"analysis">["bias"], [string, string, Tone | undefined]> = {
  bullish: ["صاعد", "Bullish", "up"],
  bearish: ["هابط", "Bearish", "down"],
  neutral: ["محايد", "Neutral", undefined],
};
function Upload({ q, onClose }: { q: ReturnType<typeof useRecords<"snapshot">>; onClose: () => void }) {
  const { L } = useL();
  const [f, setF] = useState<string>();
  const [symbol, setSymbol] = useState("XAUUSD");
  const [timeframe, setTf] = useState<Snap["timeframe"]>("1h");
  const [phase, setPhase] = useState<Snap["phase"]>("before");
  const [caption, setCaption] = useState("");
  const { busy, run } = useAction();
  return (
    <Dialog
      title={L("إضافة لقطة من جهازك", "Add a snapshot from your device")}
      icon="camera"
      onClose={onClose}
      footer={
        <button
          className="btn"
          disabled={!f || busy}
          onClick={() =>
            void run(
              () =>
                q.save({
                  symbol,
                  timeframe,
                  phase,
                  caption,
                  fileId: f!,
                  source: "upload",
                  barTime: Math.floor(Date.now() / 1000),
                  tags: [],
                  links: [],
                }),
              L("حُفظت اللقطة", "Snapshot saved"),
            ).then((r) => r && onClose())
          }
        >
          {L("حفظ", "Save")}
        </button>
      }
    >
      <div className="space-y-3">
        {f ? (
          <FileImage id={f} alt="" className="aspect-video w-full rounded" />
        ) : (
          <UploadButton accept="image/png,image/jpeg,image/webp" className="btn-line w-full" onDone={(x) => setF(x.id)}>
            <Icon name="upload" size={16} />
            {L("اختر صورة", "Choose an image")}
          </UploadButton>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Field label={L("الأصل", "Instrument")}>
            <SymbolSelect value={symbol} onChange={setSymbol} />
          </Field>
          <Field label={L("الفريم", "Timeframe")}>
            <TimeframeSelect value={timeframe} onChange={setTf} />
          </Field>
        </div>
        <Segments
          label={L("المرحلة", "Phase")}
          value={phase}
          onChange={setPhase}
          items={(Object.keys(PHASE) as Snap["phase"][]).map((id) => ({ id, label: L(PHASE[id][0], PHASE[id][1]) }))}
        />
        <Field label={L("الوصف", "Caption")}>
          <textarea className="input" rows={2} value={caption} onChange={(e) => setCaption(e.target.value)} />
        </Field>
      </div>
    </Dialog>
  );
}
function View({ r, q, onClose }: { r: Rec<"snapshot">; q: ReturnType<typeof useRecords<"snapshot">>; onClose: () => void }) {
  const { L } = useL();
  const d = useDates();
  const [v, setV] = useState({
    phase: r.data.phase,
    caption: r.data.caption,
    tags: r.data.tags,
    links: r.data.links,
    pairId: r.data.pairId,
  });
  const { busy, run } = useAction();
  const pair = q.items.find((x) => x.id === r.data.pairId || x.data.pairId === r.id);
  const fig = (x: Rec<"snapshot">) => (
    <figure key={x.id} className="min-w-0">
      <FileImage id={x.data.fileId} alt={x.data.caption || x.data.symbol} className="w-full rounded border border-hair" />
      <figcaption className="mt-1 text-xs text-ink-2">
        <Badge tone={PHASE[x.data.phase][2]}>{L(PHASE[x.data.phase][0], PHASE[x.data.phase][1])}</Badge> {d.full(x.data.barTime * 1000)}{" "}
        {x.data.price ? `· ${x.data.price}` : ""}
      </figcaption>
    </figure>
  );
  return (
    <Dialog
      title={`${r.data.symbol} · ${r.data.timeframe}`}
      icon="camera"
      wide
      onClose={onClose}
      footer={
        <button
          className="btn"
          disabled={busy}
          onClick={() => void run(() => q.save({ ...r.data, ...v }, r), L("حُفظ", "Saved")).then((x) => x && onClose())}
        >
          {L("حفظ", "Save")}
        </button>
      }
    >
      <div className={pair ? "grid gap-3 md:grid-cols-2" : ""}>
        {(pair ? [r, pair].sort((a, b) => a.data.barTime - b.data.barTime) : [r]).map(fig)}
      </div>
      <Note className="mt-3" icon="lock">
        {L(
          "الصورة وتاريخها وسعرها ومصدرها ثابتة ولا تتغير. تستطيع تعديل الوصف والربط فقط.",
          "The image, its date, price and source are fixed. Only the caption and links can be edited.",
        )}{" "}
        ({r.data.source})
      </Note>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <Field label={L("المرحلة", "Phase")}>
          <select className="input" value={v.phase} onChange={(e) => setV({ ...v, phase: e.target.value as Snap["phase"] })}>
            {(Object.keys(PHASE) as Snap["phase"][]).map((k) => (
              <option key={k} value={k}>
                {L(PHASE[k][0], PHASE[k][1])}
              </option>
            ))}
          </select>
        </Field>
        <Field label={L("قارنها مع", "Compare with")}>
          <select className="input" value={v.pairId ?? ""} onChange={(e) => setV({ ...v, pairId: e.target.value || undefined })}>
            <option value="">—</option>
            {q.items
              .filter((x) => x.id !== r.id && x.data.symbol === r.data.symbol)
              .map((x) => (
                <option key={x.id} value={x.id}>
                  {d.full(x.data.barTime * 1000)} · {x.data.timeframe} · {x.data.caption.slice(0, 40)}
                </option>
              ))}
          </select>
        </Field>
        <Field label={L("الوصف", "Caption")} className="sm:col-span-2">
          <textarea className="input" rows={2} value={v.caption} onChange={(e) => setV({ ...v, caption: e.target.value })} />
        </Field>
        <div>
          <span className="label">{L("الوسوم", "Tags")}</span>
          <TagsInput value={v.tags} onChange={(tags) => setV({ ...v, tags })} />
        </div>
        <div>
          <span className="label">{L("مرتبطة بـ", "Linked to")}</span>
          <LinksInput value={v.links} onChange={(links) => setV({ ...v, links })} />
        </div>
      </div>
    </Dialog>
  );
}
function Analyses() {
  const { L } = useL();
  const d = useDates();
  const q = useRecords("analysis");
  const [id, setId] = useParam("id");
  const [edit, setEdit] = useState<Rec<"analysis">>();
  const [hist, setHist] = useState<Rec<"analysis">>();
  const [now, setNow] = useState<{ id: string; price: number }>();
  const { run } = useAction();
  const remove = useRemove("analysis", q);
  const cur = q.items.find((r) => r.id === id);
  return (
    <>
      <RecordList
        q={q}
        find={(x) => `${x.title} ${x.symbol} ${x.summary}`}
        empty={
          <Empty
            icon="analysis"
            title={L("لا تحليلات محفوظة", "No saved analyses")}
            text={L(
              "افتح الشارت واضغط «حفظ التحليل» ليُحفظ برسوماته ومستوياته وسعر لحظته.",
              "Open the chart and press Save analysis: it is kept with its drawings, levels and the price at that moment.",
            )}
            action={
              <Link className="btn" href="/chart">
                {L("افتح مركز التحليل", "Open the chart")}
              </Link>
            }
          />
        }
        render={(r) => (
          <article className="card flex h-full flex-col p-4">
            <div className="flex items-center gap-1.5">
              <Badge tone={BIAS[r.data.bias][2]}>{L(BIAS[r.data.bias][0], BIAS[r.data.bias][1])}</Badge>
              <span className="chip">
                {r.data.symbol} {r.data.timeframe}
              </span>
              <span className="chip">v{r.version}</span>
            </div>
            <button className="mt-2 text-start font-semibold hover:text-accent-ink" onClick={() => setId(r.id)}>
              {r.data.title}
            </button>
            <p className="mt-1 line-clamp-3 flex-1 text-sm text-ink-2">{r.data.summary}</p>
            <p className="mt-2 text-xs text-ink-3">
              {d.full(r.createdAt)} {r.data.price ? `· ${r.data.price}` : ""}
            </p>
            <div className="mt-2 flex justify-end gap-1.5">
              <IconBtn icon="edit" label={L("تعديل", "Edit")} onClick={() => setEdit(r)} />
              <IconBtn icon="history" label={L("الإصدارات", "Versions")} onClick={() => setHist(r)} />
              <IconBtn icon="trash" label={L("حذف", "Delete")} onClick={() => void remove(r)} />
            </div>
          </article>
        )}
      />
      {cur && !edit && !hist && (
        <Dialog
          title={cur.data.title}
          icon="analysis"
          wide
          onClose={() => setId(undefined)}
          footer={
            <>
              <button
                className="btn-ghost"
                onClick={() =>
                  void run(() => api.candles(cur.data.symbol, cur.data.timeframe, 2)).then(
                    (b) => b?.candles.at(-1) && setNow({ id: cur.id, price: b.candles.at(-1)!.close }),
                  )
                }
              >
                {L("قارن مع السعر الآن", "Compare with price now")}
              </button>
              <Link className="btn" href={`/chart?symbol=${cur.data.symbol}&tf=${cur.data.timeframe}&analysis=${cur.id}`}>
                {L("افتح على الشارت", "Open on the chart")}
              </Link>
            </>
          }
        >
          {now?.id === cur.id && cur.data.price && (
            <Note className="mb-3">
              {L("السعر عند التحليل", "Price then")} <span className="num">{cur.data.price}</span>، {L("والآن", "now")}{" "}
              <span className="num">{now.price}</span> (
              <span className="num">{(((now.price - cur.data.price) / cur.data.price) * 100).toFixed(2)}%</span>)
            </Note>
          )}
          <Facts
            rows={[
              [L("الملخص", "Summary"), cur.data.summary],
              [L("السيناريو الأساسي", "Primary case"), cur.data.primary],
              [L("السيناريو البديل", "Alternative"), cur.data.alternative],
              [L("ما يلغيه", "What cancels it"), cur.data.cancel],
              [L("المستويات", "Levels"), cur.data.levels.map((l) => `${l.label}: ${l.price}`)],
              [L("المناطق", "Zones"), cur.data.zones.map((z) => `${z.label}: ${z.bottom} – ${z.top}`)],
              [L("الرسومات المحفوظة", "Saved drawings"), cur.data.drawings.length ? String(cur.data.drawings.length) : undefined],
              [L("المراجعة", "Review"), cur.data.review],
              [L("المصدر والمحرك", "Source and engine"), [cur.data.source, cur.data.engineVersion].filter(Boolean).join(" · ")],
            ]}
          />
          <div className="mt-3">
            <LinkChips links={cur.data.links} />
          </div>
        </Dialog>
      )}
      {edit && (
        <RecordDialog
          kind="analysis"
          title={L("تعديل التحليل", "Edit analysis")}
          defs={[
            { name: "title", label: ["العنوان", "Title"], type: "text" },
            {
              name: "bias",
              label: ["الانحياز", "Bias"],
              type: "select",
              half: true,
              options: Object.entries(BIAS).map(([k, w]) => [k, w[0], w[1]] as [string, ...Words]),
            },
            {
              name: "strategyId",
              label: ["الاستراتيجية", "Strategy"],
              type: "custom",
              half: true,
              render: (v, set) => <RecordSelect kind="strategy" value={v as string} onChange={set} />,
            },
            { name: "summary", label: ["الملخص", "Summary"], type: "area" },
            { name: "primary", label: ["السيناريو الأساسي", "Primary case"], type: "area" },
            { name: "alternative", label: ["السيناريو البديل", "Alternative"], type: "area" },
            { name: "cancel", label: ["ما يلغيه", "What cancels it"], type: "area" },
            { name: "review", label: ["المراجعة بعد الحركة", "Review after the move"], type: "area" },
            linksField,
          ]}
          initial={{}}
          record={edit}
          save={q.save}
          onClose={() => setEdit(undefined)}
        />
      )}
      {hist && <Versions kind="analysis" record={hist} save={q.save} onClose={() => setHist(undefined)} />}
    </>
  );
}
function Inner() {
  const { L } = useL();
  const d = useDates();
  const q = useRecords("snapshot");
  const [tab, setTab] = useParam("tab");
  const [id, setId] = useParam("id");
  const [up, setUp] = useState(false);
  const [phase, setPhase] = useState("all");
  const remove = useRemove("snapshot", q);
  const cur = tab !== "analysis" ? q.items.find((r) => r.id === id) : undefined;
  return (
    <>
      <PageHead
        icon="camera"
        title={L("لقطات الشارت", "Chart snapshots")}
        sub={L(
          "قبل وبعد، بتاريخ وسعر ومصدر لا يتغيران بعد الحفظ.",
          "Before and after, with a date, price and source that never change once saved.",
        )}
        actions={
          <>
            <button className="btn-line" onClick={() => setUp(true)}>
              <Icon name="upload" size={15} />
              {L("من جهازك", "From your device")}
            </button>
            <Link className="btn" href="/chart">
              <Icon name="camera" size={15} />
              {L("التقط من الشارت", "Take one on the chart")}
            </Link>
          </>
        }
      />
      <Tabs
        value={tab === "analysis" ? "analysis" : "snaps"}
        onChange={(t) => setTab(t === "analysis" ? "analysis" : undefined)}
        items={[
          { id: "snaps", label: L("اللقطات", "Snapshots"), icon: "camera", count: q.items.length },
          { id: "analysis", label: L("التحليلات المحفوظة", "Saved analyses"), icon: "analysis" },
        ]}
      />
      {tab === "analysis" ? (
        <Analyses />
      ) : (
        <RecordList
          q={q}
          find={(x) => `${x.symbol} ${x.caption} ${x.tags.join(" ")}`}
          filter={(r) => phase === "all" || r.data.phase === phase}
          toolbar={
            <Segments
              label={L("المرحلة", "Phase")}
              value={phase}
              onChange={setPhase}
              items={[{ id: "all", label: L("الكل", "All") }, ...Object.entries(PHASE).map(([k, w]) => ({ id: k, label: L(w[0], w[1]) }))]}
            />
          }
          empty={
            <Empty
              icon="camera"
              title={L("لا لقطات بعد", "No snapshots yet")}
              text={L(
                "التقط الشارت قبل الدخول وبعد الخروج لتراجع قرارك كما كان.",
                "Take the chart before you enter and after you exit, to review the decision as it was.",
              )}
            />
          }
          render={(r) => (
            <article className="card overflow-hidden">
              <FileImage
                id={r.data.fileId}
                alt={r.data.caption || r.data.symbol}
                className="aspect-video w-full"
                onClick={() => setId(r.id)}
              />
              <div className="p-3">
                <div className="flex items-center gap-1.5">
                  <Badge tone={PHASE[r.data.phase][2]}>{L(PHASE[r.data.phase][0], PHASE[r.data.phase][1])}</Badge>
                  <span className="chip">
                    {r.data.symbol} {r.data.timeframe}
                  </span>
                  <span className="ms-auto">
                    <IconBtn icon="trash" label={L("حذف", "Delete")} onClick={() => void remove(r)} />
                  </span>
                </div>
                <p className="mt-1.5 line-clamp-2 text-sm">{r.data.caption}</p>
                <p className="mt-1 text-xs text-ink-3">
                  {d.full(r.data.barTime * 1000)} {r.data.price ? `· ${r.data.price}` : ""}
                </p>
              </div>
            </article>
          )}
        />
      )}
      {cur && <View key={cur.version} r={cur} q={q} onClose={() => setId(undefined)} />}
      {up && <Upload q={q} onClose={() => setUp(false)} />}
    </>
  );
}
export const SnapshotsView = () => (
  <Private>
    <Inner />
  </Private>
);
