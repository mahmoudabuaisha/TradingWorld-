"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ATLASES, atlasForRoute, isStaff, moduleForRoute, type AtlasId } from "@tradingworld/shared";
import { useApp } from "@/store/useApp";
import { useMounted } from "@/hooks/useApi";
import { Icon, type IconName } from "../Icon";
import { GlobeMark } from "../ui/GlobeMark";
import { useL } from "../ui/kit";
import { AREA_ICONS, visibleModules } from "./nav";

/** The side menu: the platform's areas, the open one showing its sections. Narrow, it keeps the icons only. */
export function Rail() {
  const { ar, L } = useL();
  const { user, rail, setPrefs } = useApp();
  const pathname = usePathname();
  const mounted = useMounted();
  const mini = mounted && rail === "mini";
  const active = pathname.startsWith("/settings") ? undefined : atlasForRoute(pathname)?.id;
  const current = moduleForRoute(pathname)?.id;
  const [open, setOpen] = useState<AtlasId | undefined>(active);
  useEffect(() => setOpen(active), [active]);
  const role = mounted ? user?.role : undefined;
  const areas = ATLASES.filter((a) => a.id !== "admin" || isStaff(role));
  const row = "flex min-h-[42px] w-full items-center gap-3 rounded px-3 text-sm transition";
  return (
    <aside className="sticky top-0 z-30 hidden h-screen w-[var(--rail-w)] flex-none flex-col border-e border-hair bg-sheet transition-[width] duration-200 md:flex">
      <Link href="/" className="flex flex-none flex-col items-center gap-1 border-b border-hair px-2 pb-3 pt-4" title="TraderWorld">
        <GlobeMark size={mini ? 40 : 76} />
        {!mini && <span className="mt-1 text-[13px] font-semibold tracking-[0.22em] text-accent-ink">TRADERWORLD</span>}
      </Link>
      <nav className="min-h-0 flex-1 overflow-y-auto p-2" aria-label={L("القائمة الرئيسية", "Main menu")}>
        {areas.map((a) => {
          const list = visibleModules(a.id, role);
          const on = active === a.id;
          return (
            <div key={a.id} className="mb-0.5">
              <div className={`flex items-center rounded ${on ? "sel" : "text-ink-2 hover:bg-hover hover:text-ink"}`}>
                <Link
                  href={a.route}
                  className={`${row} ${mini ? "justify-center px-0" : ""} ${on ? "font-semibold" : ""}`}
                  title={ar ? a.nameAr : a.nameEn}
                  aria-current={on && list[0]?.id === current ? "page" : undefined}
                >
                  <Icon name={AREA_ICONS[a.id]} size={20} />
                  <span className={mini ? "sr-only" : "truncate"}>{ar ? a.nameAr : a.nameEn}</span>
                </Link>
                {!mini && list.length > 1 && (
                  <button
                    type="button"
                    className="grid h-[42px] w-9 flex-none place-items-center"
                    onClick={() => setOpen((o) => (o === a.id ? undefined : a.id))}
                    aria-expanded={open === a.id}
                    aria-label={`${L("أقسام", "Sections of")} ${ar ? a.nameAr : a.nameEn}`}
                  >
                    <Icon name="down" size={14} className={`transition-transform ${open === a.id ? "rotate-180" : ""}`} />
                  </button>
                )}
              </div>
              {!mini && open === a.id && list.length > 1 && (
                <ul className="page-in my-1 ms-5 border-s border-hair ps-2">
                  {list.map((m) => (
                    <li key={m.id}>
                      <Link
                        href={m.route}
                        aria-current={current === m.id ? "page" : undefined}
                        className={`flex min-h-[34px] items-center gap-2 rounded px-2 text-[13px] transition ${current === m.id ? "font-semibold text-accent-ink" : "text-ink-2 hover:bg-hover hover:text-ink"}`}
                      >
                        <Icon name={m.icon as IconName} size={15} />
                        <span className="truncate">{ar ? m.nameAr : m.nameEn}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
        <Link
          href="/settings"
          className={`${row} ${mini ? "justify-center px-0" : ""} ${pathname.startsWith("/settings") ? "sel font-semibold" : "text-ink-2 hover:bg-hover hover:text-ink"}`}
          title={L("الإعدادات", "Settings")}
        >
          <Icon name="settings" size={20} />
          <span className={mini ? "sr-only" : ""}>{L("الإعدادات", "Settings")}</span>
        </Link>
      </nav>
      <button
        type="button"
        onClick={() => setPrefs({ rail: mini ? "full" : "mini" })}
        className="flex min-h-[42px] flex-none items-center justify-center gap-2 border-t border-hair text-xs text-ink-3 transition hover:text-ink"
        aria-label={mini ? L("توسيع القائمة", "Expand the menu") : L("تصغير القائمة", "Collapse the menu")}
      >
        <Icon name="chevron" size={15} className={mini ? "" : "rotate-180"} />
        {!mini && L("تصغير القائمة", "Collapse")}
      </button>
    </aside>
  );
}
