"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { isStaff, PLATFORM_MODULES } from "@tradingworld/shared";
import { useApp } from "@/store/useApp";
import { useApi } from "@/hooks/useApi";
import { Icon, type IconName } from "./Icon";
import { Dialog, Failed, useL } from "./ui/kit";

export interface SearchGroup {
  type: string;
  items: { id: string; title: string; sub?: string; url: string }[];
}
export const GROUP_LABEL: Record<string, [IconName, string, string]> = {
  symbol: ["trend", "الأصول", "Instruments"],
  section: ["grid", "الأقسام", "Sections"],
  term: ["learn", "القاموس", "Dictionary"],
  lesson: ["cap", "المحتوى التعليمي", "Learning"],
  strategy: ["layers", "الاستراتيجيات", "Strategies"],
  setup: ["target", "نماذج الفرص", "Setups"],
  scenario: ["trend", "السيناريوهات", "Scenarios"],
  playbook: ["journal", "دفتر القواعد", "Playbook"],
  memory: ["brain", "الذاكرة", "Memory"],
  note: ["edit", "الملاحظات", "Notes"],
  snapshot: ["camera", "اللقطات", "Snapshots"],
  analysis: ["analysis", "التحليلات", "Analyses"],
  goal: ["target", "الأهداف", "Goals"],
  task: ["calendar", "المهام", "Tasks"],
  trade: ["journal", "الصفقات", "Trades"],
  space: ["chat", "الغرف والفرق", "Rooms and teams"],
  post: ["community", "المجتمع", "Community"],
  member: ["user", "الأعضاء", "Members"],
};
export function useSearch(q: string) {
  const [term, setTerm] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setTerm(q.trim()), 200);
    return () => clearTimeout(t);
  }, [q]);
  return { term, ...useApi<{ groups: SearchGroup[] }>(term ? `/search?q=${encodeURIComponent(term)}` : null) };
}
/** Ctrl K: one box over everything this person may open. */
export function CommandBar({ onClose }: { onClose: () => void }) {
  const { ar, L } = useL();
  const role = useApp((s) => s.user?.role);
  const [q, setQ] = useState("");
  const [at, setAt] = useState(0);
  const router = useRouter();
  const list = useRef<HTMLDivElement>(null);
  const r = useSearch(q);
  const groups: SearchGroup[] =
    q.trim() && r.data
      ? r.data.groups
      : q.trim()
        ? []
        : [
            {
              type: "section",
              items: PLATFORM_MODULES.filter((m) => m.minRole === "user" || isStaff(role))
                .slice(0, 12)
                .map((m) => ({ id: m.id, title: ar ? m.nameAr : m.nameEn, url: m.route })),
            },
          ];
  const flat = groups.flatMap((g) => g.items);
  useEffect(() => setAt(0), [r.data, q]);
  const go = (url: string) => {
    router.push(url);
    onClose();
  };
  let i = -1;
  return (
    <Dialog title={L("البحث الشامل", "Search everything")} icon="search" onClose={onClose}>
      <input
        className="input"
        data-autofocus
        value={q}
        placeholder={L("اسم قسم، أصل، درس، ملاحظة، صفقة…", "A section, instrument, lesson, note, trade…")}
        aria-label={L("بحث", "Search")}
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            const n = (at + (e.key === "ArrowDown" ? 1 : -1) + flat.length) % Math.max(1, flat.length);
            setAt(n);
            list.current?.querySelectorAll("[data-hit]")[n]?.scrollIntoView({ block: "nearest" });
          } else if (e.key === "Enter" && flat[at]) go(flat[at].url);
        }}
      />
      <div ref={list} className="mt-3 max-h-[52vh] space-y-3 overflow-y-auto">
        {!!r.error && !!q.trim() && <Failed error={r.error} />}
        {q.trim() && r.data && !flat.length && (
          <p className="py-6 text-center text-sm text-ink-3">{L("لا نتائج لهذا البحث.", "No results for this search.")}</p>
        )}
        {groups.map((g) => {
          const [icon, a, e] = GROUP_LABEL[g.type] ?? ["box", g.type, g.type];
          return (
            <div key={g.type}>
              <p className="mb-1 flex items-center gap-1.5 text-xs text-ink-3">
                <Icon name={icon} size={13} />
                {L(a, e)}
              </p>
              {g.items.map((x) => {
                i++;
                const on = i === at;
                return (
                  <button
                    key={x.id}
                    data-hit
                    onClick={() => go(x.url)}
                    className={`flex min-h-[38px] w-full items-center justify-between gap-3 rounded px-3 text-start text-sm ${on ? "sel" : "hover:bg-hover"}`}
                  >
                    <span className="truncate">{x.title}</span>
                    {x.sub && <span className="truncate text-xs text-ink-3">{x.sub}</span>}
                  </button>
                );
              })}
            </div>
          );
        })}
      </div>
    </Dialog>
  );
}
