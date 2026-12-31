"use client";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { DISCLAIMER, SESSION_WINDOWS, sessionsAt } from "@tradingworld/shared";
import { api, type AuthResponse } from "@/lib/api";
import { useApp } from "@/store/useApp";
import { BRAND, BrandMark } from "./BrandMark";
import { GlobeCanvas, type GlobeHandle } from "./GlobeCanvas";
import type { GlobePose, SessionId } from "./GlobeScene";

type View = "login" | "signup" | "forgot" | "sent" | "reset" | "code";
type Layout = "desktop" | "mobile";
type Phase = "idle" | "leaving";
type L = "ar" | "en";

const TEXT = {
  nav: { ar: ["حلّل", "خطّط", "تداول", "تطوّر"], en: ["Analyze", "Plan", "Trade", "Grow"] },
  headline: { ar: ["رحلتك في التداول،", "في مكان واحد"], en: ["Your Trading Journey,", "In One Place"] },
  sub: { ar: ["حلّل الأسواق", "أدر المخاطر", "تابع أداءك"], en: ["Analyze markets", "Manage risk", "Track performance"] },
  edge: { ar: "ابنِ أفضليتك.", en: "Build your edge." },
  title: {
    login: { ar: "تسجيل الدخول", en: "Log In" },
    signup: { ar: "إنشاء حساب", en: "Create Account" },
    forgot: { ar: "استعادة كلمة المرور", en: "Reset Password" },
    sent: { ar: "تحقق من بريدك", en: "Check your email" },
    reset: { ar: "كلمة مرور جديدة", en: "Choose a new password" },
    code: { ar: "رمز التحقق", en: "Verification code" },
  },
  lead: {
    login: { ar: "مرحبًا بعودتك. سجّل الدخول للمتابعة.", en: "Welcome back. Sign in to continue." },
    signup: { ar: "ابدأ رحلتك في التداول من مكان واحد.", en: "Start your trading journey in one place." },
    forgot: { ar: "اكتب بريدك ونرسل لك رابطًا لاختيار كلمة جديدة.", en: "Enter your email and we'll send you a link to choose a new one." },
    sent: { ar: "", en: "" },
    reset: { ar: "بعد الحفظ تُغلق كل الجلسات المفتوحة على حسابك.", en: "Saving it closes every open session on your account." },
    code: { ar: "أدخل الرمز المكوّن من 6 أرقام من تطبيق المصادقة.", en: "Enter the 6-digit code from your authenticator app." },
  },
  name: { ar: "الاسم الكامل", en: "Full name" },
  email: { ar: "البريد الإلكتروني", en: "Email address" },
  password: { ar: "كلمة المرور", en: "Password" },
  show: { ar: "إظهار كلمة المرور", en: "Show password" },
  hide: { ar: "إخفاء كلمة المرور", en: "Hide password" },
  remember: { ar: "تذكّرني", en: "Remember me" },
  forgot: { ar: "نسيت كلمة المرور؟", en: "Forgot password?" },
  login: { ar: "دخول", en: "Log In" },
  signup: { ar: "إنشاء الحساب", en: "Create Account" },
  or: { ar: "أو تابع باستخدام", en: "or continue with" },
  google: { ar: "المتابعة بحساب Google", en: "Continue with Google" },
  soon: { ar: "قريبًا", en: "Soon" },
  noAccount: { ar: "ليس لديك حساب؟", en: "Don't have an account?" },
  haveAccount: { ar: "لديك حساب؟", en: "Already have an account?" },
  signupLink: { ar: "أنشئ حسابًا", en: "Sign Up" },
  loginLink: { ar: "سجّل الدخول", en: "Log In" },
  strength: { ar: ["قصيرة", "ضعيفة", "مقبولة", "جيدة", "قوية"], en: ["Too short", "Weak", "Fair", "Good", "Strong"] },
  strengthLabel: { ar: "قوة كلمة المرور", en: "Password strength" },
  confirm: { ar: "تأكيد كلمة المرور", en: "Confirm password" },
  newPassword: { ar: "كلمة المرور الجديدة", en: "New password" },
  send: { ar: "إرسال رابط إعادة التعيين", en: "Send Reset Link" },
  save: { ar: "حفظ كلمة المرور", en: "Save Password" },
  verify: { ar: "تحقق وادخل", en: "Verify and Log In" },
  code: { ar: "رمز التحقق", en: "Verification code" },
  recovery: { ar: "رمز الاسترداد", en: "Recovery code" },
  useRecovery: { ar: "استخدم رمز استرداد", en: "Use a recovery code" },
  useApp: { ar: "استخدم تطبيق المصادقة", en: "Use the authenticator app" },
  noMail: {
    ar: "إرسال البريد غير مفعّل على هذا الخادم بعد. اطلب من إدارة المنصة إعادة تعيين كلمة المرور.",
    en: "Email is not switched on for this server yet. Ask the platform's administration to reset your password.",
  },
  sent: {
    ar: "إن كان لهذا البريد حساب فقد أرسلنا إليه رابطًا صالحًا لساعة واحدة. راجع البريد غير المرغوب إن لم تجده.",
    en: "If this address has an account, a link valid for one hour is on its way. Check the spam folder if you don't see it.",
  },
  back: { ar: "العودة لتسجيل الدخول", en: "Back to login" },
  okLogin: { ar: ["تم تسجيل الدخول", `مرحبًا بعودتك إلى ${BRAND}`], en: ["Login successful", `Welcome back to ${BRAND}!`] },
  okSignup: { ar: ["تم إنشاء الحساب", `أهلًا بك في ${BRAND}`], en: ["Account created", `Welcome to ${BRAND}!`] },
  out: { ar: ["تم تسجيل الخروج", "نراك في الجلسة القادمة."], en: ["Signed out", "See you at the next session."] },
  okReset: { ar: ["حُفظت كلمة المرور", "سجّل الدخول بها الآن."], en: ["Password saved", "Log in with it now."] },
  close: { ar: "إغلاق", en: "Dismiss" },
  openNow: { ar: "مفتوح الآن", en: "Open now" },
  weekend: { ar: "عطلة نهاية الأسبوع · الفوركس مغلق والكريبتو يعمل", en: "Weekend · forex is closed, crypto trades" },
  between: { ar: "بين الجلسات", en: "Between sessions" },
  tagline: { ar: "أكثر من منصة. مركز قيادة تداولك.", en: "More than a platform. Your trading command center." },
  errors: {
    INVALID_CREDENTIALS: { ar: "البريد أو كلمة المرور غير صحيحة.", en: "Wrong email or password." },
    EMAIL_TAKEN: { ar: "هذا البريد مسجّل من قبل. سجّل الدخول به.", en: "This email already has an account. Log in instead." },
    ACCOUNT_SUSPENDED: { ar: "هذا الحساب موقوف. تواصل مع إدارة المنصة.", en: "This account is suspended. Contact the administration." },
    INVALID_CODE: { ar: "الرمز غير صحيح أو انتهى وقته.", en: "The code is wrong or has expired." },
    TICKET_EXPIRED: { ar: "انتهت مهلة التحقق. سجّل الدخول من جديد.", en: "The verification timed out. Log in again." },
    LINK_EXPIRED: { ar: "الرابط منتهٍ أو مستخدم. اطلب رابطًا جديدًا.", en: "This link has expired or was used. Ask for a new one." },
    EMAIL_NOT_CONFIGURED: { ar: "إرسال البريد غير مفعّل على هذا الخادم.", en: "Email is not switched on for this server." },
    MISMATCH: { ar: "كلمتا المرور غير متطابقتين.", en: "The two passwords don't match." },
    VALIDATION: {
      ar: "تحقق من البريد، واستخدم كلمة مرور من 8 أحرف على الأقل.",
      en: "Check the email, and use a password of at least 8 characters.",
    },
    "429": { ar: "محاولات كثيرة. انتظر دقيقة ثم حاول من جديد.", en: "Too many attempts. Wait a minute and try again." },
    network: { ar: "تعذّر الاتصال بالخادم. تحقق من اتصالك.", en: "Can't reach the server. Check your connection." },
    other: { ar: "حدث خطأ. حاول من جديد.", en: "Something went wrong. Try again." },
  },
} as const;

type ErrorCode = keyof typeof TEXT.errors;

/** Forex sessions open at this moment (none at the weekend). */
function openSessions(now = new Date()): SessionId[] {
  const day = now.getUTCDay();
  if (day === 6 || day === 0) return [];
  return sessionsAt(now.getTime() / 1000).filter((s): s is SessionId => s !== "OFF");
}

/** Where the globe sits for each view. x is toward the card's side; `sx` flips it for right-to-left. */
function poseFor(view: View, layout: Layout, sx: 1 | -1): GlobePose {
  if (layout === "mobile") {
    if (view === "signup") return { x: 0, y: 0.35, r: 0.2, lon: -70 };
    if (view !== "login") return { x: 0, y: 0.31, r: 0.21, lon: 20, glow: 0.85 };
    return { x: 0, y: 0.31, r: 0.22, lon: 42 };
  }
  // the card covers the globe's near side: turn the Gulf and Africa toward the open side
  if (view === "signup") return { x: 0.05 * sx, y: -0.02, r: 0.5, lon: -78 + 24 * sx };
  if (view !== "login") return { x: 0.07 * sx, y: 0.02, r: 0.43, lon: 6 + 22 * sx, glow: 0.85 };
  return { x: 0.055 * sx, y: 0.0, r: 0.48, lon: 36 + 24 * sx };
}

/** 0 (too short) to 4 (strong): length, then variety. */
function strengthOf(pw: string): number {
  if (pw.length < 8) return 0;
  const kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(pw)).length;
  return Math.min(4, 1 + (pw.length >= 12 ? 1 : 0) + (kinds >= 3 ? 1 : 0) + (kinds === 4 && pw.length >= 14 ? 1 : 0));
}

export function AuthExperience() {
  const { locale: storedLocale, setLocale, setAuth } = useApp();
  const router = useRouter();
  const uid = useId();
  const globe = useRef<GlobeHandle>(null);

  // the stored language is known only in the browser: the first paint follows the server (Arabic), hidden until mounted
  const [mounted, setMounted] = useState(false);
  const locale: L = mounted ? storedLocale : "ar";
  const sx: 1 | -1 = locale === "ar" ? -1 : 1;
  const tx = <A, B>(e: { ar: A; en: B }): A | B => e[locale];

  const [view, setView] = useState<View>("login");
  const [layout, setLayout] = useState<Layout>("desktop");
  const [phase, setPhase] = useState<Phase>("idle");
  const [f, setF] = useState({ displayName: "", email: "", password: "", confirm: "", code: "" });
  /** two-step sign-in: the ticket the password earned */
  const [ticket, setTicket] = useState("");
  const [recovery, setRecovery] = useState(false);
  const [resetToken, setResetToken] = useState("");
  const [mail, setMail] = useState<boolean>();
  const [remember, setRemember] = useState(true);
  const [reveal, setReveal] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ErrorCode>();
  const [errorN, setErrorN] = useState(0);
  const [toast, setToast] = useState<{ title: string; body: string }>();
  const [open, setOpen] = useState<SessionId[]>([]);
  const [weekend, setWeekend] = useState(false);

  // first paint in the browser: language, layout, the globe's entrance
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const apply = () => setLayout(mq.matches ? "desktop" : "mobile");
    apply();
    mq.addEventListener("change", apply);
    const clock = () => {
      const now = new Date();
      setOpen(openSessions(now));
      setWeekend(now.getUTCDay() === 6 || now.getUTCDay() === 0);
    };
    clock();
    const timer = setInterval(clock, 30_000);
    const token = new URLSearchParams(window.location.search).get("reset");
    if (token) {
      setResetToken(token);
      setView("reset");
      // the token opens the account: keep it out of the address bar and the history
      window.history.replaceState(null, "", "/login");
    }
    api
      .authMethods()
      .then((m) => setMail(m.reset))
      .catch(() => undefined);
    setMounted(true);
    return () => {
      mq.removeEventListener("change", apply);
      clearInterval(timer);
    };
  }, []);

  const entered = useRef(false);
  useEffect(() => {
    if (!mounted) return;
    const target = poseFor(view, layout, sx);
    if (entered.current) {
      globe.current?.go(target, 1100);
      return;
    }
    entered.current = true;
    let signedOut = false;
    try {
      signedOut = sessionStorage.getItem("tw-auth-flash") === "signed-out";
      sessionStorage.removeItem("tw-auth-flash");
    } catch {
      /* storage blocked */
    }
    if (signedOut) {
      // back from the app: the globe returns the way it left
      setToast({ title: TEXT.out[locale][0], body: TEXT.out[locale][1] });
      globe.current?.jump(layout === "mobile" ? { ...target, y: 0.75, lon: target.lon - 200, glow: 0.3 } : exitPose(target, sx));
      globe.current?.go(target, 1700);
    } else {
      globe.current?.jump({ x: target.x + 0.1 * sx, y: target.y - 0.07, r: target.r * 0.7, lon: target.lon - 130, glow: 0 });
      globe.current?.go(target, 1900);
    }
    // `locale` only chooses the words of the greeting at that first moment
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mounted, view, layout, sx]);

  useEffect(() => {
    if (!toast || phase === "leaving") return;
    const timer = setTimeout(() => setToast(undefined), 4200);
    return () => clearTimeout(timer);
  }, [toast, phase]);

  const sessions = useCallback(() => openSessions(), []);

  const change = (key: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setF((prev) => ({ ...prev, [key]: e.target.value }));
    if (error) setError(undefined);
    globe.current?.react("key");
  };

  const go = (next: View) => {
    if (busy || phase === "leaving") return;
    setError(undefined);
    setReveal(false);
    setRecovery(false);
    setF((prev) => ({ ...prev, password: "", confirm: "", code: "" }));
    setView(next);
  };

  const enter = (token: string, user: AuthResponse["user"], keep: boolean, words: readonly string[]) => {
    setAuth(token, user, keep);
    setToast({ title: words[0]!, body: words[1]! });
    setPhase("leaving");
    globe.current?.react("success");
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const here = poseFor(view, layout, sx);
    globe.current?.go(layout === "mobile" ? { ...here, y: 0.05, r: 0.62, lon: here.lon + 220, glow: 0.2 } : exitPose(here, sx), 1350);
    setTimeout(() => router.replace("/"), reduced ? 300 : 1450);
  };

  const fail = (code: ErrorCode) => {
    setError(code);
    setErrorN((n) => n + 1);
    globe.current?.react("error");
    setBusy(false);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || phase === "leaving") return;
    if ((view === "signup" || view === "reset") && f.password !== f.confirm) return fail("MISMATCH");
    setBusy(true);
    setError(undefined);
    const email = f.email.trim();
    try {
      if (view === "login") {
        const r = await api.login({ email, password: f.password });
        if ("ticket" in r) {
          setBusy(false);
          setTicket(r.ticket);
          go("code");
        } else enter(r.token, r.user, remember, TEXT.okLogin[locale]);
      } else if (view === "code") {
        const r = await api.twoFactor({ ticket, code: f.code.trim() });
        enter(r.token, r.user, remember, TEXT.okLogin[locale]);
      } else if (view === "signup") {
        const r = await api.register({ email, password: f.password, displayName: f.displayName.trim() });
        enter(r.token, r.user, true, TEXT.okSignup[locale]);
      } else if (view === "forgot") {
        await api.forgotPassword({ email });
        setBusy(false);
        setView("sent");
      } else if (view === "reset") {
        await api.resetPassword({ token: resetToken, password: f.password });
        setBusy(false);
        setToast({ title: TEXT.okReset[locale][0], body: TEXT.okReset[locale][1] });
        go("login");
      }
    } catch (x) {
      const code = (x as Error).message;
      if (code === "TICKET_EXPIRED") setView("login");
      if (code === "LINK_EXPIRED") setView("forgot");
      if (code === "INVALID_CODE") setF((prev) => ({ ...prev, code: "" }));
      fail(code in TEXT.errors ? (code as ErrorCode) : x instanceof TypeError ? "network" : "other");
    }
  };

  const strength = strengthOf(f.password);
  const names = open.map((s) => SESSION_WINDOWS.find((w) => w.name === s)!).map((w) => (locale === "ar" ? w.labelAr : w.label));
  const ids = { name: `${uid}-name`, email: `${uid}-email`, pw: `${uid}-pw`, pw2: `${uid}-pw2`, code: `${uid}-code`, err: `${uid}-err` };

  return (
    <div className="au" data-ready={mounted} data-view={view} data-phase={phase} data-layout={layout}>
      {mounted && <GlobeCanvas ref={globe} initial={poseFor("login", layout, sx)} mirrored={sx === -1} sessions={sessions} />}
      <div className="au-veil" aria-hidden="true" />

      <header className="au-top">
        <div className="au-brand">
          <BrandMark size={38} />
          <span className="au-brand-word">{BRAND}</span>
        </div>
        <div className="au-top-end">
          <ul className="au-steps" aria-hidden="true">
            {tx(TEXT.nav).map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
          <button
            type="button"
            className="au-lang"
            onClick={() => setLocale(locale === "ar" ? "en" : "ar")}
            aria-label={locale === "ar" ? "Switch to English" : "التبديل إلى العربية"}
          >
            {locale === "ar" ? "EN" : "ع"}
          </button>
        </div>
      </header>

      <main className="au-main">
        <section className="au-hero" aria-label={BRAND}>
          <p className="au-word" lang="en">
            {BRAND}
          </p>
          <h1 className="au-headline">
            <span>{tx(TEXT.headline)[0]}</span>
            <span>{tx(TEXT.headline)[1]}</span>
          </h1>
          <p className="au-sub">
            {tx(TEXT.sub).map((s) => (
              <span key={s}>{s}</span>
            ))}
          </p>
          <p className="au-edge">{tx(TEXT.edge)}</p>
          <p className="au-sessions" data-open={names.length > 0}>
            <i aria-hidden="true" />
            {names.length > 0 ? (
              <>
                <b>{tx(TEXT.openNow)}</b>
                {names.join(" · ")}
              </>
            ) : (
              tx(weekend ? TEXT.weekend : TEXT.between)
            )}
          </p>
        </section>

        <section className="au-card" data-shake={errorN % 2 === 1 ? "a" : errorN ? "b" : undefined}>
          <div className="au-card-brand">
            <BrandMark size={46} />
            <span className="au-brand-word">{BRAND}</span>
          </div>

          <div className="au-panel" key={view}>
            <h2>{tx(TEXT.title[view])}</h2>
            {TEXT.lead[view][locale] && <p className="au-lead">{tx(TEXT.lead[view])}</p>}

            {error && (
              <Alert tone="error" id={ids.err} onClose={() => setError(undefined)} close={tx(TEXT.close)}>
                {tx(TEXT.errors[error])}
              </Alert>
            )}
            {view === "sent" && <Alert tone="mail">{tx(TEXT.sent)}</Alert>}
            {view === "forgot" && mail === false && <Alert tone="mail">{tx(TEXT.noMail)}</Alert>}

            {view !== "sent" && (
              <form onSubmit={submit}>
                {view === "signup" && (
                  <Field id={ids.name} label={tx(TEXT.name)} icon={<IconUser />}>
                    <input
                      id={ids.name}
                      autoComplete="name"
                      required
                      minLength={2}
                      maxLength={60}
                      placeholder={tx(TEXT.name)}
                      value={f.displayName}
                      onChange={change("displayName")}
                    />
                  </Field>
                )}
                {(view === "login" || view === "signup" || view === "forgot") && (
                  <Field
                    id={ids.email}
                    label={tx(TEXT.email)}
                    icon={<IconMail />}
                    bad={error === "INVALID_CREDENTIALS" || error === "EMAIL_TAKEN"}
                  >
                    <input
                      id={ids.email}
                      type="email"
                      inputMode="email"
                      autoComplete="email"
                      dir="ltr"
                      required
                      placeholder={tx(TEXT.email)}
                      value={f.email}
                      onChange={change("email")}
                      aria-describedby={error ? ids.err : undefined}
                      disabled={view === "forgot" && mail === false}
                    />
                  </Field>
                )}
                {(view === "login" || view === "signup" || view === "reset") && (
                  <Field
                    id={ids.pw}
                    label={tx(view === "reset" ? TEXT.newPassword : TEXT.password)}
                    icon={<IconLock />}
                    bad={error === "INVALID_CREDENTIALS" || error === "MISMATCH"}
                  >
                    <input
                      id={ids.pw}
                      type={reveal ? "text" : "password"}
                      autoComplete={view === "login" ? "current-password" : "new-password"}
                      dir="ltr"
                      required
                      minLength={view === "login" ? 1 : 8}
                      maxLength={128}
                      placeholder={tx(view === "reset" ? TEXT.newPassword : TEXT.password)}
                      value={f.password}
                      onChange={change("password")}
                      aria-describedby={error ? ids.err : undefined}
                    />
                    <button
                      type="button"
                      className="au-eye"
                      onClick={() => setReveal((v) => !v)}
                      aria-label={tx(reveal ? TEXT.hide : TEXT.show)}
                      aria-pressed={reveal}
                    >
                      <IconEye off={reveal} />
                    </button>
                  </Field>
                )}
                {(view === "signup" || view === "reset") && (
                  <Field id={ids.pw2} label={tx(TEXT.confirm)} icon={<IconLock />} bad={error === "MISMATCH"}>
                    <input
                      id={ids.pw2}
                      type={reveal ? "text" : "password"}
                      autoComplete="new-password"
                      dir="ltr"
                      required
                      maxLength={128}
                      placeholder={tx(TEXT.confirm)}
                      value={f.confirm}
                      onChange={change("confirm")}
                      aria-describedby={error ? ids.err : undefined}
                    />
                  </Field>
                )}

                {(view === "signup" || view === "reset") && f.password.length > 0 && (
                  <p className="au-strength" data-score={strength}>
                    <span className="au-strength-candles" aria-hidden="true">
                      {[1, 2, 3, 4].map((n) => (
                        <i key={n} data-on={strength >= n} />
                      ))}
                    </span>
                    <span>
                      {tx(TEXT.strengthLabel)}: <b>{tx(TEXT.strength)[strength]}</b>
                    </span>
                  </p>
                )}

                {view === "code" &&
                  (recovery ? (
                    <Field id={ids.code} label={tx(TEXT.recovery)} icon={<IconLock />} bad={error === "INVALID_CODE"}>
                      <input
                        id={ids.code}
                        dir="ltr"
                        autoComplete="off"
                        required
                        minLength={6}
                        maxLength={20}
                        placeholder={tx(TEXT.recovery)}
                        value={f.code}
                        onChange={change("code")}
                      />
                    </Field>
                  ) : (
                    <div className="au-code" data-bad={error === "INVALID_CODE"}>
                      <label htmlFor={ids.code}>{tx(TEXT.code)}</label>
                      <input
                        id={ids.code}
                        dir="ltr"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        pattern="[0-9]{6}"
                        required
                        maxLength={6}
                        value={f.code}
                        onChange={(e) => {
                          const code = latinDigits(e.target.value).replace(/\D/g, "").slice(0, 6);
                          setF((prev) => ({ ...prev, code }));
                          if (error) setError(undefined);
                          globe.current?.react("key");
                          if (code.length === 6) {
                            const form = e.target.form;
                            requestAnimationFrame(() => form?.requestSubmit());
                          }
                        }}
                        // eslint-disable-next-line jsx-a11y/no-autofocus -- the code is the only thing to do on this step
                        autoFocus
                      />
                      <div aria-hidden="true" dir="ltr">
                        {[0, 1, 2, 3, 4, 5].map((i) => (
                          <span key={i} data-at={f.code.length === i || (i === 5 && f.code.length === 6)}>
                            {f.code[i] ?? ""}
                          </span>
                        ))}
                      </div>
                    </div>
                  ))}

                {(view === "login" || view === "code") && (
                  <div className="au-row">
                    {view === "login" ? (
                      <label className="au-check">
                        <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
                        <span aria-hidden="true" />
                        {tx(TEXT.remember)}
                      </label>
                    ) : (
                      <button
                        type="button"
                        className="au-link"
                        onClick={() => {
                          setRecovery((v) => !v);
                          setF((prev) => ({ ...prev, code: "" }));
                          setError(undefined);
                        }}
                      >
                        {tx(recovery ? TEXT.useApp : TEXT.useRecovery)}
                      </button>
                    )}
                    {view === "login" && (
                      <button type="button" className="au-link" onClick={() => go("forgot")}>
                        {tx(TEXT.forgot)}
                      </button>
                    )}
                  </div>
                )}

                <button type="submit" className="au-submit" disabled={busy || (view === "forgot" && mail === false)} data-busy={busy}>
                  <span>
                    {tx(
                      view === "login"
                        ? TEXT.login
                        : view === "signup"
                          ? TEXT.signup
                          : view === "forgot"
                            ? TEXT.send
                            : view === "reset"
                              ? TEXT.save
                              : TEXT.verify,
                    )}
                  </span>
                  {busy ? <b className="au-spin" aria-hidden="true" /> : <Arrow />}
                </button>
              </form>
            )}

            {view === "login" && (
              <>
                <p className="au-or">
                  <span>{tx(TEXT.or)}</span>
                </p>
                <button type="button" className="au-google" disabled title={tx(TEXT.soon)}>
                  <GoogleG />
                  <span>{tx(TEXT.google)}</span>
                  <em>{tx(TEXT.soon)}</em>
                </button>
              </>
            )}
            {view === "login" || view === "signup" ? (
              <p className="au-switch">
                {tx(view === "login" ? TEXT.noAccount : TEXT.haveAccount)}{" "}
                <button type="button" className="au-link" onClick={() => go(view === "login" ? "signup" : "login")}>
                  {tx(view === "login" ? TEXT.signupLink : TEXT.loginLink)}
                </button>
              </p>
            ) : (
              <button type="button" className="au-back" onClick={() => go("login")}>
                <Arrow back />
                {tx(TEXT.back)}
              </button>
            )}
            {process.env.NODE_ENV === "development" && view === "signup" && (
              <p className="au-dev">
                {locale === "ar"
                  ? "بيئة التطوير: أول حساب يُسجَّل يصبح مالك المنصة."
                  : "Development: the first account registered becomes the platform's owner."}
              </p>
            )}
          </div>
        </section>
      </main>

      <footer className="au-foot">
        <span>{tx(TEXT.tagline)}</span>
        <span>{DISCLAIMER[locale]}</span>
      </footer>

      <div className="au-toast" role="status" aria-live="polite" data-show={!!toast}>
        {toast && (
          <>
            <span className="au-toast-icon" aria-hidden="true">
              <IconCheck />
            </span>
            <div>
              <b>{toast.title}</b>
              <span>{toast.body}</span>
            </div>
            {phase === "leaving" ? (
              <i className="au-toast-bar" aria-hidden="true" />
            ) : (
              <button type="button" onClick={() => setToast(undefined)} aria-label={tx(TEXT.close)}>
                <IconX />
              </button>
            )}
          </>
        )}
      </div>
      <div className="au-curtain" aria-hidden="true" />
    </div>
  );
}

/** Leaving for the app (and coming back from it): the globe sweeps across to the far side, growing, half turned. */
function exitPose(from: GlobePose, sx: 1 | -1): GlobePose {
  return { x: -0.72 * sx, y: 0.04, r: 0.95, lon: from.lon + 230, glow: 0.22 };
}

function Field({
  id,
  label,
  icon,
  bad,
  children,
}: {
  id: string;
  label: string;
  icon: React.ReactNode;
  bad?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="au-field" data-bad={bad}>
      <label htmlFor={id}>{label}</label>
      {icon}
      {children}
    </div>
  );
}

function Alert({
  tone,
  id,
  children,
  onClose,
  close,
}: {
  tone: "error" | "mail";
  id?: string;
  children: React.ReactNode;
  onClose?: () => void;
  close?: string;
}) {
  return (
    <div className="au-alert" data-tone={tone} id={id} role={tone === "error" ? "alert" : "status"}>
      {tone === "error" ? <IconAlert /> : <IconMail />}
      <p>{children}</p>
      {onClose && (
        <button type="button" onClick={onClose} aria-label={close}>
          <IconX />
        </button>
      )}
    </div>
  );
}

/** Arabic-Indic and Persian digits as 0-9: phones with an Arabic keyboard type them */
const latinDigits = (v: string) => v.replace(/[٠-٩۰-۹]/g, (d) => String(d.charCodeAt(0) & 15));

// ── icons (20px, currentColor) ──

const svg = {
  width: 20,
  height: 20,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.6,
  "aria-hidden": true,
} as const;
const round = { strokeLinecap: "round", strokeLinejoin: "round" } as const;

function IconMail() {
  return (
    <svg {...svg} {...round}>
      <rect x="3" y="5" width="18" height="14" rx="2.5" />
      <path d="m4 7.5 8 6 8-6" />
    </svg>
  );
}
function IconLock() {
  return (
    <svg {...svg} {...round}>
      <rect x="4.5" y="10.5" width="15" height="10" rx="2.5" />
      <path d="M8 10.5V7.8a4 4 0 0 1 8 0v2.7M12 14.6v2" />
    </svg>
  );
}
function IconUser() {
  return (
    <svg {...svg} {...round}>
      <circle cx="12" cy="8.2" r="3.7" />
      <path d="M4.8 20c.9-3.6 3.7-5.4 7.2-5.4s6.300 1.800 7.200 5.400" />
    </svg>
  );
}
function IconEye({ off }: { off: boolean }) {
  return (
    <svg {...svg} {...round}>
      <path d="M2.5 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12Z" />
      <circle cx="12" cy="12" r="2.800" />
      {off && <path d="m4 4 16 16" />}
    </svg>
  );
}
function IconCheck() {
  return (
    <svg {...svg} {...round} strokeWidth={2.4}>
      <path d="m5.500 12.500 4.200 4.200 8.800-9.400" />
    </svg>
  );
}
function IconAlert() {
  return (
    <svg {...svg} {...round}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.8v5M12 16v.2" />
    </svg>
  );
}
function IconX() {
  return (
    <svg {...svg} {...round}>
      <path d="m6 6 12 12M18 6 6 18" />
    </svg>
  );
}
function Arrow({ back }: { back?: boolean }) {
  return (
    <svg {...svg} {...round} className="au-arrow" data-back={back}>
      <path d="M5 12h14m-5.500-5.500L19 12l-5.500 5.500" />
    </svg>
  );
}
function GoogleG() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
      <path
        fill="#EA4335"
        d="M24 9.500c3.500 0 6.600 1.200 9.100 3.600l6.800-6.800C35.800 2.500 30.300 0 24 0 14.600 0 6.500 5.400 2.600 13.200l7.900 6.100C12.400 13.600 17.700 9.500 24 9.500z"
      />
      <path
        fill="#4285F4"
        d="M46.500 24.500c0-1.600-.1-3.100-.4-4.500H24v9h12.700c-.600 3-2.300 5.500-4.800 7.200l7.700 6c4.500-4.200 6.900-10.300 6.900-17.700z"
      />
      <path
        fill="#FBBC05"
        d="M10.500 28.700A14.500 14.500 0 0 1 9.700 24c0-1.600.3-3.200.8-4.700l-7.900-6.100A24 24 0 0 0 0 24c0 3.900.9 7.500 2.600 10.800l7.900-6.100z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.500 0 11.900-2.100 15.900-5.800l-7.700-6c-2.200 1.500-4.900 2.300-8.200 2.300-6.300 0-11.600-4.200-13.500-9.900l-7.900 6.100C6.500 42.600 14.600 48 24 48z"
      />
    </svg>
  );
}
