"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ATLASES, atlasForRoute, isStaff } from "@tradingworld/shared";
import { useApp } from "@/store/useApp";
import { useMounted } from "@/hooks/useApi";
import { Icon, type IconName } from "../Icon";
import { Dialog, useL } from "../ui/kit";
import { AREA_ICONS, visibleModules } from "./nav";

/** Phone navigation: four areas, and "more" with every section. */
export function MobileBar() {
  const { ar, L } = useL();
  const user = useApp((s) => s.user);
  const pathname = usePathname();
  const mounted = useMounted();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [pathname]);
  const active = atlasForRoute(pathname)?.id;
  const primary = ATLASES.filter((a) => ["home", "analysis", "journal", "learn"].includes(a.id));
  const role = mounted ? user?.role : undefined;
  return (
    <>
      <nav
        className="no-print sticky bottom-0 z-20 grid grid-cols-5 border-t border-hair bg-sheet md:hidden"
        style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}
        aria-label={L("التنقل", "Navigation")}
      >
        {primary.map((a) => (
          <Link
            key={a.id}
            href={a.route}
            aria-current={active === a.id ? "page" : undefined}
            className={`flex min-h-[56px] flex-col items-center justify-center gap-1 text-[11px] ${active === a.id ? "text-accent-ink" : "text-ink-2"}`}
          >
            <Icon name={AREA_ICONS[a.id]} size={20} />
            {ar ? a.nameAr : a.nameEn}
          </Link>
        ))}
        <button
          onClick={() => setOpen(true)}
          className="flex min-h-[56px] flex-col items-center justify-center gap-1 text-[11px] text-ink-2"
        >
          <Icon name="menu" size={20} />
          {L("المزيد", "More")}
        </button>
      </nav>
      {open && (
        <Dialog title={L("كل الأقسام", "All sections")} icon="grid" onClose={() => setOpen(false)}>
          {ATLASES.filter((a) => a.id !== "admin" || isStaff(role)).map((a) => (
            <div key={a.id} className="mb-4">
              <h3 className="mb-1.5 flex items-center gap-2 text-sm font-semibold text-accent-ink">
                <Icon name={AREA_ICONS[a.id]} size={16} />
                {ar ? a.nameAr : a.nameEn}
              </h3>
              <div className="grid grid-cols-2 gap-1.5">
                {visibleModules(a.id, role).map((m) => (
                  <Link
                    key={m.id}
                    href={m.route}
                    onClick={() => setOpen(false)}
                    className="tile flex min-h-[42px] items-center gap-2 !p-2.5 text-[13px]"
                  >
                    <Icon name={m.icon as IconName} size={16} className="text-accent" />
                    <span className="truncate">{ar ? m.nameAr : m.nameEn}</span>
                  </Link>
                ))}
              </div>
            </div>
          ))}
        </Dialog>
      )}
    </>
  );
}
