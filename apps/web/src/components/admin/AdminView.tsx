"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import {
  can,
  isStaff,
  PLATFORM_MODULES,
  RECORD_META,
  REPORT_REASONS,
  ROLE_LABELS,
  type Permission,
  type RecordKind,
  type Role,
} from "@tradingworld/shared";
import { call } from "@/lib/client";
import { useApi } from "@/hooks/useApi";
import { useParam } from "@/hooks/useParam";
import { useApp } from "@/store/useApp";
import { Icon, type IconName } from "../Icon";
import {
  Badge,
  Card,
  confirm,
  Empty,
  Failed,
  Loading,
  Note,
  PageHead,
  Private,
  Segments,
  Stat,
  Switch,
  Tabs,
  useAction,
  useDates,
  useL,
} from "../ui/kit";
import { ContentPanel } from "./ContentPanel";
import { FeedsPanel } from "./FeedsPanel";
import { SystemHealth } from "./SystemHealth";
import { UsersPanel } from "./UsersPanel";

export function StaffOnly({ need, children }: { need: Permission; children: React.ReactNode }) {
  const { L } = useL();
  const { token, user } = useApp();
  if (!token) return <Private>{null}</Private>;
  return can(user?.role, need) ? (
    <>{children}</>
  ) : (
    <Card>
      <h1 className="sr-only">{L("الإدارة", "Administration")}</h1>
      <Empty
        icon="lock"
        title={L("ليست ضمن صلاحياتك", "Not within your permissions")}
        text={L("يحتاج هذا القسم دورًا إداريًا مناسبًا.", "This section needs the right administrative role.")}
        action={
          <Link className="btn-line" href="/">
            {L("إلى الرئيسية", "Home")}
          </Link>
        }
      />
    </Card>
  );
}
interface Usage {
  users: number;
  last7: number;
  byRole: Partial<Record<Role, number>>;
  byPlan: Record<string, number>;
  byStatus: Record<string, number>;
  demoAccounts: number;
  demoOrders: number;
  records: Partial<Record<RecordKind, number>>;
  posts: number;
  spaces: number;
  openReports: number;
}
function Usage() {
  const { L, T } = useL();
  const q = useApi<Usage>("/admin/usage", 60_000);
  if (q.error) return <Failed error={q.error} />;
  if (!q.data) return <Loading />;
  const u = q.data;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat
          icon="user"
          label={L("المستخدمون", "Users")}
          value={<span className="num">{u.users}</span>}
          sub={`+${u.last7} ${L("خلال 7 أيام", "in 7 days")}`}
        />
        <Stat
          icon="monitor"
          label={L("حسابات ديمو", "Demo accounts")}
          value={<span className="num">{u.demoAccounts}</span>}
          sub={`${u.demoOrders} ${L("أمر", "orders")}`}
        />
        <Stat icon="community" label={L("منشورات ومساحات", "Posts and spaces")} value={<span className="num">{u.posts + u.spaces}</span>} />
        <Stat
          icon="flag"
          label={L("بلاغات مفتوحة", "Open reports")}
          href="/admin?tab=reports"
          value={<span className="num">{u.openReports}</span>}
        />
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <Card title={L("حسب الدور", "By role")} icon="shield">
          <ul className="space-y-1.5 text-sm">
            {Object.entries(u.byRole).map(([r, n]) => (
              <li key={r} className="flex justify-between">
                {T(ROLE_LABELS[r as Role])} <span className="num">{n}</span>
              </li>
            ))}
          </ul>
        </Card>
        <Card title={L("ما حفظه الأعضاء (أعداد فقط)", "What members saved (counts only)")} icon="box">
          <ul className="grid grid-cols-2 gap-x-6 gap-y-1.5 text-sm">
            {Object.entries(u.records)
              .filter(([, n]) => n)
              .map(([k, n]) => (
                <li key={k} className="flex justify-between">
                  {T(RECORD_META[k as RecordKind]?.title ?? { ar: k, en: k })} <span className="num">{n}</span>
                </li>
              ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}
interface Report {
  id: string;
  target: string;
  reason: keyof typeof REPORT_REASONS;
  detail?: string;
  copy: { title?: string; body?: string; displayName?: string };
  createdAt: number;
  by?: { displayName: string; username: string };
  against?: { displayName: string; username: string };
  appeal?: boolean;
  resolution?: { action: string; note: string; at: number };
}
function Reports() {
  const { L, T } = useL();
  const d = useDates();
  const [status, setStatus] = useState<"open" | "actioned" | "dismissed">("open");
  const q = useApi<{ reports: Report[] }>(`/admin/reports?status=${status}`);
  const { busy, run } = useAction();
  const act = async (r: Report, action: string, title: string) => {
    const note = await confirm({
      title,
      text: L("تصل الملاحظة لصاحب المحتوى وتُسجل.", "The note reaches the content's owner and is recorded."),
      reason: L("السبب", "Reason"),
      danger: action === "mute" || action === "hide",
      yes: L("تنفيذ", "Apply"),
    });
    if (note === false) return;
    await run(() => call("POST", `/admin/reports/${r.id}`, { action, note }), L("نُفّذ", "Done"));
    void q.reload();
  };
  return (
    <Card
      title={L("البلاغات والاعتراضات", "Reports and appeals")}
      icon="flag"
      actions={
        <Segments
          label={L("الحالة", "Status")}
          value={status}
          onChange={setStatus}
          items={[
            { id: "open", label: L("مفتوحة", "Open") },
            { id: "actioned", label: L("نُفّذت", "Actioned") },
            { id: "dismissed", label: L("رُفضت", "Dismissed") },
          ]}
        />
      }
    >
      {q.error ? (
        <Failed error={q.error} />
      ) : !q.data ? (
        <Loading />
      ) : q.data.reports.length ? (
        <ul className="space-y-3">
          {q.data.reports.map((r) => (
            <li key={r.id} className="raised p-4">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <Badge tone={r.appeal ? "gold" : "warn"}>{r.appeal ? L("اعتراض", "Appeal") : T(REPORT_REASONS[r.reason])}</Badge>
                <span>
                  {L("من", "From")} {r.by?.displayName ?? "—"}
                </span>
                {r.against && (
                  <Link className="hover:text-accent-ink" href={`/u/${r.against.username}`}>
                    {L("على", "About")} {r.against.displayName}
                  </Link>
                )}
                <span className="ms-auto text-xs text-ink-3">{d.full(r.createdAt)}</span>
              </div>
              {(r.copy.title || r.copy.body) && (
                <blockquote className="mt-2 border-s-2 border-accent-line ps-3 text-sm text-ink-2">
                  <b>{r.copy.title}</b> <span className="whitespace-pre-line">{r.copy.body?.slice(0, 600)}</span>
                </blockquote>
              )}
              {r.detail && <p className="mt-2 text-sm">{r.detail}</p>}
              {r.resolution && (
                <p className="mt-2 text-xs text-ink-3">
                  {r.resolution.action}: {r.resolution.note} · {d.full(r.resolution.at)}
                </p>
              )}
              <div className="mt-3 flex flex-wrap gap-2">
                {status === "open" ? (
                  <>
                    {r.target !== "user" && (
                      <button
                        className="btn-line"
                        disabled={busy}
                        onClick={() => void act(r, "hide", L("إخفاء المحتوى", "Hide the content"))}
                      >
                        {L("إخفاء المحتوى", "Hide content")}
                      </button>
                    )}
                    {!r.appeal && (
                      <button
                        className="btn-danger"
                        disabled={busy}
                        onClick={() => void act(r, "mute", L("كتم صاحب المحتوى", "Mute the author"))}
                      >
                        {L("كتم", "Mute")}
                      </button>
                    )}
                    {r.appeal && (
                      <button className="btn-line" disabled={busy} onClick={() => void act(r, "unmute", L("رفع الكتم", "Unmute"))}>
                        {L("رفع الكتم", "Unmute")}
                      </button>
                    )}
                    <button className="btn-ghost" disabled={busy} onClick={() => void act(r, "dismiss", L("رفض البلاغ", "Dismiss"))}>
                      {L("رفض", "Dismiss")}
                    </button>
                  </>
                ) : (
                  r.target !== "user" &&
                  status === "actioned" && (
                    <button
                      className="btn-ghost"
                      disabled={busy}
                      onClick={() => void act(r, "restore", L("استعادة المحتوى", "Restore the content"))}
                    >
                      {L("استعادة المحتوى", "Restore content")}
                    </button>
                  )
                )}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <Empty icon="check" title={L("لا بلاغات هنا", "Nothing here")} />
      )}
    </Card>
  );
}
function Flags() {
  const { L, ar } = useL();
  const q = useApi<{ flags: Record<string, boolean> }>("/flags");
  const { busy, run } = useAction();
  const set = async (key: string, enabled: boolean) => {
    const reason = await confirm({
      title: enabled ? L("تشغيل القسم", "Turn the section on") : L("إيقاف القسم", "Turn the section off"),
      text: L("الإيقاف يخفي القسم مؤقتًا ولا يحذف أي بيانات.", "Turning off hides the section for now; no data is deleted."),
      reason: L("السبب", "Reason"),
      yes: L("تنفيذ", "Apply"),
    });
    if (reason !== false) await run(() => call("PUT", `/admin/flags/${key}`, { enabled, reason })).then(() => q.reload());
  };
  if (!q.data) return <Loading />;
  return (
    <Card title={L("تشغيل الأقسام وإيقافها", "Sections on and off")} icon="power">
      <Note className="mb-3">
        {L("إيقاف قسم لا يحذف بياناته، ويعود كما كان عند تشغيله.", "Stopping a section deletes nothing; it returns as it was.")}
      </Note>
      <ul className="grid gap-x-6 sm:grid-cols-2">
        {PLATFORM_MODULES.filter((m) => !["dashboard", "admin", "security", "settings", "profile"].includes(m.id)).map((m) => (
          <li key={m.id} className="border-b border-hair py-2">
            <Switch
              disabled={busy}
              on={q.data!.flags[`section.${m.id}`] !== false}
              label={ar ? m.nameAr : m.nameEn}
              onChange={(v) => void set(`section.${m.id}`, v)}
            />
          </li>
        ))}
      </ul>
    </Card>
  );
}
interface Entry {
  at: number;
  actorId?: string;
  action: string;
  target?: string;
  meta?: Record<string, unknown>;
}
export function AuditLog() {
  const { L } = useL();
  const d = useDates();
  const role = useApp((s) => s.user?.role);
  const q = useApi<{ entries: Entry[] }>("/admin/audit");
  const names = useApi<{ users: { id: string; displayName: string }[] }>(can(role, "users.read") ? "/admin/users" : null);
  const [text, setText] = useState("");
  const by = useMemo(() => new Map(names.data?.users.map((u) => [u.id, u.displayName])), [names.data]);
  const rows = (q.data?.entries ?? []).filter(
    (e) =>
      !text ||
      `${e.action} ${by.get(e.actorId ?? "") ?? ""} ${by.get(e.target ?? "") ?? e.target ?? ""}`.toLowerCase().includes(text.toLowerCase()),
  );
  return (
    <Card title={L("سجل التدقيق", "Audit log")} icon="history">
      <input
        className="input mb-3"
        placeholder={L("تصفية: إجراء أو شخص", "Filter: action or person")}
        aria-label={L("تصفية", "Filter")}
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      {q.error ? (
        <Failed error={q.error} />
      ) : !q.data ? (
        <Loading />
      ) : (
        <div className="max-h-[520px] overflow-auto">
          <table className="w-full min-w-[620px] text-sm">
            <tbody>
              {rows.map((e, i) => (
                <tr key={i} className="border-b border-hair align-top">
                  <td className="whitespace-nowrap p-2 text-xs text-ink-3">{d.full(e.at)}</td>
                  <td className="num p-2">{e.action}</td>
                  <td className="p-2">{by.get(e.actorId ?? "") ?? L("النظام", "System")}</td>
                  <td className="p-2 text-ink-2">{by.get(e.target ?? "") ?? e.target}</td>
                  <td className="p-2 text-xs text-ink-3">
                    {e.meta &&
                      [e.meta.from !== undefined && `${String(e.meta.from)} → ${String(e.meta.to)}`, e.meta.reason]
                        .filter(Boolean)
                        .join(" · ")}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
type T0 = { id: string; words: [string, string]; icon: IconName; need: Permission; el: React.ReactNode };
const TABS: T0[] = [
  { id: "usage", words: ["نظرة عامة", "Overview"], icon: "grid", need: "ops.read", el: <Usage /> },
  { id: "users", words: ["المستخدمون", "Users"], icon: "user", need: "users.read", el: <UsersPanel /> },
  { id: "content", words: ["المحتوى", "Content"], icon: "learn", need: "content.edit", el: <ContentPanel /> },
  { id: "reports", words: ["البلاغات", "Reports"], icon: "flag", need: "community.moderate", el: <Reports /> },
  { id: "calendar", words: ["التقويم", "Calendar"], icon: "calendar", need: "calendar.manage", el: <FeedsPanel kind="event" key="e" /> },
  { id: "news", words: ["الأخبار", "News"], icon: "news", need: "calendar.manage", el: <FeedsPanel kind="news" key="n" /> },
  { id: "flags", words: ["الأقسام", "Sections"], icon: "power", need: "flags.manage", el: <Flags /> },
  { id: "system", words: ["صحة النظام", "System health"], icon: "monitor", need: "ops.read", el: <SystemHealth /> },
];
export function AdminView() {
  const { L, T } = useL();
  const { user } = useApp();
  const [tab, setTab] = useParam("tab");
  if (!isStaff(user?.role)) return <StaffOnly need="ops.read">{null}</StaffOnly>;
  const mine = TABS.filter((t) => can(user!.role, t.need));
  const cur = mine.find((t) => t.id === tab) ?? mine[0];
  return (
    <>
      <PageHead
        icon="admin"
        title={
          <span className="flex items-center gap-3">
            {L("لوحة الإدارة", "Administration")} <Badge tone="gold">{T(ROLE_LABELS[user!.role as Role])}</Badge>
          </span>
        }
        sub={L(
          "يظهر لك ما تسمح به صلاحيتك فقط، وكل تغيير حساس يُسجل بمنفذه وسببه.",
          "You see only what your role allows; every sensitive change is recorded with who and why.",
        )}
        actions={
          <>
            {can(user!.role, "engines.read") && (
              <Link className="btn-line" href="/admin/algorithms">
                <Icon name="layers" size={15} />
                {L("المحركات", "Engines")}
              </Link>
            )}
            {can(user!.role, "audit.read") && (
              <Link className="btn-line" href="/admin/security">
                <Icon name="shield" size={15} />
                {L("الأمان والتدقيق", "Security and audit")}
              </Link>
            )}
          </>
        }
      />
      <Tabs value={cur?.id ?? ""} onChange={setTab} items={mine.map((t) => ({ id: t.id, label: L(...t.words), icon: t.icon }))} />
      <div className="mt-4">{cur?.el}</div>
    </>
  );
}
