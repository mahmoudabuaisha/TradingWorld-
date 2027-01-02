"use client";
import { useState } from "react";
import {
  ACCOUNT_STATUSES,
  can,
  canAssignRole,
  PLAN_IDS,
  planOf,
  ROLE_LABELS,
  ROLES,
  type AccountStatus,
  type Role,
} from "@tradingworld/shared";
import { call } from "@/lib/client";
import { useApi } from "@/hooks/useApi";
import { useApp } from "@/store/useApp";
import { STATUS_WORDS } from "../account/ProfileView";
import { LEVEL } from "../learn/library";
import { Icon } from "../Icon";
import { Badge, Card, confirm, Dialog, Failed, Field, Loading, Note, useAction, useDates, useL } from "../ui/kit";
import { Facts } from "../work/parts";

interface U {
  id: string;
  email: string;
  displayName: string;
  username?: string;
  member?: string;
  role: Role;
  status: AccountStatus;
  plan: string;
  createdAt: number;
  twoFactor?: boolean;
}
interface Detail {
  user: U;
  verified: boolean;
  level: keyof typeof LEVEL | null;
  lessonsCompleted: number;
  sessions: number;
  filesBytes: number;
  support: { id: string; text: string; by: string; at: number }[];
  actions: { at: number; action: string; meta?: { from?: string; to?: string; reason?: string } }[];
}
function UserDialog({ id, onClose, onChange }: { id: string; onClose: () => void; onChange: () => void }) {
  const { L, T } = useL();
  const d = useDates();
  const me = useApp((s) => s.user)!;
  const q = useApi<Detail>(`/admin/users/${id}`);
  const { busy, run } = useAction();
  const [note, setNote] = useState("");
  const x = q.data;
  const u = x?.user;
  const act = async (title: string, body: object, danger = false) => {
    const reason = await confirm({
      title,
      text: L("يُسجَّل المنفذ والوقت والسبب.", "Who, when and why are recorded."),
      yes: L("تنفيذ", "Apply"),
      danger,
      reason: L("السبب", "Reason"),
    });
    if (reason === false) return;
    await run(() => call("POST", `/admin/users/${id}/action`, { ...body, reason }), L("نُفّذ وسُجّل", "Done and recorded"));
    void q.reload();
    onChange();
  };
  const manage = can(me.role, "users.manage") && u && u.id !== me.id && u.role !== "owner" && (u.role !== "admin" || me.role === "owner");
  return (
    <Dialog wide title={u?.displayName ?? "…"} onClose={onClose}>
      {q.error ? (
        <Failed error={q.error} />
      ) : !x || !u ? (
        <Loading rows={2} />
      ) : (
        <div className="space-y-4">
          <Facts
            rows={[
              [L("رقم العضوية", "Member no."), u.member],
              [L("البريد", "Email"), u.email],
              [L("انضم", "Joined"), d.date(u.createdAt)],
              [L("المستوى", "Level"), x.level ? L(...LEVEL[x.level]) : undefined],
              [L("دروس مكتملة", "Lessons done"), String(x.lessonsCompleted)],
              [L("الجلسات النشطة", "Active sessions"), String(x.sessions)],
              [L("الملفات", "Files"), `${(x.filesBytes / 1048576).toFixed(1)} MB`],
              [L("التحقق بخطوتين", "Two-step"), u.twoFactor ? L("مفعّل", "On") : L("متوقف", "Off")],
            ]}
          />
          <Note>
            {L(
              "الصفقات والأرصدة والملاحظات والحالة النفسية لا تظهر للإدارة.",
              "Trades, balances, notes and state of mind are not shown to the administration.",
            )}
          </Note>
          {manage && (
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label={L("الدور", "Role")}>
                <select
                  className="input"
                  value={u.role}
                  disabled={busy}
                  onChange={(e) => void act(L("تغيير الدور", "Change role"), { action: "role", role: e.target.value })}
                >
                  {ROLES.filter((r) => r === u.role || canAssignRole(me.role as Role, u.role, r)).map((r) => (
                    <option key={r} value={r}>
                      {T(ROLE_LABELS[r])}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label={L("الحالة", "Status")}>
                <select
                  className="input"
                  value={u.status}
                  disabled={busy}
                  onChange={(e) =>
                    void act(
                      L("تغيير حالة الحساب", "Change account status"),
                      { action: "status", status: e.target.value },
                      e.target.value === "suspended",
                    )
                  }
                >
                  {ACCOUNT_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {L(...STATUS_WORDS[s]!)}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label={L("الباقة", "Plan")}>
                <select
                  className="input"
                  value={u.plan}
                  disabled={busy}
                  onChange={(e) => void act(L("تغيير الباقة", "Change plan"), { action: "plan", plan: e.target.value })}
                >
                  {PLAN_IDS.map((p) => (
                    <option key={p} value={p}>
                      {T(planOf(p).name)}
                    </option>
                  ))}
                </select>
              </Field>
              <button
                className="btn-line"
                disabled={busy}
                onClick={() =>
                  void act(x.verified ? L("إزالة التوثيق", "Remove verification") : L("توثيق الحساب", "Verify account"), {
                    action: "verify",
                    verified: !x.verified,
                  })
                }
              >
                {x.verified ? L("إزالة شارة التحقق", "Remove verified badge") : L("منح شارة التحقق", "Give verified badge")}
              </button>
              <button
                className="btn-ghost"
                disabled={busy}
                onClick={() => void act(L("إنهاء كل الجلسات", "End all sessions"), { action: "signout" })}
              >
                {L("إنهاء كل الجلسات", "End all sessions")}
              </button>
            </div>
          )}
          <div className="grid gap-x-8 gap-y-8 md:grid-cols-2">
            <div>
              <p className="label">{L("ملاحظات الدعم", "Support notes")}</p>
              <ul className="mb-2 max-h-40 space-y-1.5 overflow-y-auto text-sm">
                {x.support.map((s) => (
                  <li key={s.id} className="py-2 border-b border-hair">
                    {s.text}
                    <span className="block text-xs text-ink-3">
                      {s.by} · {d.full(s.at)}
                    </span>
                  </li>
                ))}
              </ul>
              {can(me.role, "users.manage") && (
                <div className="flex gap-2">
                  <input className="input" value={note} aria-label={L("ملاحظة", "Note")} onChange={(e) => setNote(e.target.value)} />
                  <button
                    className="btn-line"
                    disabled={busy || !note.trim()}
                    onClick={() =>
                      void run(() => call("POST", `/admin/users/${id}/action`, { action: "note", text: note })).then(
                        () => (setNote(""), void q.reload()),
                      )
                    }
                  >
                    {L("إضافة", "Add")}
                  </button>
                </div>
              )}
            </div>
            <div>
              <p className="label">{L("سجل الإجراءات", "Actions taken")}</p>
              <ul className="max-h-52 space-y-1.5 overflow-y-auto text-sm">
                {x.actions.map((a, i) => (
                  <li key={i} className="py-2 border-b border-hair">
                    <span className="num">{a.action.replace("admin.user.", "")}</span> {a.meta?.from && `${a.meta.from} → ${a.meta.to}`}
                    <span className="block text-xs text-ink-3">
                      {a.meta?.reason} · {d.full(a.at)}
                    </span>
                  </li>
                ))}
                {!x.actions.length && <li className="text-ink-3">{L("لا إجراءات.", "None.")}</li>}
              </ul>
            </div>
          </div>
        </div>
      )}
    </Dialog>
  );
}
export function UsersPanel() {
  const { L, T } = useL();
  const d = useDates();
  const [f, setF] = useState({ q: "", role: "", status: "" });
  const [open, setOpen] = useState<string>();
  const q = useApi<{ users: U[]; total: number }>(`/admin/users?${new URLSearchParams(f)}`);
  return (
    <Card title={`${L("المستخدمون", "Users")} (${q.data?.total ?? "…"})`}>
      <div className="mb-3 grid gap-2 sm:grid-cols-[1fr_160px_160px]">
        <input
          className="input"
          placeholder={L("اسم، بريد، أو رقم عضوية", "Name, email or member number")}
          aria-label={L("بحث", "Search")}
          value={f.q}
          onChange={(e) => setF({ ...f, q: e.target.value })}
        />
        <select className="input" aria-label={L("الدور", "Role")} value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })}>
          <option value="">{L("كل الأدوار", "All roles")}</option>
          {ROLES.map((r) => (
            <option key={r} value={r}>
              {T(ROLE_LABELS[r])}
            </option>
          ))}
        </select>
        <select
          className="input"
          aria-label={L("الحالة", "Status")}
          value={f.status}
          onChange={(e) => setF({ ...f, status: e.target.value })}
        >
          <option value="">{L("كل الحالات", "All statuses")}</option>
          {ACCOUNT_STATUSES.map((s) => (
            <option key={s} value={s}>
              {L(...STATUS_WORDS[s]!)}
            </option>
          ))}
        </select>
      </div>
      {q.error ? (
        <Failed error={q.error} />
      ) : !q.data ? (
        <Loading />
      ) : (
        <div className="overflow-x-auto">
          <table className="table w-full min-w-[640px] text-sm">
            <thead>
              <tr>
                {[L("العضو", "Member"), L("الدور", "Role"), L("الباقة", "Plan"), L("الحالة", "Status"), L("انضم", "Joined"), ""].map(
                  (h, i) => (
                    <th key={i} className="border-b border-hair p-2 text-start font-medium text-ink-3">
                      {h}
                    </th>
                  ),
                )}
              </tr>
            </thead>
            <tbody>
              {q.data.users.map((u) => (
                <tr key={u.id} className="border-b border-hair hover:bg-hover">
                  <td className="p-2">
                    <b>{u.displayName}</b>
                    <span className="block text-xs text-ink-3" dir="ltr">
                      {u.member} · {u.email}
                    </span>
                  </td>
                  <td className="p-2">
                    <Badge tone={u.role === "user" ? undefined : "gold"}>{T(ROLE_LABELS[u.role])}</Badge>
                  </td>
                  <td className="p-2">{T(planOf(u.plan).name)}</td>
                  <td className="p-2">
                    <Badge tone={u.status === "active" ? "up" : "down"}>{L(...STATUS_WORDS[u.status]!)}</Badge>
                  </td>
                  <td className="p-2 text-xs">{d.date(u.createdAt)}</td>
                  <td className="p-2 text-end">
                    <button className="btn-ghost" onClick={() => setOpen(u.id)}>
                      {L("فتح", "Open")}
                      <Icon name="chevron" size={13} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {open && <UserDialog id={open} onClose={() => setOpen(undefined)} onChange={() => void q.reload()} />}
    </Card>
  );
}
