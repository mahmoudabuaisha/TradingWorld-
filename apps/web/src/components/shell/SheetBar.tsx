"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ROLE_LABELS, type Role } from "@tradingworld/shared";
import { useApp } from "@/store/useApp";
import { useMounted } from "@/hooks/useApi";
import { call } from "@/lib/client";
import { Icon, type IconName } from "../Icon";
import { useUnread } from "../NotificationInbox";
import { BrandMark } from "../auth/BrandMark";
import { Avatar } from "../ui/files";
import { useL } from "../ui/kit";

export { useNow } from "./useNow";
export async function signOut(router: { push: (p: string) => void }) {
  const { token, setAuth } = useApp.getState();
  if (token) await call("POST", "/auth/logout", {}).catch(() => undefined);
  setAuth(undefined, undefined);
  // the sign-in screen greets a sign-out with the globe gliding back in
  try {
    sessionStorage.setItem("tw-auth-flash", "signed-out");
  } catch {
    /* storage blocked: no greeting */
  }
  router.push("/login");
}
/** The search, the look, the language, notifications and the account. The page says its own name, the strip above the time. */
export function SheetBar({ onSearch }: { onSearch: () => void }) {
  const { ar, L, T } = useL();
  const { setLocale, theme, setTheme, user, token } = useApp();
  const unread = useUnread(token);
  const pathname = usePathname();
  const router = useRouter();
  const mounted = useMounted();
  const [menu, setMenu] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => setMenu(false), [pathname]);
  useEffect(() => {
    if (!menu) return;
    const off = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !box.current?.contains(e.target as Node)) setMenu(false);
    };
    document.addEventListener("mousedown", off);
    document.addEventListener("keydown", off);
    return () => {
      document.removeEventListener("mousedown", off);
      document.removeEventListener("keydown", off);
    };
  }, [menu]);
  const item = (href: string, icon: IconName, text: string) => (
    <Link href={href} className="flex min-h-[38px] items-center gap-2.5 rounded px-3 text-sm text-ink-2 hover:bg-hair hover:text-ink">
      <Icon name={icon} size={16} />
      {text}
    </Link>
  );
  return (
    <header className="sticky top-0 z-20 flex h-[var(--bar-h)] flex-none items-center gap-2 border-b border-hair bg-field px-3 md:top-[var(--strip-h)] md:px-6">
      <Link href="/" className="flex items-center gap-2.5 md:hidden" aria-label="TraderWorld">
        <BrandMark size={34} />
        <span className="text-[13px] font-semibold tracking-[0.14em]">TRADERWORLD</span>
      </Link>
      <button
        onClick={onSearch}
        className="hidden min-h-[36px] w-full max-w-[360px] items-center justify-between rounded border border-control bg-field px-3 text-sm text-ink-2 transition hover:border-ink-2 lg:flex"
      >
        <span className="flex items-center gap-2">
          <Icon name="search" size={16} />
          {L("ابحث في المنصة", "Search the platform")}
        </span>
        <span className="kbd">Ctrl K</span>
      </button>
      <div className="ms-auto flex items-center gap-1">
        <button className="btn-icon lg:hidden" onClick={onSearch} aria-label={L("بحث", "Search")}>
          <Icon name="search" size={17} />
        </button>
        <button
          className="btn-icon hidden sm:grid"
          onClick={() => setTheme(mounted && theme === "day" ? "night" : "day")}
          aria-label={L("تبديل المظهر الليلي والنهاري", "Switch between dark and light")}
        >
          <Icon name={mounted && theme === "day" ? "moon" : "sun"} size={17} />
        </button>
        <button
          className="btn-icon text-xs font-semibold"
          onClick={() => setLocale(ar ? "en" : "ar")}
          aria-label={ar ? "Switch to English" : "التبديل إلى العربية"}
        >
          {ar ? "EN" : "ع"}
        </button>
        {mounted && user ? (
          <>
            <Link
              href="/alerts#inbox"
              id="bar-bell"
              className="btn-icon relative"
              aria-label={`${L("الإشعارات", "Notifications")}${unread ? ` (${unread})` : ""}`}
            >
              <Icon name="bell" size={17} />
              {unread > 0 && (
                <span className="num absolute -end-1 -top-1 min-w-[18px] rounded-full bg-ink px-1 text-center text-xs font-semibold leading-[18px] text-field">
                  {unread > 99 ? "99+" : unread}
                </span>
              )}
            </Link>
            <div className="relative" ref={box}>
              <button
                className="ms-1 flex items-center rounded-full outline-offset-2"
                onClick={() => setMenu((o) => !o)}
                aria-expanded={menu}
                aria-label={L("قائمة الحساب", "Account menu")}
              >
                <Avatar name={user.displayName} own size={32} />
              </button>
              {menu && (
                <div className="float page-in absolute end-0 top-11 w-60 p-1.5">
                  <div className="mb-1 border-b border-hair px-3 pb-2 pt-1">
                    <p className="truncate font-semibold">{user.displayName}</p>
                    <p className="truncate text-xs text-ink-3">{T(ROLE_LABELS[user.role as Role])}</p>
                  </div>
                  {item("/profile", "user", L("الملف الشخصي", "Profile"))}
                  {item("/settings", "settings", L("الإعدادات", "Settings"))}
                  {item("/plans", "card", L("الباقة", "Plan"))}
                  <button
                    onClick={() => void signOut(router)}
                    className="flex min-h-[38px] w-full items-center gap-2.5 rounded px-3 text-sm text-down-ink hover:bg-hair"
                  >
                    <Icon name="logout" size={16} />
                    {L("تسجيل الخروج", "Sign out")}
                  </button>
                </div>
              )}
            </div>
          </>
        ) : (
          mounted && (
            <Link href="/login" className="btn min-h-[36px] px-3 text-xs">
              {L("تسجيل الدخول", "Sign in")}
            </Link>
          )
        )}
      </div>
    </header>
  );
}
