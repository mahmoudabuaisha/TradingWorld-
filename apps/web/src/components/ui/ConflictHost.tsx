"use client";
import { RECORD_META, type WorkspaceRecord } from "@tradingworld/shared";
import { call } from "@/lib/client";
import { useConflict } from "@/hooks/useRecords";
import { Dialog, useAction, useDates, useL } from "./kit";

const show = (v: unknown): string =>
  v === undefined || v === "" ? "—" : typeof v === "object" ? JSON.stringify(v, null, 1).slice(0, 600) : String(v);
/** The same item was changed on two devices. Nothing is lost without the user's word: both versions are shown side by side. */
export function ConflictHost() {
  const { conflict: c, close } = useConflict();
  const { L, T } = useL();
  const d = useDates();
  const { busy, run } = useAction();
  if (!c) return null;
  const keys = [...new Set([...Object.keys(c.mine), ...Object.keys(c.theirs.data)])].filter(
    (k) => JSON.stringify(c.mine[k]) !== JSON.stringify(c.theirs.data[k]),
  );
  const end = (r?: WorkspaceRecord) => {
    close();
    c.done(r);
  };
  return (
    <Dialog
      title={L("هذا العنصر عُدّل من جهاز آخر", "This item was changed on another device")}
      wide
      icon="sync"
      onClose={() => end()}
      footer={
        <>
          <button className="btn-ghost" onClick={() => end(c.theirs)}>
            {L("إبقاء نسخة الجهاز الآخر", "Keep the other device's version")}
          </button>
          <button
            className="btn"
            disabled={busy}
            onClick={() =>
              void run(async () =>
                end(
                  (
                    await call<{ record: WorkspaceRecord }>("PUT", `/records/${c.kind}/${c.id}`, {
                      version: c.theirs.version,
                      data: c.mine,
                    })
                  ).record,
                ),
              )
            }
          >
            {L("حفظ نسختي", "Save my version")}
          </button>
        </>
      }
    >
      <p className="mb-3 text-sm text-ink-2">
        {T(RECORD_META[c.kind].title)} · {L("آخر تعديل هناك", "last changed there")} {d.full(c.theirs.updatedAt)}
      </p>
      <div className="overflow-x-auto">
        <table className="table">
          <thead>
            <tr>
              <th>{L("الحقل", "Field")}</th>
              <th>{L("نسختي", "Mine")}</th>
              <th>{L("الجهاز الآخر", "Other device")}</th>
            </tr>
          </thead>
          <tbody>
            {keys.map((k) => (
              <tr key={k}>
                <td className="text-ink-3">{k}</td>
                <td className="whitespace-pre-wrap break-words">{show(c.mine[k])}</td>
                <td className="whitespace-pre-wrap break-words">{show(c.theirs.data[k])}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Dialog>
  );
}
