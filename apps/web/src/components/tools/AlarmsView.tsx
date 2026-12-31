"use client";
import { useState } from "react";
import { dateKey, nextOccurrence, type RecordData } from "@tradingworld/shared";
import { useApi } from "@/hooks/useApi";
import { useApp, zoneOf } from "@/store/useApp";
import { Icon } from "../Icon";
import { Badge, Card, Private, Switch, useAction, useDates, useL } from "../ui/kit";
import type { Words } from "../ui/form";
import { Board } from "../work/Board";
import { LinkChips, linksField } from "../work/parts";
import { DaysField, REPEAT } from "../work/RoutineView";

type Alarm = RecordData<"alarm">;
const TYPE: Record<Alarm["type"], Words> = {
  task: ["مهمة", "Task"],
  session: ["جلسة", "Session"],
  news: ["خبر", "News"],
  study: ["دراسة", "Study"],
  review: ["مراجعة", "Review"],
  break: ["راحة", "Break"],
  meeting: ["اجتماع", "Meeting"],
  other: ["أخرى", "Other"],
};
const next = (a: Alarm) =>
  !a.enabled ? undefined : a.snoozedUntil && a.snoozedUntil > Date.now() ? a.snoozedUntil : nextOccurrence(a, Date.now());
interface LogRow {
  id?: string;
  title?: { ar: string; en: string } | string;
  at?: number;
  status?: string;
  channel?: string;
}
function Log() {
  const { L, T } = useL();
  const d = useDates();
  const q = useApi<{ log: LogRow[] }>("/reminders/log", 60_000);
  if (!q.data?.log.length) return null;
  return (
    <Card className="mt-4" title={L("ما وصلك من تذكيرات", "Reminders delivered")} icon="history">
      <ul className="divide-y divide-hair">
        {q.data.log.slice(0, 30).map((r, i) => (
          <li key={r.id ?? i} className="flex justify-between gap-3 py-2 text-sm">
            <span>{typeof r.title === "string" ? r.title : T(r.title)}</span>
            <span className="text-xs text-ink-3">{r.at ? d.full(r.at) : ""}</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}
export function AlarmsView() {
  const { L } = useL();
  const d = useDates();
  const tz = zoneOf(useApp());
  const { run } = useAction();
  const [later, setLater] = useState<string>();
  return (
    <Private>
      <Board
        kind="alarm"
        icon="alarm"
        title={["المنبهات", "Reminders"]}
        sub={[
          "تذكيرات بالوقت: دراسة ومراجعة وراحة وجلسات. تُرسل من الخادم حتى لو أغلقت الصفحة، حسب القنوات في إعداداتك.",
          "Time reminders for study, review, breaks and sessions. Sent by the server even with the page closed, on the channels in your settings.",
        ]}
        add={["منبه جديد", "New reminder"]}
        initial={{ date: dateKey(Date.now(), tz), time: "09:00", tz, type: "study", repeat: "none", enabled: true }}
        defs={[
          { name: "title", label: ["التذكير", "Reminder"], type: "text" },
          { name: "type", label: ["النوع", "Kind"], type: "select", half: true, options: Object.entries(TYPE).map(([k, w]) => [k, ...w]) },
          { name: "repeat", label: ["التكرار", "Repeat"], type: "select", half: true, options: REPEAT },
          { name: "date", label: ["التاريخ (أو البداية)", "Date (or start)"], type: "date", half: true },
          { name: "time", label: ["الساعة", "Time"], type: "time", half: true },
          {
            name: "days",
            label: ["أيام الأسبوع", "Days of the week"],
            type: "custom",
            when: (x) => x.repeat === "weekly",
            render: (v, set) => <DaysField value={(v as number[]) ?? []} set={set} />,
          },
          { name: "until", label: ["ينتهي في", "Ends on"], type: "date", half: true, when: (x) => x.repeat !== "none" },
          { name: "reason", label: ["لماذا؟", "Why?"], type: "text" },
          linksField,
        ]}
        beforeSave={(a) => ({ ...a, snoozedUntil: undefined })}
        find={(x) => `${x.title} ${x.reason}`}
        empty={{
          title: ["لا منبهات بعد", "No reminders yet"],
          text: ["أضف تذكيرًا بمراجعة صفقاتك نهاية الأسبوع مثلًا.", "Add one to review your trades at the weekend, for example."],
        }}
        card={(r, q) => {
          const n = next(r.data);
          return (
            <>
              <div className="flex items-center gap-2">
                <Badge tone={r.data.enabled ? "gold" : undefined}>{L(...TYPE[r.data.type])}</Badge>
                <span className="num text-2xl font-semibold">{r.data.time}</span>
              </div>
              <h3 className="mt-2 font-semibold">{r.data.title}</h3>
              <p className="text-xs text-ink-3">
                {L(...(REPEAT.find((x) => x[0] === r.data.repeat)!.slice(1) as [string, string]))} ·{" "}
                {n ? `${L("القادم", "Next")} ${d.full(n)}` : L("لا موعد قادم", "Nothing coming")}
              </p>
              {r.data.reason && <p className="mt-1 text-sm text-ink-2">{r.data.reason}</p>}
              <div className="mt-2">
                <LinkChips links={r.data.links} />
              </div>
              <div className="mt-2 border-t border-hair pt-1">
                <Switch
                  on={r.data.enabled}
                  label={L("مفعّل", "On")}
                  onChange={(enabled) => void run(() => q.save({ ...r.data, enabled }, r))}
                />
              </div>
              {r.data.enabled && (
                <div className="mt-1">
                  <button className="btn-ghost" onClick={() => setLater(later === r.id ? undefined : r.id)}>
                    <Icon name="clock" size={14} />
                    {L("تأجيل", "Snooze")}
                  </button>
                  {later === r.id && (
                    <span className="ms-2 inline-flex gap-1">
                      {[10, 30, 60].map((m) => (
                        <button
                          key={m}
                          className="btn-ghost"
                          onClick={() =>
                            void run(() => q.save({ ...r.data, snoozedUntil: Date.now() + m * 60_000 }, r), L("أُجّل", "Snoozed")).then(
                              () => setLater(undefined),
                            )
                          }
                        >
                          <span className="num">{m}</span> {L("د", "min")}
                        </button>
                      ))}
                    </span>
                  )}
                </div>
              )}
            </>
          );
        }}
      />
      <Log />
    </Private>
  );
}
