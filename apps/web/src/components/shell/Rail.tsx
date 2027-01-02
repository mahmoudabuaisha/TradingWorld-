"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ATLASES, atlasForRoute, isStaff, moduleForRoute, type AtlasId } from "@tradingworld/shared";
import { useApp } from "@/store/useApp";
import { useMounted } from "@/hooks/useApi";
import { Icon } from "../Icon";
import { BrandMark } from "../auth/BrandMark";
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
  // the open area: gold words and a thin mark on its edge. Nothing else in the menu is gold
  const row = "flex min-h-[40px] w-full items-center gap-3 px-3 text-sm";
  const tone = (on: boolean) =>
    `relative flex items-center rounded transition ${
      on
        ? "font-semibold text-accent-ink before:absolute before:inset-y-2 before:-start-2 before:w-[2px] before:bg-accent"
        : "text-ink-2 hover:bg-hover hover:text-ink"
    }`;
  return (
    <aside className="sticky top-[var(--strip-h)] z-30 hidden h-[calc(100vh-var(--strip-h))] w-[var(--rail-w)] flex-none flex-col border-e border-hair bg-sheet md:flex">
      <Link
        href="/"
        className={`flex h-[var(--bar-h)] flex-none items-center gap-3 border-b border-hair ${mini ? "justify-center" : "px-4"}`}
        title="TraderWorld"
      >
        <BrandMark size={mini ? 32 : 34} />
        {!mini && <span className="text-[13px] font-semibold tracking-[0.16em]">TRADERWORLD</span>}
      </Link>
      <nav className="min-h-0 flex-1 overflow-y-auto p-2" aria-label={L("القائمة الرئيسية", "Main menu")}>
        {areas.map((a) => {
          const list = visibleModules(a.id, role);
          const on = active === a.id;
          return (
            <div key={a.id} className="mb-0.5">
              <div className={tone(on)}>
                <Link
                  href={a.route}
                  className={`${row} ${mini ? "justify-center px-0" : ""}`}
                  title={ar ? a.nameAr : a.nameEn}
                  aria-current={on && list[0]?.id === current ? "page" : undefined}
                >
                  <Icon name={AREA_ICONS[a.id]} size={20} />
                  <span className={mini ? "sr-only" : "truncate"}>{ar ? a.nameAr : a.nameEn}</span>
                </Link>
                {!mini && list.length > 1 && (
                  <button
                    type="button"
                    className="grid h-10 w-9 flex-none place-items-center text-ink-2 hover:text-ink"
                    onClick={() => setOpen((o) => (o === a.id ? undefined : a.id))}
                    aria-expanded={open === a.id}
                    aria-label={`${L("أقسام", "Sections of")} ${ar ? a.nameAr : a.nameEn}`}
                  >
                    <Icon name="down" size={14} className={open === a.id ? "rotate-180" : ""} />
                  </button>
                )}
              </div>
              {!mini && open === a.id && list.length > 1 && (
                <ul className="mb-2 ms-[21px] border-s border-hair ps-2">
                  {list.map((m) => (
                    <li key={m.id}>
                      <Link
                        href={m.route}
                        aria-current={current === m.id ? "page" : undefined}
                        className={`flex min-h-[32px] items-center rounded px-2.5 text-[13px] transition ${current === m.id ? "bg-hover font-medium text-ink" : "text-ink-2 hover:bg-hover hover:text-ink"}`}
                      >
                        <span className="truncate">{ar ? m.nameAr : m.nameEn}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
        <div className={tone(pathname.startsWith("/settings"))}>
          <Link
            href="/settings"
            className={`${row} ${mini ? "justify-center px-0" : ""}`}
            title={L("الإعدادات", "Settings")}
            aria-current={pathname.startsWith("/settings") ? "page" : undefined}
          >
            <Icon name="settings" size={20} />
            <span className={mini ? "sr-only" : ""}>{L("الإعدادات", "Settings")}</span>
          </Link>
        </div>
      </nav>
      <button
        type="button"
        onClick={() => setPrefs({ rail: mini ? "full" : "mini" })}
        className="flex min-h-[40px] flex-none items-center justify-center gap-2 border-t border-hair text-xs text-ink-2 transition hover:text-ink"
        aria-label={mini ? L("توسيع القائمة", "Expand the menu") : L("تصغير القائمة", "Collapse the menu")}
      >
        <Icon name="chevron" size={15} className={mini ? "" : "rotate-180"} />
        {!mini && L("تصغير القائمة", "Collapse")}
      </button>
    </aside>
  );
}
