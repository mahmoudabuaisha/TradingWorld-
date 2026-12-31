"use client";
import { useMemo, useState } from "react";
import { renderSVG } from "uqr";
import { call, download } from "@/lib/client";
import { useApi } from "@/hooks/useApi";
import { useApp } from "@/store/useApp";
import { Icon } from "../Icon";
import { Badge, Card, confirm, Dialog, Field, Loading, Note, toast, useAction, useDates, useL } from "../ui/kit";
import { IconBtn } from "../work/parts";

function Password({ onClose }: { onClose: () => void }) {
  const { L } = useL();
  const [f, setF] = useState({ current: "", next: "", again: "" });
  const { busy, run } = useAction();
  const bad = f.again !== "" && f.again !== f.next;
  const row = (k: keyof typeof f, a: string, e: string, auto: string, error?: string) => (
    <Field label={L(a, e)} error={error}>
      <input className="input" type="password" autoComplete={auto} value={f[k]} onChange={(x) => setF({ ...f, [k]: x.target.value })} />
    </Field>
  );
  return (
    <Dialog
      title={L("تغيير كلمة المرور", "Change password")}
      icon="key"
      onClose={onClose}
      footer={
        <button
          className="btn"
          disabled={busy || !f.current || f.next.length < 8 || f.again !== f.next}
          onClick={() =>
            void run(
              () => call<{ ended: number }>("PUT", "/account/password", { current: f.current, next: f.next }),
              L("تغيّرت كلمة المرور وأُنهيت الجلسات الأخرى", "Password changed; other sessions ended"),
            ).then((r) => r && onClose())
          }
        >
          {L("تغيير", "Change")}
        </button>
      }
    >
      <div className="space-y-3">
        {row("current", "الحالية", "Current", "current-password")}
        {row("next", "الجديدة (8 أحرف على الأقل)", "New (at least 8 characters)", "new-password")}
        {row("again", "تأكيد الجديدة", "Confirm new", "new-password", bad ? L("غير متطابقة", "They don't match") : undefined)}
      </div>
    </Dialog>
  );
}
function TwoFactor({ on, onClose, onDone }: { on: boolean; onClose: () => void; onDone: (on: boolean) => void }) {
  const { L } = useL();
  // decided when the dialog opens: turning it on must not swap this dialog before the recovery codes were read
  const [turningOff] = useState(on);
  const [setup, setSetup] = useState<{ secret: string; uri: string }>();
  const [code, setCode] = useState("");
  const [pass, setPass] = useState("");
  const [recovery, setRecovery] = useState<string[]>();
  const { busy, run } = useAction();
  const qr = useMemo(() => setup && renderSVG(setup.uri, { border: 2 }), [setup]);
  if (turningOff)
    return (
      <Dialog
        title={L("إيقاف التحقق بخطوتين", "Turn off two-step verification")}
        icon="shield"
        onClose={onClose}
        footer={
          <button
            className="btn-danger"
            disabled={busy || !pass}
            onClick={() =>
              void run(() => call("POST", "/account/2fa/disable", { password: pass }), L("أُوقف", "Turned off")).then(
                (r) => r && (onDone(false), onClose()),
              )
            }
          >
            {L("إيقاف", "Turn off")}
          </button>
        }
      >
        <Field label={L("كلمة المرور", "Password")}>
          <input className="input" type="password" autoComplete="current-password" value={pass} onChange={(e) => setPass(e.target.value)} />
        </Field>
      </Dialog>
    );
  return (
    <Dialog title={L("التحقق بخطوتين", "Two-step verification")} icon="shield" onClose={onClose}>
      {recovery ? (
        <div className="space-y-3">
          <Note tone="gold">
            {L(
              "احفظ رموز الاسترداد الآن. كل رمز يعمل مرة واحدة إن فقدت هاتفك، ولن تظهر مجددًا.",
              "Save these recovery codes now. Each works once if you lose your phone, and they won't be shown again.",
            )}
          </Note>
          <pre className="matte num grid grid-cols-2 gap-2 p-4 text-center" dir="ltr">
            {recovery.map((c) => (
              <span key={c}>{c}</span>
            ))}
          </pre>
          <div className="flex gap-2">
            <button
              className="btn-line flex-1"
              onClick={() => void navigator.clipboard?.writeText(recovery.join("\n")).then(() => toast(L("نُسخت", "Copied"), "up"))}
            >
              {L("نسخ", "Copy")}
            </button>
            <button className="btn flex-1" onClick={onClose}>
              {L("حفظتها", "I saved them")}
            </button>
          </div>
        </div>
      ) : !setup ? (
        <div className="space-y-4">
          <p className="text-sm leading-7 text-ink-2">
            {L(
              "تحتاج تطبيق رموز مثل Google Authenticator أو Authy. عند كل دخول يُطلب رمز من 6 أرقام بعد كلمة المرور.",
              "You need a codes app such as Google Authenticator or Authy. Each sign-in then asks for a 6-digit code after the password.",
            )}
          </p>
          <button
            className="btn w-full"
            disabled={busy}
            onClick={() =>
              void run(() => call<{ secret: string; uri: string }>("POST", "/account/2fa/setup", {})).then((r) => r && setSetup(r))
            }
          >
            {L("ابدأ", "Start")}
          </button>
        </div>
      ) : (
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            void run(() => call<{ recovery: string[] }>("POST", "/account/2fa/enable", { code })).then(
              (r) => r && (setRecovery(r.recovery), onDone(true)),
            );
          }}
        >
          <p className="text-sm text-ink-2">
            {L(
              "امسح الرمز بالتطبيق، أو افتح الرابط من هاتفك، أو اكتب المفتاح يدويًا.",
              "Scan with the app, open the link on your phone, or type the key by hand.",
            )}
          </p>
          <div className="mx-auto w-48 overflow-hidden rounded bg-white p-1" dangerouslySetInnerHTML={{ __html: qr ?? "" }} />
          <a className="btn-line w-full sm:hidden" href={setup.uri}>
            {L("افتح في التطبيق", "Open in the app")}
          </a>
          <p className="num select-all break-all text-center text-sm" dir="ltr">
            {setup.secret.match(/.{1,4}/g)?.join(" ")}
          </p>
          <Field label={L("الرمز من التطبيق", "Code from the app")}>
            <input
              className="input num text-center text-xl tracking-[0.4em]"
              dir="ltr"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
            />
          </Field>
          <button className="btn w-full" disabled={busy || code.length !== 6}>
            {L("تفعيل", "Turn on")}
          </button>
        </form>
      )}
    </Dialog>
  );
}
const ACTIONS: Record<string, [string, string]> = {
  "user.login": ["تسجيل دخول", "Signed in"],
  "user.login.failed": ["محاولة دخول فاشلة", "Failed sign-in"],
  "user.password.change": ["تغيير كلمة المرور", "Password changed"],
  "user.password.reset": ["استعادة كلمة المرور", "Password reset"],
  "user.2fa.on": ["تفعيل التحقق بخطوتين", "Two-step turned on"],
  "user.2fa.off": ["إيقاف التحقق بخطوتين", "Two-step turned off"],
  "user.session.end": ["إنهاء جلسات", "Sessions ended"],
  "admin.user.role": ["تغيير دورك من الإدارة", "Your role was changed"],
  "admin.user.plan": ["تغيير باقتك من الإدارة", "Your plan was changed"],
  "admin.user.status": ["تغيير حالة حسابك", "Your account status was changed"],
};
const device = (ua: string) => {
  const os = /iPhone|iPad/.test(ua)
    ? "iOS"
    : /Android/.test(ua)
      ? "Android"
      : /Mac OS/.test(ua)
        ? "macOS"
        : /Windows/.test(ua)
          ? "Windows"
          : /Linux/.test(ua)
            ? "Linux"
            : "";
  const br = /Edg\//.test(ua)
    ? "Edge"
    : /OPR\//.test(ua)
      ? "Opera"
      : /Chrome\//.test(ua)
        ? "Chrome"
        : /Firefox\//.test(ua)
          ? "Firefox"
          : /Safari\//.test(ua)
            ? "Safari"
            : "";
  return [br, os].filter(Boolean).join(" · ") || ua.slice(0, 40) || "—";
};
/** Part 12 of the profile: password, two steps, devices, security log, own data. */
export function SecurityPanel() {
  const { L } = useL();
  const d = useDates();
  const { user, token, remember, setAuth } = useApp();
  const [open, setOpen] = useState<"pass" | "2fa" | "delete">();
  const [pass, setPass] = useState("");
  const sessions = useApi<{
    sessions: { id: string; device?: string; ip?: string; createdAt: number; lastSeenAt: number; current: boolean }[];
  }>("/account/sessions");
  const log = useApi<{ entries: { at: number; action: string }[] }>("/account/security-log");
  const { busy, run } = useAction();
  const on = !!user?.twoFactor;
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card title={L("الدخول إلى الحساب", "Signing in")} icon="lock">
        <div className="divide-y divide-hair">
          <div className="flex items-center gap-3 py-3">
            <Icon name="key" size={18} className="text-accent" />
            <span className="flex-1">{L("كلمة المرور", "Password")}</span>
            <button className="btn-line" onClick={() => setOpen("pass")}>
              {L("تغيير", "Change")}
            </button>
          </div>
          <div className="flex items-center gap-3 py-3">
            <Icon name="shield" size={18} className="text-accent" />
            <span className="flex-1">
              {L("التحقق بخطوتين", "Two-step verification")}{" "}
              <Badge tone={on ? "up" : "warn"}>{on ? L("مفعّل", "On") : L("متوقف", "Off")}</Badge>
            </span>
            <button className={on ? "btn-ghost" : "btn"} onClick={() => setOpen("2fa")}>
              {on ? L("إيقاف", "Turn off") : L("تفعيل", "Turn on")}
            </button>
          </div>
        </div>
      </Card>
      <Card
        title={L("الأجهزة والجلسات", "Devices and sessions")}
        icon="monitor"
        actions={
          (sessions.data?.sessions.length ?? 0) > 1 && (
            <button
              className="btn-ghost"
              disabled={busy}
              onClick={() =>
                void run(() => call("DELETE", "/account/sessions/others"), L("أُنهيت الجلسات الأخرى", "Other sessions ended")).then(() =>
                  sessions.reload(),
                )
              }
            >
              {L("إنهاء الأخرى", "End others")}
            </button>
          )
        }
      >
        {!sessions.data ? (
          <Loading rows={1} />
        ) : (
          <ul className="space-y-2">
            {sessions.data.sessions.map((s) => (
              <li key={s.id} className="raised flex items-center gap-3 px-3 py-2">
                <Icon name={/iPhone|Android/.test(s.device ?? "") ? "phone" : "monitor"} size={17} className="text-ink-3" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm">{device(s.device ?? "")}</span>
                  <span className="num text-xs text-ink-3" dir="ltr">
                    {s.ip} · {d.full(s.lastSeenAt)}
                  </span>
                </span>
                {s.current ? (
                  <Badge tone="up">{L("هذا الجهاز", "This device")}</Badge>
                ) : (
                  <IconBtn
                    icon="logout"
                    label={L("إنهاء الجلسة", "End session")}
                    onClick={() => void run(() => call("DELETE", `/account/sessions/${s.id}`)).then(() => sessions.reload())}
                  />
                )}
              </li>
            ))}
            {!sessions.data.sessions.length && (
              <p className="text-sm text-ink-3">
                {L("سجّل الدخول من جديد لتظهر أجهزتك هنا.", "Sign in again for your devices to appear here.")}
              </p>
            )}
          </ul>
        )}
      </Card>
      <Card title={L("سجل الأمان", "Security log")} icon="history">
        {!log.data ? (
          <Loading rows={1} />
        ) : log.data.entries.length ? (
          <ul className="max-h-64 space-y-1.5 overflow-y-auto text-sm">
            {log.data.entries.map((e, i) => (
              <li key={i} className="flex justify-between gap-3">
                <span className={e.action.includes("failed") ? "text-down-ink" : ""}>
                  {ACTIONS[e.action] ? L(...ACTIONS[e.action]!) : e.action}
                </span>
                <span className="text-xs text-ink-3">{d.full(e.at)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-ink-3">{L("لا أحداث بعد.", "No events yet.")}</p>
        )}
      </Card>
      <Card title={L("بياناتك", "Your data")} icon="download">
        <p className="text-sm leading-7 text-ink-2">
          {L(
            "ملف JSON واحد فيه كل ما حفظته: السجل والديمو والتحليلات والملاحظات والإعدادات، مع عدد كل نوع للتحقق.",
            "One JSON file with everything you saved: journal, demo, analyses, notes and settings, with a count of each kind to check against.",
          )}
        </p>
        <button
          className="btn-line mt-3"
          disabled={busy}
          onClick={() => void run(() => download("/account/export", "traderworld-data.json"))}
        >
          <Icon name="download" size={15} />
          {L("تنزيل بياناتي", "Download my data")}
        </button>
        <div className="mt-5 border-t border-hair pt-4">
          <button className="btn-danger" onClick={() => setOpen("delete")}>
            {L("حذف الحساب", "Delete account")}
          </button>
        </div>
      </Card>
      {open === "pass" && <Password onClose={() => setOpen(undefined)} />}
      {open === "2fa" && (
        <TwoFactor on={on} onClose={() => setOpen(undefined)} onDone={(v) => user && setAuth(token, { ...user, twoFactor: v }, remember)} />
      )}
      {open === "delete" && (
        <Dialog
          title={L("حذف الحساب نهائيًا", "Delete the account for good")}
          icon="warning"
          onClose={() => setOpen(undefined)}
          footer={
            <button
              className="btn-danger"
              disabled={busy || !pass}
              onClick={() =>
                void confirm({
                  title: L("تأكيد أخير", "One last check"),
                  text: L("تُحذف كل بياناتك ولا يمكن استرجاعها.", "All your data is deleted and can't be recovered."),
                  yes: L("احذف حسابي", "Delete my account"),
                  danger: true,
                }).then(
                  (ok) =>
                    ok &&
                    void run(() => call("POST", "/account/delete", { password: pass })).then((r) => {
                      if (!r) return;
                      setAuth();
                      window.location.assign("/login");
                    }),
                )
              }
            >
              {L("حذف", "Delete")}
            </button>
          }
        >
          <Note tone="down">{L("نزّل بياناتك أولًا إن كنت تحتاجها.", "Download your data first if you need it.")}</Note>
          <Field label={L("كلمة المرور", "Password")} className="mt-3">
            <input
              className="input"
              type="password"
              autoComplete="current-password"
              value={pass}
              onChange={(e) => setPass(e.target.value)}
            />
          </Field>
        </Dialog>
      )}
    </div>
  );
}
