"use client";
import { useState } from "react";
import Link from "next/link";
import { useParam } from "@/hooks/useParam";
import { useApp } from "@/store/useApp";
import { GROUP_LABEL, useSearch } from "../CommandBar";
import { Icon } from "../Icon";
import { Card, Empty, Failed, Loading, Note, PageHead, useL } from "../ui/kit";

export function SearchView() {
  const { L } = useL();
  const token = useApp((s) => s.token);
  const [q, setQ] = useParam("q");
  const [text, setText] = useState<string>();
  const [only, setOnly] = useState<string>();
  const value = text ?? q ?? "";
  const r = useSearch(value);
  const groups = r.data?.groups ?? [];
  const shown = groups.filter((g) => !only || g.type === only);
  return (
    <>
      <PageHead
        icon="search"
        title={L("البحث الشامل", "Search everything")}
        sub={L(
          "أقسام وأصول ودروس ومحتواك أنت، وفق صلاحياتك فقط.",
          "Sections, instruments, lessons and your own work, within your permissions only.",
        )}
      />
      <input
        className="input mb-4 !h-12 text-lg"
        value={value}
        placeholder={L("مثال: ذهب، سيولة، ملاحظة أمس…", "For example: gold, liquidity, yesterday's note…")}
        aria-label={L("بحث", "Search")}
        onChange={(e) => (setText(e.target.value), setQ(e.target.value || undefined))}
      />
      {groups.length > 1 && (
        <div className="mb-4 flex flex-wrap gap-1.5">
          <button className={`chip ${only ? "" : "sel"}`} onClick={() => setOnly(undefined)}>
            {L("الكل", "All")}
          </button>
          {groups.map((g) => (
            <button key={g.type} className={`chip ${only === g.type ? "sel" : ""}`} onClick={() => setOnly(g.type)}>
              {L(...((GROUP_LABEL[g.type]?.slice(1) as [string, string]) ?? [g.type, g.type]))} · {g.items.length}
            </button>
          ))}
        </div>
      )}
      {!value.trim() ? (
        <Card>
          <Empty
            icon="search"
            title={L("اكتب ما تبحث عنه", "Type what you're looking for")}
            text={L("من أي صفحة: Ctrl + K", "From any page: Ctrl + K")}
          />
        </Card>
      ) : r.error ? (
        <Failed error={r.error} />
      ) : !r.data ? (
        <Loading />
      ) : shown.length ? (
        <div className="grid gap-4 md:grid-cols-2">
          {shown.map((g) => {
            const [icon, a, e] = GROUP_LABEL[g.type] ?? ["box", g.type, g.type];
            return (
              <Card key={g.type} title={L(a, e)} icon={icon}>
                <ul className="divide-y divide-hair">
                  {g.items.map((x) => (
                    <li key={x.id}>
                      <Link href={x.url} className="flex items-center gap-2 py-2.5 hover:text-accent-ink">
                        <span className="min-w-0 flex-1 truncate">{x.title}</span>
                        {x.sub && <span className="truncate text-xs text-ink-3">{x.sub}</span>}
                        <Icon name="chevron" size={13} />
                      </Link>
                    </li>
                  ))}
                </ul>
              </Card>
            );
          })}
        </div>
      ) : (
        <Card>
          <Empty
            icon="search"
            title={L("لا نتائج", "No results")}
            text={L("جرّب كلمة أقصر أو بلغة أخرى.", "Try a shorter word or the other language.")}
          />
        </Card>
      )}
      {!token && (
        <Note className="mt-4">
          {L("سجّل الدخول ليشمل البحث ملاحظاتك وصفقاتك وتحليلاتك.", "Sign in to include your notes, trades and analyses.")}
        </Note>
      )}
    </>
  );
}
