"use client";
import { useState } from "react";
import { blank, useRecords } from "@/hooks/useRecords";
import type { RecordData } from "@tradingworld/shared";
import { Icon } from "../Icon";
import { Card, Empty, Failed, Loading, PageHead, Private, Tabs, useAction, useDates, useL } from "../ui/kit";
import type { Words } from "../ui/form";
import { IconBtn, Versions } from "./parts";

type Book = RecordData<"playbook">;
type Section = Book["rules"][number]["section"];
const SECTIONS: [Section, ...Words][] = [
  ["market", "ما أتداوله", "What I trade"],
  ["time", "متى أتداول", "When I trade"],
  ["setup", "النماذج المسموحة", "Allowed setups"],
  ["confirm", "التأكيد", "Confirmation"],
  ["risk", "المخاطرة", "Risk"],
  ["profit", "إدارة الربح", "Managing profit"],
  ["loss", "بعد الخسارة", "After a loss"],
  ["forbidden", "ممنوعات", "Never"],
  ["other", "أخرى", "Other"],
];
const LISTS: ["before" | "during" | "after", ...Words][] = [
  ["before", "قبل الصفقة", "Before the trade"],
  ["during", "أثناء الصفقة", "During the trade"],
  ["after", "بعد الصفقة", "After the trade"],
];
const uid = () => crypto.randomUUID().slice(0, 12);
function Inner() {
  const { L } = useL();
  const d = useDates();
  const q = useRecords("playbook");
  const { busy, run } = useAction();
  const cur = q.items[0];
  const [draft, setDraft] = useState<Book>();
  const [hist, setHist] = useState(false);
  const [tab, setTab] = useState<"rules" | "lists">("rules");
  const [ticks, setTicks] = useState<string[]>([]);
  if (q.loading && !cur) return <Loading />;
  if (q.error) return <Failed error={q.error} retry={() => void q.reload()} />;
  const b = draft ?? cur?.data;
  const set = (p: Partial<Book>) => setDraft({ ...b!, ...p });
  // rule numbers run through the whole book, so "rule 7" means the same everywhere
  const ordered = b ? SECTIONS.flatMap(([s]) => b.rules.filter((r) => r.section === s)) : [];
  const no = (id: string) => ordered.findIndex((r) => r.id === id) + 1;
  return (
    <>
      <PageHead
        icon="journal"
        title={L("دفتر التداول", "Playbook")}
        sub={
          cur
            ? `${L("الإصدار", "Version")} ${cur.version} · ${d.full(cur.updatedAt)}`
            : L(
                "قواعدك الشخصية مرقمة، وقائمة فحص قبل الصفقة وأثناءها وبعدها.",
                "Your own numbered rules, with a checklist before, during and after a trade.",
              )
        }
        actions={
          b && (
            <>
              {cur && (
                <button className="btn-ghost" onClick={() => setHist(true)}>
                  <Icon name="history" size={15} />
                  {L("الإصدارات", "Versions")}
                </button>
              )}
              <button className="btn-ghost" onClick={() => window.print()}>
                <Icon name="download" size={15} />
                {L("طباعة", "Print")}
              </button>
              {draft ? (
                <>
                  <button className="btn-ghost" onClick={() => setDraft(undefined)}>
                    {L("تجاهل", "Discard")}
                  </button>
                  <button
                    className="btn"
                    disabled={busy}
                    onClick={() =>
                      void run(
                        () => {
                          const full = <T extends { text: string }>(l: T[]) => l.filter((x) => x.text.trim());
                          return q.save(
                            {
                              ...draft,
                              rules: full(draft.rules),
                              before: full(draft.before),
                              during: full(draft.during),
                              after: full(draft.after),
                            },
                            cur,
                          );
                        },
                        L("حُفظ إصدار جديد", "Saved as a new version"),
                      ).then((r) => r && setDraft(undefined))
                    }
                  >
                    {L("حفظ كإصدار جديد", "Save as new version")}
                  </button>
                </>
              ) : (
                <button className="btn" onClick={() => setDraft(cur!.data)}>
                  <Icon name="edit" size={15} />
                  {L("تعديل", "Edit")}
                </button>
              )}
            </>
          )
        }
      />
      {!b ? (
        <Card>
          <Empty
            icon="journal"
            title={L("لا دفتر قواعد بعد", "No playbook yet")}
            text={L(
              "اكتب قواعدك بيدك. المراجعة الآلية تقيس التزامك بها لا برأيها.",
              "Write your own rules. The trade review measures you against them, not against its opinion.",
            )}
            action={
              <button className="btn" onClick={() => setDraft(blank("playbook", { title: L("دفتر قواعدي", "My playbook") }))}>
                {L("ابدأ الدفتر", "Start the playbook")}
              </button>
            }
          />
        </Card>
      ) : (
        <>
          <Tabs
            value={tab}
            onChange={setTab}
            items={[
              { id: "rules", label: L("القواعد", "Rules"), icon: "journal", count: b.rules.length },
              { id: "lists", label: L("قائمة الفحص", "Checklist"), icon: "check" },
            ]}
          />
          {tab === "rules" ? (
            <div className="grid gap-4 lg:grid-cols-2">
              {SECTIONS.map(([s, a, e]) => {
                const list = b.rules.filter((r) => r.section === s);
                if (!draft && !list.length) return null;
                return (
                  <Card key={s} title={L(a, e)} icon={s === "forbidden" ? "warning" : "check"}>
                    <ol className="space-y-2">
                      {list.map((r) => (
                        <li key={r.id} className="flex items-start gap-2.5 text-sm">
                          <span className="num mt-0.5 grid h-6 min-w-6 flex-none place-items-center rounded border border-accent-line text-xs font-semibold text-accent-ink">
                            {no(r.id)}
                          </span>
                          {draft ? (
                            <>
                              <textarea
                                className="input"
                                rows={1}
                                value={r.text}
                                aria-label={L("القاعدة", "Rule")}
                                onChange={(ev) => set({ rules: b.rules.map((x) => (x.id === r.id ? { ...x, text: ev.target.value } : x)) })}
                              />
                              <IconBtn
                                icon={r.active ? "eye" : "eye-off"}
                                label={r.active ? L("إيقاف القاعدة", "Turn the rule off") : L("تفعيل القاعدة", "Turn the rule on")}
                                onClick={() => set({ rules: b.rules.map((x) => (x.id === r.id ? { ...x, active: !x.active } : x)) })}
                              />
                              <IconBtn
                                icon="trash"
                                label={L("حذف", "Delete")}
                                onClick={() => set({ rules: b.rules.filter((x) => x.id !== r.id) })}
                              />
                            </>
                          ) : (
                            <span className={`leading-7 ${r.active ? "" : "text-ink-3 line-through"}`}>{r.text}</span>
                          )}
                        </li>
                      ))}
                    </ol>
                    {draft && (
                      <button
                        className="btn-ghost mt-2"
                        onClick={() => set({ rules: [...b.rules, { id: uid(), section: s, text: "", active: true }] })}
                      >
                        <Icon name="plus" size={14} />
                        {L("أضف قاعدة", "Add rule")}
                      </button>
                    )}
                  </Card>
                );
              })}
              {!draft && !b.rules.length && (
                <Card>
                  <Empty icon="journal" title={L("لا قواعد مكتوبة", "No rules written")} />
                </Card>
              )}
            </div>
          ) : (
            <div className="grid gap-4 lg:grid-cols-3">
              {LISTS.map(([k, a, e]) => (
                <Card key={k} title={L(a, e)} icon="check">
                  <ul className="space-y-1.5">
                    {b[k].map((c) => (
                      <li key={c.id}>
                        {draft ? (
                          <span className="flex gap-1.5">
                            <input
                              className="input"
                              value={c.text}
                              aria-label={L("بند", "Item")}
                              onChange={(ev) => set({ [k]: b[k].map((x) => (x.id === c.id ? { ...x, text: ev.target.value } : x)) })}
                            />
                            <IconBtn
                              icon="close"
                              label={L("إزالة", "Remove")}
                              onClick={() => set({ [k]: b[k].filter((x) => x.id !== c.id) })}
                            />
                          </span>
                        ) : (
                          <label className="flex min-h-[34px] cursor-pointer items-center gap-2.5 text-sm">
                            <input
                              type="checkbox"
                              className="h-4 w-4"
                              checked={ticks.includes(c.id)}
                              onChange={() => setTicks(ticks.includes(c.id) ? ticks.filter((x) => x !== c.id) : [...ticks, c.id])}
                            />
                            {c.text}
                          </label>
                        )}
                      </li>
                    ))}
                    {!draft && !b[k].length && <li className="text-sm text-ink-3">{L("فارغة", "Empty")}</li>}
                  </ul>
                  {draft && (
                    <button className="btn-ghost mt-2" onClick={() => set({ [k]: [...b[k], { id: uid(), text: "" }] })}>
                      <Icon name="plus" size={14} />
                      {L("أضف بندًا", "Add item")}
                    </button>
                  )}
                </Card>
              ))}
              {!draft && ticks.length > 0 && (
                <button className="btn-ghost justify-self-start" onClick={() => setTicks([])}>
                  {L("ابدأ القائمة من جديد", "Clear the ticks")}
                </button>
              )}
            </div>
          )}
        </>
      )}
      {hist && cur && <Versions kind="playbook" record={cur} save={q.save} onClose={() => setHist(false)} />}
    </>
  );
}
export const PlaybookView = () => (
  <Private>
    <Inner />
  </Private>
);
