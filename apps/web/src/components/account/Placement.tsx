"use client";
import { useState } from "react";
import Link from "next/link";
import { PLACEMENT } from "@tradingworld/shared";
import { call } from "@/lib/client";
import { useRecords } from "@/hooks/useRecords";
import { useApp } from "@/store/useApp";
import { Badge, Card, Dialog, Note, useAction, useDates, useL } from "../ui/kit";
import { LEVEL } from "../learn/library";

export function PlacementDialog({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const { L, T } = useL();
  const [ans, setAns] = useState<Record<string, number>>({});
  const [res, setRes] = useState<{ score: number; suggested: keyof typeof LEVEL; wrong: string[] }>();
  const { busy, run } = useAction();
  return (
    <Dialog
      wide
      icon="target"
      title={L("اختبار تحديد المستوى", "Placement test")}
      onClose={onClose}
      footer={
        res ? (
          <button className="btn" onClick={onClose}>
            {L("تم", "Done")}
          </button>
        ) : (
          <button
            className="btn"
            disabled={busy || PLACEMENT.some((q) => ans[q.id] === undefined)}
            onClick={() =>
              void run(() => call<NonNullable<typeof res>>("POST", "/profile/placement", { answers: ans })).then(
                (r) => r && (setRes(r), onDone()),
              )
            }
          >
            {L("أظهر النتيجة", "Show result")}
          </button>
        )
      }
    >
      {res ? (
        <div className="space-y-4">
          <div className="matte flex items-center gap-4 p-4">
            <span className="num text-4xl font-semibold text-accent-ink">{res.score}%</span>
            <div>
              <p className="font-semibold">
                {L("المستوى المقترح", "Suggested level")}: {L(...LEVEL[res.suggested])}
              </p>
              <p className="text-sm text-ink-2">
                {L(
                  "اقتراح فقط. تستطيع تغيير مستواك من هويتك التداولية وإعادة الاختبار متى شئت.",
                  "Only a suggestion. You can change your level in your trading identity and retake the test any time.",
                )}
              </p>
            </div>
          </div>
          {res.wrong.length > 0 && (
            <div>
              <p className="mb-2 text-sm font-semibold">{L("ما يستحق المراجعة", "Worth reviewing")}</p>
              <ul className="space-y-2">
                {PLACEMENT.filter((q) => res.wrong.includes(q.id)).map((q) => (
                  <li key={q.id} className="raised p-3 text-sm">
                    <p>{T(q.text)}</p>
                    <p className="mt-1 text-up-ink">{T(q.options[q.answer]!)}</p>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <Link className="btn-line" href="/academy">
            {L("إلى الأكاديمية", "To the academy")}
          </Link>
        </div>
      ) : (
        <ol className="space-y-5">
          {PLACEMENT.map((q, i) => (
            <li key={q.id}>
              <p className="mb-2 font-semibold">
                {i + 1}. {T(q.text)}
              </p>
              <div className="grid gap-1.5">
                {q.options.map((o, k) => (
                  <label
                    key={k}
                    className={`flex cursor-pointer items-center gap-2.5 rounded border px-3 py-2 text-sm ${ans[q.id] === k ? "sel" : "border-hair hover:bg-hover"}`}
                  >
                    <input type="radio" name={`p-${q.id}`} checked={ans[q.id] === k} onChange={() => setAns({ ...ans, [q.id]: k })} />
                    {T(o)}
                  </label>
                ))}
              </div>
            </li>
          ))}
        </ol>
      )}
    </Dialog>
  );
}
export function PlacementCard() {
  const { L } = useL();
  const d = useDates();
  const token = useApp((s) => s.token);
  const q = useRecords("tradingIdentity");
  const [open, setOpen] = useState(false);
  if (!token) return null;
  const me = q.items[0]?.data;
  return (
    <Card title={L("مستواك", "Your level")} icon="target" actions={me?.level && <Badge tone="gold">{L(...LEVEL[me.level])}</Badge>}>
      {me?.test ? (
        <p className="text-sm text-ink-2">
          {L("آخر اختبار", "Last test")}: <span className="num">{me.test.score}%</span> · {d.date(me.test.at)}
        </p>
      ) : (
        <Note>{L("اختبار قصير من تسعة أسئلة يقترح نقطة البداية المناسبة.", "A short nine-question test suggests where to start.")}</Note>
      )}
      <button className="btn-line mt-3 w-full" onClick={() => setOpen(true)}>
        {me?.test ? L("إعادة الاختبار", "Retake the test") : L("حدّد مستواي", "Find my level")}
      </button>
      {open && <PlacementDialog onClose={() => setOpen(false)} onDone={() => void q.reload()} />}
    </Card>
  );
}
