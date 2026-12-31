"use client";
import Link from "next/link";
import { TIMEFRAMES, type Timeframe } from "@tradingworld/shared";
import { api } from "@/lib/api";
import { call } from "@/lib/client";
import { currentSubscription, disablePush, enablePush, pushSupported } from "@/lib/push";
import { useApi, useMounted } from "@/hooks/useApi";
import { useParam } from "@/hooks/useParam";
import { useApp } from "@/store/useApp";
import { useEffect, useState } from "react";
import type { NotificationSettings } from "@/lib/api";
import {
  Badge,
  Card,
  Checks,
  confirm,
  Field,
  Loading,
  Note,
  PageHead,
  Private,
  Segments,
  Switch,
  Tabs,
  toast,
  useAction,
  useL,
} from "../ui/kit";
import { SymbolSelect, TimeframeSelect } from "../ui/form";
import { ZoneSelect } from "../tools/Calculators";
import { CURRENCIES } from "../tools/RiskCalculator";
import { SecurityPanel } from "./Security";
import { SyncPanel } from "./SyncView";

interface Saved {
  currency?: string;
  dailyFocus?: boolean;
  ai?: { memory?: boolean; personal?: boolean; history?: boolean };
  nyPeriod?: { split: number };
  searchHistory?: boolean;
}
function useSaved() {
  const token = useApp((s) => s.token);
  const q = useApi<{ settings: Saved }>(token ? "/settings" : null);
  const { run } = useAction();
  const set = (p: Saved) => {
    q.setData((d) => ({ settings: { ...d?.settings, ...p } }));
    void run(() => call("PATCH", "/settings", p));
  };
  return { s: q.data?.settings ?? {}, set, token };
}
export function AppearancePanel() {
  const { L } = useL();
  const s = useApp();
  const mounted = useMounted();
  if (!mounted) return <Loading rows={2} />;
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card title={L("المظهر واللغة", "Look and language")} icon="sun">
        <div className="space-y-4">
          <Field label={L("اللغة", "Language")}>
            <Segments
              label={L("اللغة", "Language")}
              value={s.locale}
              onChange={s.setLocale}
              items={[
                { id: "ar", label: "العربية" },
                { id: "en", label: "English" },
              ]}
            />
          </Field>
          <Field label={L("الثيم", "Theme")}>
            <Segments
              label={L("الثيم", "Theme")}
              value={s.theme}
              onChange={s.setTheme}
              items={[
                { id: "night", label: L("أسود وذهبي", "Black and gold") },
                { id: "day", label: L("نهاري", "Light") },
                { id: "system", label: L("حسب الجهاز", "Device") },
              ]}
            />
          </Field>
          <Field label={L("ألوان الصعود والهبوط", "Up and down colours")}>
            <Segments
              label={L("ألوان الشارت", "Chart colours")}
              value={s.palette}
              onChange={s.setPalette}
              items={[
                { id: "gold", label: L("أخضر وأحمر", "Green and red") },
                { id: "kharita", label: L("آمن لعمى الألوان", "Colour-blind safe") },
              ]}
            />
          </Field>
          <Field label={`${L("حجم الخط", "Text size")}: ${Math.round(s.fontScale * 100)}%`}>
            <input
              type="range"
              className="w-full"
              min={0.85}
              max={1.3}
              step={0.05}
              value={s.fontScale}
              onChange={(e) => s.setPrefs({ fontScale: Number(e.target.value) })}
            />
          </Field>
          <Switch
            on={s.reduceMotion}
            onChange={(reduceMotion) => s.setPrefs({ reduceMotion })}
            label={L("تقليل الحركة", "Reduce motion")}
            hint={L("يوقف دوران الكرة والانتقالات.", "Stops the globe and transitions.")}
          />
          <Switch
            on={s.rail === "mini"}
            onChange={(v) => s.setPrefs({ rail: v ? "mini" : "full" })}
            label={L("قائمة جانبية مصغرة", "Compact side menu")}
          />
        </div>
      </Card>
      <Card title={L("الوقت والافتراضيات", "Time and defaults")} icon="clock">
        <div className="space-y-4">
          <Field label={L("المنطقة الزمنية لكل المنصة", "Time zone for the whole platform")}>
            <ZoneSelect value={s.tz || Intl.DateTimeFormat().resolvedOptions().timeZone} onChange={(tz) => s.setPrefs({ tz })} />
          </Field>
          <Switch on={s.clock24} onChange={(clock24) => s.setPrefs({ clock24 })} label={L("نظام 24 ساعة", "24-hour clock")} />
          <div className="grid grid-cols-2 gap-3">
            <Field label={L("الأصل الافتراضي", "Default instrument")}>
              <SymbolSelect value={s.symbol} onChange={s.setSymbol} />
            </Field>
            <Field label={L("الفريم الافتراضي", "Default timeframe")}>
              <TimeframeSelect value={s.timeframe} onChange={(t) => s.setTimeframe(t as Timeframe)} />
            </Field>
          </div>
          <div>
            <span className="label">{L("فريمات شريط الشارت", "Timeframes on the chart's bar")}</span>
            <Checks
              options={TIMEFRAMES.map((t) => ({ id: t, label: t }))}
              value={s.favoriteTimeframes}
              onChange={(v) =>
                v.length > 0 && v.length <= 12 && s.setPrefs({ favoriteTimeframes: TIMEFRAMES.filter((t) => v.includes(t)) })
              }
            />
          </div>
          <Switch on={s.showLowQuality} onChange={s.toggleLowQuality} label={L("إظهار المناطق منخفضة الجودة", "Show low-quality zones")} />
          <Switch
            on={s.showInvalidated}
            onChange={s.toggleInvalidated}
            label={L("إظهار المناطق الملغاة حديثًا", "Show recently invalidated zones")}
          />
          <Link className="btn-line" href="/?edit=1">
            {L("ترتيب بطاقات ورقة اليوم", "Arrange the daily sheet's cards")}
          </Link>
        </div>
      </Card>
    </div>
  );
}
function Notifications() {
  const { L } = useL();
  const token = useApp((s) => s.token)!;
  const q = useApi<NotificationSettings>("/notifications/settings");
  const [here, setHere] = useState(false);
  const { busy, run } = useAction();
  useEffect(
    () =>
      void currentSubscription().then(
        (s) => setHere(!!s),
        () => undefined,
      ),
    [q.data],
  );
  const c = q.data;
  if (!c) return <Loading rows={2} />;
  const push = () =>
    void run(async () => {
      if (here) return void (await disablePush(token));
      const r = await enablePush(token, c.push.publicKey!);
      if (r === "denied")
        throw new Error(
          L(
            "رفض المتصفح الإذن. فعّله من إعدادات الموقع ثم أعد المحاولة.",
            "The browser denied permission. Allow it in site settings and try again.",
          ),
        );
      if (r === "unsupported") throw new Error(L("هذا المتصفح لا يدعم الإشعارات.", "This browser doesn't support notifications."));
      if (r !== "default" && !c.prefs.push) await api.saveNotificationPrefs(token, { push: true });
    }).then(() => q.reload());
  return (
    <Card title={L("الإشعارات", "Notifications")} icon="bell" id="notifications">
      <div className="space-y-4">
        <p className="text-sm text-ink-2">
          {L(
            "التنبيهات والتذكيرات تُفحص على الخادم حتى لو كانت الصفحة مغلقة، وتصلك داخل المنصة دائمًا.",
            "Alerts and reminders are checked on the server even when the page is closed, and always arrive inside the platform.",
          )}
        </p>
        <div className="raised flex flex-wrap items-center gap-3 p-3">
          <span className="min-w-0 flex-1">
            <b>{L("إشعارات المتصفح والهاتف", "Browser and phone")}</b>
            <span className="block text-xs text-ink-3">
              {!c.push.configured
                ? L("غير مهيأة على الخادم بعد", "Not set up on the server yet")
                : !pushSupported()
                  ? L("غير مدعومة في هذا المتصفح", "Not supported in this browser")
                  : `${here ? L("هذا الجهاز مشترك", "This device is subscribed") : L("هذا الجهاز غير مشترك", "This device is not subscribed")} · ${c.push.subscriptions} ${L("أجهزة", "devices")}`}
            </span>
          </span>
          <button className={here ? "btn-ghost" : "btn"} disabled={busy || !c.push.configured || !pushSupported()} onClick={push}>
            {here ? L("إيقاف هنا", "Turn off here") : L("تفعيل هنا", "Enable here")}
          </button>
        </div>
        <Switch
          disabled={busy || !c.email.configured}
          on={c.prefs.email}
          onChange={(email) => void run(() => api.saveNotificationPrefs(token, { email })).then(() => q.reload())}
          label={L("نسخة إلى البريد", "Copy by email")}
          hint={
            c.email.configured
              ? (c.email.address ?? undefined)
              : L("البريد غير مهيأ على الخادم بعد", "Email isn't set up on the server yet")
          }
        />
        <button
          className="btn-line"
          disabled={busy}
          onClick={() =>
            void run(() => api.testNotification(token)).then(
              (r) =>
                r &&
                toast(
                  r.notification.deliveries.map((x) => `${x.channel}: ${x.status}`).join(" · ") ||
                    L("وصل داخل المنصة", "Delivered inside the platform"),
                  "up",
                ),
            )
          }
        >
          {L("إشعار تجريبي", "Send a test")}
        </button>
      </div>
    </Card>
  );
}
function Assistant() {
  const { L } = useL();
  const { s, set } = useSaved();
  const ai = s.ai ?? {};
  const put = (p: Saved["ai"]) => set({ ai: { ...ai, ...p } });
  return (
    <Card title={L("الذكاء الاصطناعي وبياناتك", "The assistant and your data")} icon="spark">
      <div className="space-y-4">
        <Switch
          on={!!ai.memory}
          onChange={(memory) => put({ memory })}
          label={L("استخدام ذاكرة المتداول", "Use my trader memory")}
          hint={L(
            "يقرأ فقط العناصر التي سمحت بها واحدًا واحدًا. الإيقاف يسري فورًا.",
            "Reads only the items you allowed one by one. Turning it off takes effect at once.",
          )}
        />
        <Switch
          on={!!ai.personal}
          onChange={(personal) => put({ personal })}
          label={L("السماح بمراجعة رسوماتي وسجلي", "Allow review of my drawings and journal")}
          hint={L(
            "مطلوب لمراجعة تحليلك. لا يحذف رسوماتك ولا يعدلها.",
            "Needed to review your analysis. It never deletes or changes your drawings.",
          )}
        />
        <Switch
          on={ai.history !== false}
          onChange={(history) => put({ history })}
          label={L("حفظ سجل المحادثة", "Keep the conversation history")}
        />
        <Link className="btn-line" href="/memory">
          {L("إدارة الذاكرة", "Manage memory")}
        </Link>
      </div>
    </Card>
  );
}
function General() {
  const { L } = useL();
  const { s, set, token } = useSaved();
  const reset = async () => {
    if (
      !(await confirm({
        title: L("استرجاع الإعدادات الافتراضية؟", "Restore defaults?"),
        text: L("تعود التفضيلات فقط. بياناتك وتحليلاتك لا تتأثر.", "Only preferences go back. Your data and analyses aren't touched."),
        yes: L("استرجاع", "Restore"),
      }))
    )
      return;
    const a = useApp.getState();
    a.setLocale("ar");
    a.setTheme("night");
    a.setPalette("gold");
    a.setPrefs({
      rail: "full",
      fontScale: 1,
      reduceMotion: false,
      tz: "",
      clock24: true,
      favoriteTimeframes: ["1m", "5m", "15m", "1h", "4h", "1d"],
    });
    toast(L("استُرجعت الإعدادات", "Defaults restored"), "up");
  };
  return (
    <Card title={L("تفضيلات عامة", "General preferences")} icon="settings">
      <div className="space-y-4">
        {token && (
          <>
            <Field label={L("العملة", "Currency")}>
              <select className="input" value={s.currency ?? "USD"} onChange={(e) => set({ currency: e.target.value })}>
                {CURRENCIES.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </Field>
            <Switch
              on={!!s.dailyFocus}
              onChange={(dailyFocus) => set({ dailyFocus })}
              label={L("وضع التركيز في ورقة اليوم", "Focus mode on the daily sheet")}
              hint={L("يظهر الخطة والمخاطر والجلسات فقط.", "Shows only the plan, risk and sessions.")}
            />
            <Switch
              on={s.searchHistory !== false}
              onChange={(searchHistory) => set({ searchHistory })}
              label={L("حفظ سجل البحث", "Keep search history")}
            />
          </>
        )}
        <button className="btn-ghost" onClick={() => void reset()}>
          {L("استرجاع الإعدادات الافتراضية", "Restore defaults")}
        </button>
      </div>
    </Card>
  );
}
export function SettingsView() {
  const { L } = useL();
  const token = useApp((s) => s.token);
  const [tab, setTab] = useParam("tab");
  const cur = tab ?? "look";
  return (
    <>
      <PageHead
        icon="settings"
        title={L("الإعدادات", "Settings")}
        sub={L(
          "مكان واحد للمظهر والوقت والبيانات والتنبيهات والذكاء والخصوصية.",
          "One place for look, time, data, notifications, the assistant and privacy.",
        )}
      />
      <Tabs
        value={cur}
        onChange={(t) => setTab(t === "look" ? undefined : t)}
        items={[
          { id: "look", label: L("المظهر والوقت", "Look and time"), icon: "sun" },
          { id: "general", label: L("عام", "General"), icon: "settings" },
          { id: "notifications", label: L("الإشعارات", "Notifications"), icon: "bell" },
          { id: "ai", label: L("الذكاء الاصطناعي", "Assistant"), icon: "spark" },
          { id: "sync", label: L("المزامنة", "Sync"), icon: "sync" },
          { id: "security", label: L("الأمان", "Security"), icon: "shield" },
        ]}
      />
      <div className="mt-4">
        {cur === "look" && <AppearancePanel />}
        {cur === "general" && <General />}
        {cur !== "look" && cur !== "general" && (
          <Private>
            {cur === "notifications" && <Notifications />}
            {cur === "ai" && <Assistant />}
            {cur === "sync" && <SyncPanel />}
            {cur === "security" && <SecurityPanel />}
          </Private>
        )}
      </div>
      {cur === "look" && (
        <p className="mt-4 text-xs text-ink-3">
          {token ? (
            <Badge tone="up">{L("تُحفظ على حسابك وتصل كل أجهزتك", "Saved to your account, on all your devices")}</Badge>
          ) : (
            <Note>
              {L("تُحفظ على هذا الجهاز. سجّل الدخول لتصل كل أجهزتك.", "Saved on this device. Sign in to have them on all your devices.")}
            </Note>
          )}
        </p>
      )}
    </>
  );
}
