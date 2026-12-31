"use client";
import { useEffect, useState } from "react";
import { RECORD_KINDS, RECORD_META, type RecordKind } from "@tradingworld/shared";
import { download, get } from "@/lib/client";
import { useApi } from "@/hooks/useApi";
import { Icon } from "../Icon";
import { Badge, Card, Loading, Note, PageHead, Private, useAction, useDates, useL } from "../ui/kit";

export function SyncPanel() {
  const { L, T } = useL();
  const d = useDates();
  const q = useApi<{ counts: Partial<Record<RecordKind, number>>; limit: number }>("/records", 30_000);
  const [online, setOnline] = useState(true);
  const [check, setCheck] = useState<{ at: number; ms: number }>();
  const sessions = useApi<{ sessions: { id: string; current: boolean; lastSeenAt: number }[] }>("/account/sessions");
  const { busy, run } = useAction();
  const ping = async () => {
    const t = performance.now();
    await get(`/sync?since=${Date.now()}`);
    setCheck({ at: Date.now(), ms: Math.round(performance.now() - t) });
    return true;
  };
  useEffect(() => {
    const f = () => setOnline(navigator.onLine);
    f();
    window.addEventListener("online", f);
    window.addEventListener("offline", f);
    void ping().catch(() => undefined);
    return () => {
      window.removeEventListener("online", f);
      window.removeEventListener("offline", f);
    };
  }, []);
  const kinds = RECORD_KINDS.filter((k) => q.data?.counts[k]);
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_1.3fr]">
      <Card
        title={L("الحالة", "Status")}
        icon="sync"
        actions={
          <Badge tone={online && check ? "up" : "down"}>{online && check ? L("متصل", "Connected") : L("غير متصل", "Offline")}</Badge>
        }
      >
        <dl className="space-y-2 text-sm">
          <div className="flex justify-between">
            <dt className="text-ink-2">{L("آخر فحص ناجح", "Last successful check")}</dt>
            <dd>{check ? d.full(check.at) : "—"}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-ink-2">{L("زمن الرد", "Response time")}</dt>
            <dd className="num">{check ? `${check.ms} ms` : "—"}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-ink-2">{L("أجهزة على حسابك", "Devices on your account")}</dt>
            <dd className="num">{sessions.data?.sessions.length ?? "—"}</dd>
          </div>
        </dl>
        <div className="mt-4 flex flex-wrap gap-2">
          <button className="btn" disabled={busy} onClick={() => void run(ping).then(() => q.reload())}>
            <Icon name="refresh" size={15} />
            {L("تحقق الآن", "Check now")}
          </button>
          <button className="btn-line" disabled={busy} onClick={() => void run(() => download("/account/export", "traderworld-data.json"))}>
            <Icon name="download" size={15} />
            {L("نسخة من بياناتي", "Copy of my data")}
          </button>
        </div>
      </Card>
      <Card title={L("المحفوظ على حسابك", "Saved to your account")} icon="box">
        {!q.data ? (
          <Loading rows={1} />
        ) : kinds.length ? (
          <ul className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-3">
            {kinds.map((k) => (
              <li key={k} className="raised flex justify-between px-3 py-2">
                {T(RECORD_META[k].title)} <span className="num text-accent-ink">{q.data!.counts[k]}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-ink-3">{L("لا شيء محفوظ بعد.", "Nothing saved yet.")}</p>
        )}
      </Card>
      <div className="space-y-3 lg:col-span-2">
        <Note>
          {L(
            "كل حفظ يذهب مباشرة إلى الخادم. إن عُدّل العنصر نفسه من جهازين، تظهر لك النسختان جنبًا إلى جنب وتختار: لا شيء يُستبدل بصمت.",
            "Every save goes straight to the server. If the same item is changed on two devices, both versions are shown side by side and you choose: nothing is overwritten silently.",
          )}
        </Note>
        <Note>
          {L(
            "بدون اتصال لا يُحفظ التعديل، وتظهر رسالة واضحة بدل حفظ وهمي.",
            "Without a connection a change isn't saved, and you're told so instead of a false save.",
          )}
        </Note>
      </div>
    </div>
  );
}
export function SyncView() {
  const { L } = useL();
  return (
    <Private>
      <PageHead
        icon="sync"
        title={L("المزامنة", "Sync")}
        sub={L("بياناتك وتفضيلاتك نفسها على الهاتف والتابلت والكمبيوتر.", "The same data and preferences on phone, tablet and computer.")}
      />
      <SyncPanel />
    </Private>
  );
}
