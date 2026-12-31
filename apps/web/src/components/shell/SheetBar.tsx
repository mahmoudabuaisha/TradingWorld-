"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { moduleForRoute, ROLE_LABELS, sessionState, type Role } from "@tradingworld/shared";
import { useApp } from "@/store/useApp";
import { useMounted } from "@/hooks/useApi";
import { call } from "@/lib/client";
import { Icon, type IconName } from "../Icon";
import { useUnread } from "../NotificationInbox";
import { BrandMark } from "../auth/BrandMark";
import { Avatar } from "../ui/files";
import { useDates, useL } from "../ui/kit";

export function useNow(every = 1000) {
  const [now, set] = useState<number>();
  useEffect(() => {
    set(Date.now());
    const t = setInterval(() => set(Date.now()), every);
    return () => clearInterval(t);
  }, [every]);
  return now;
}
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
/** Where you are, the search, the clock and the open session, notifications, the account. */
export function SheetBar({ onSearch }: { onSearch: () => void }) {
  const { ar, L, T } = useL();
  const { setLocale, theme, setTheme, user, token } = useApp();
  const unread = useUnread(token);
  const pathname = usePathname();
  const router = useRouter();
  const now = useNow();
  const mounted = useMounted();
  const d = useDates();
  const [menu, setMenu] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const m = moduleForRoute(pathname);
  const s = now ? sessionState(now) : undefined;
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
    <Link href={href} className="flex min-h-[38px] items-center gap-2.5 rounded px-3 text-sm text-ink-2 hover:bg-hover hover:text-ink">
      <Icon name={icon} size={16} />
      {text}
    </Link>
  );
  return (
    <header className="sticky top-0 z-20 flex h-[var(--bar-h)] items-center gap-3 border-b border-hair bg-sheet/95 px-3 backdrop-blur md:px-5">
      <Link href="/" className="md:hidden" aria-label="TraderWorld">
        <BrandMark size={38} />
      </Link>
      <div className="min-w-0 flex-1 truncate text-[15px] font-semibold lg:flex-none lg:basis-56">
        {m ? (ar ? m.nameAr : m.nameEn) : "TraderWorld"}
      </div>
      <button onClick={onSearch} className="input hidden max-w-md flex-1 items-center justify-between text-ink-3 lg:flex">
        <span className="flex items-center gap-2">
          <Icon name="search" size={16} />
          {L("ابحث في المنصة…", "Search the platform…")}
        </span>
        <span className="kbd">Ctrl K</span>
      </button>
      <div className="ms-auto flex items-center gap-1.5">
        {s && now && (
          <Link href="/tools/sessions" className="hidden items-center gap-2 rounded px-2 py-1 text-xs hover:bg-hover xl:flex">
            <span className="num text-sm font-semibold">{d.time(now)}</span>
            <span className={`badge ${s.market.open ? "" : "text-ink-3"}`} data-tone={s.open.length ? "up" : undefined}>
              {s.open.length
                ? s.open.map((o) => T(o.name)).join(" + ")
                : s.market.open
                  ? L("بين الجلسات", "Between sessions")
                  : L("السوق مغلق", "Market closed")}
            </span>
          </Link>
        )}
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
                <span className="num absolute -end-1 -top-1 min-w-[18px] rounded-full bg-accent px-1 text-center text-[10px] font-semibold leading-[18px] text-on-accent">
                  {unread > 99 ? "99+" : unread}
                </span>
              )}
            </Link>
            <div className="relative" ref={box}>
              <button
                className="flex items-center rounded-full outline-offset-2"
                onClick={() => setMenu((o) => !o)}
                aria-expanded={menu}
                aria-label={L("قائمة الحساب", "Account menu")}
              >
                <Avatar name={user.displayName} own size={36} />
              </button>
              {menu && (
                <div className="card page-in absolute end-0 top-12 w-60 p-2">
                  <div className="mb-1 border-b border-hair px-3 pb-2 pt-1">
                    <p className="truncate font-semibold">{user.displayName}</p>
                    <p className="truncate text-xs text-ink-3">{T(ROLE_LABELS[user.role as Role])}</p>
                  </div>
                  {item("/profile", "user", L("الملف الشخصي", "Profile"))}
                  {item("/settings", "settings", L("الإعدادات", "Settings"))}
                  {item("/plans", "card", L("الباقة", "Plan"))}
                  <button
                    onClick={() => void signOut(router)}
                    className="flex min-h-[38px] w-full items-center gap-2.5 rounded px-3 text-sm text-down-ink hover:bg-hover"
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
