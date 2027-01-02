"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ATLASES, atlasForRoute, isStaff } from "@tradingworld/shared";
import { useApp } from "@/store/useApp";
import { useMounted } from "@/hooks/useApi";
import { Icon } from "../Icon";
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
            className={`flex min-h-[56px] flex-col items-center justify-center gap-0.5 text-xs ${active === a.id ? "text-accent-ink" : "text-ink-2"}`}
          >
            <Icon name={AREA_ICONS[a.id]} size={20} />
            {ar ? a.nameAr : a.nameEn}
          </Link>
        ))}
        <button onClick={() => setOpen(true)} className="flex min-h-[56px] flex-col items-center justify-center gap-0.5 text-xs text-ink-2">
          <Icon name="menu" size={20} />
          {L("المزيد", "More")}
        </button>
      </nav>
      {open && (
        <Dialog title={L("كل الأقسام", "All sections")} onClose={() => setOpen(false)}>
          {ATLASES.filter((a) => a.id !== "admin" || isStaff(role)).map((a) => (
            <div key={a.id} className="border-t border-hair py-3 first:border-0 first:pt-0">
              <h3 className={`mb-1 flex items-center gap-2.5 text-sm font-semibold ${active === a.id ? "text-accent-ink" : "text-ink"}`}>
                <Icon name={AREA_ICONS[a.id]} size={18} />
                {ar ? a.nameAr : a.nameEn}
              </h3>
              <div className="grid grid-cols-2 gap-x-3">
                {visibleModules(a.id, role).map((m) => (
                  <Link
                    key={m.id}
                    href={m.route}
                    onClick={() => setOpen(false)}
                    className="flex min-h-[44px] items-center text-sm text-ink-2 hover:text-ink"
                  >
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
