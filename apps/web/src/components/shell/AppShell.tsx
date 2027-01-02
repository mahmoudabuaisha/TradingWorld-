"use client";
import { Suspense, useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { useApp, applyTheme, applyPalette } from "@/store/useApp";
import { DISCLAIMER } from "@tradingworld/shared";
import { Rail } from "./Rail";
import { SheetBar } from "./SheetBar";
import { MobileBar } from "./MobileBar";
import { SessionBar } from "./SessionBar";
import { CommandBar } from "../CommandBar";
import { ConfirmHost, Loading, Toasts } from "../ui/kit";
import { ConflictHost } from "../ui/ConflictHost";
import { TimerHost } from "../tools/TimerHost";
import { usePrefsSync } from "@/hooks/usePrefsSync";
import { useOnline } from "@/hooks/useOnline";

/** The frame of every page: the trading day on top, the menu on the start side, the bar, the page, the disclaimer under it. */
export function AppShell({ children }: { children: React.ReactNode }) {
  const { locale, theme, palette } = useApp();
  const pathname = usePathname();
  const [cmdOpen, setCmdOpen] = useState(false);
  usePrefsSync();
  const online = useOnline();

  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = locale === "ar" ? "rtl" : "ltr";
  }, [locale]);
  useEffect(() => {
    applyTheme(theme);
  }, [theme]);
  useEffect(() => {
    applyPalette(palette);
  }, [palette]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCmdOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  useEffect(() => {
    setCmdOpen(false);
  }, [pathname]);

  // the sign-in screen is its own full-bleed stage
  if (pathname === "/login") return <Suspense>{children}</Suspense>;

  return (
    <div className="flex min-h-screen flex-col">
      <a href="#main" className="skip">
        {locale === "ar" ? "تخطي إلى المحتوى" : "Skip to content"}
      </a>
      <SessionBar />
      <div className="flex min-h-0 flex-1">
        <Rail />
        <div className="flex min-w-0 flex-1 flex-col">
          <SheetBar onSearch={() => setCmdOpen(true)} />
          {!online && (
            <p role="status" className="border-b border-hair bg-warn-wash px-3 py-2 text-sm text-warn-ink md:px-6">
              {locale === "ar"
                ? "لا يوجد اتصال. الأسعار المعروضة متوقفة عند آخر قراءة، وتعود وحدها مع عودة الاتصال."
                : "No connection. Prices on screen stopped at their last reading and resume when you are back online."}
            </p>
          )}
          <main id="main" key={pathname} className="mx-auto w-full max-w-[1680px] flex-1 px-3 py-4 md:px-6 md:py-6">
            <Suspense fallback={<Loading />}>{children}</Suspense>
          </main>
          <footer className="hidden border-t border-hair px-6 py-2.5 text-xs text-ink-3 md:block">{DISCLAIMER[locale]}</footer>
          <MobileBar />
        </div>
      </div>
      {cmdOpen && <CommandBar onClose={() => setCmdOpen(false)} />}
      <ConfirmHost />
      <ConflictHost />
      <TimerHost />
      <Toasts />
    </div>
  );
}
