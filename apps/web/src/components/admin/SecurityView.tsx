"use client";
import { useMemo } from "react";
import { can, PERMISSIONS, ROLE_LABELS, ROLES } from "@tradingworld/shared";
import { api } from "@/lib/api";
import { useApi } from "@/hooks/useApi";
import { useApp } from "@/store/useApp";
import { useEffect, useState } from "react";
import type { AdminBackups } from "@/lib/api";
import { Icon } from "../Icon";
import { Badge, Card, Note, PageHead, Stat, useL } from "../ui/kit";
import { AuditLog, StaffOnly } from "./AdminView";
import { BackupPanel } from "./BackupPanel";

const WORDS: Record<string, [string, string]> = {
  "users.read": ["قراءة المستخدمين", "Read users"],
  "users.manage": ["إدارة المستخدمين", "Manage users"],
  "roles.manage": ["تغيير الأدوار", "Change roles"],
  "plans.manage": ["إدارة الباقات", "Manage plans"],
  "content.edit": ["تحرير المحتوى", "Edit content"],
  "content.publish": ["اعتماد المحتوى", "Approve content"],
  "community.moderate": ["الإشراف", "Moderate"],
  "vault.manage": ["الخزنة الخاصة", "Private vault"],
  "engines.read": ["رؤية المحركات", "See engines"],
  "engines.manage": ["إدارة المحركات", "Manage engines"],
  "ops.read": ["صحة النظام", "System health"],
  "ops.manage": ["مهام النظام", "System tasks"],
  "flags.manage": ["تشغيل الأقسام", "Sections on/off"],
  "audit.read": ["سجل التدقيق", "Audit log"],
  "research.read": ["البحث", "Research"],
  "calendar.manage": ["التقويم والأخبار", "Calendar and news"],
};
function Inner() {
  const { L, T } = useL();
  const token = useApp((s) => s.token)!;
  const [b, setB] = useState<AdminBackups>();
  useEffect(() => void api.adminBackups(token).then(setB, () => undefined), [token]);
  const users = useApi<{ users: { role: string; twoFactor?: boolean; status: string }[] }>("/admin/users");
  const audit = useApi<{ entries: { at: number; action: string }[] }>("/admin/audit");
  const staff = users.data?.users.filter((u) => u.role !== "user" && u.role !== "student") ?? [];
  const no2fa = staff.filter((u) => !u.twoFactor).length;
  const failed = useMemo(
    () => audit.data?.entries.filter((e) => e.action.includes("failed") && e.at > Date.now() - 864e5).length,
    [audit.data],
  );
  const https = typeof location !== "undefined" && location.protocol === "https:";
  const checks: [boolean | undefined, string, string][] = [
    [
      https,
      L("الاتصال مشفّر (HTTPS)", "Encrypted connection (HTTPS)"),
      https ? "" : L("هذه الصفحة مفتوحة دون HTTPS", "This page was opened without HTTPS"),
    ],
    [
      users.data ? no2fa === 0 : undefined,
      L("الإدارة تستخدم خطوتين", "Staff use two steps"),
      no2fa ? `${no2fa} ${L("بلا تحقق بخطوتين", "without two-step")}` : "",
    ],
    [b ? b.problems.length === 0 : undefined, L("النسخ الاحتياطي سليم", "Backups healthy"), b?.problems[0] ?? ""],
    [true, L("كلمات المرور مُجزّأة ولا تُعرض لأحد", "Passwords are hashed and shown to nobody"), ""],
    [true, L("الصلاحيات تُفحص على الخادم في كل طلب", "Permissions are checked on the server for every request"), ""],
    [true, L("حد لمحاولات الدخول", "Sign-in attempts are limited"), ""],
  ];
  return (
    <>
      <PageHead
        icon="shield"
        title={L("الأمان والصلاحيات", "Security and permissions")}
        sub={L("من يستطيع ماذا، وما الذي حدث، وما يحتاج انتباهك.", "Who can do what, what happened, and what needs you.")}
      />
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat icon="shield" label={L("طاقم الإدارة", "Staff")} value={<span className="num">{staff.length}</span>} />
        <Stat
          icon="key"
          label={L("بلا خطوتين", "Without two-step")}
          value={<span className={`num ${no2fa ? "text-warn-ink" : ""}`}>{users.data ? no2fa : "—"}</span>}
        />
        <Stat icon="warning" label={L("دخول فاشل (24 س)", "Failed sign-ins (24h)")} value={<span className="num">{failed ?? "—"}</span>} />
        <Stat
          icon="lock"
          label={L("حسابات موقوفة", "Suspended")}
          value={<span className="num">{users.data?.users.filter((u) => u.status === "suspended").length ?? "—"}</span>}
        />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title={L("قائمة الفحص", "Checklist")} icon="check">
          <ul className="space-y-2 text-sm">
            {checks.map(([ok, name, why]) => (
              <li key={name} className="flex items-start gap-2">
                <Icon
                  name={ok === undefined ? "clock" : ok ? "check" : "warning"}
                  size={16}
                  className={ok === undefined ? "text-ink-3" : ok ? "text-up-ink" : "text-warn-ink"}
                />
                <span>
                  {name}
                  {why && <span className="block text-xs text-ink-3">{why}</span>}
                </span>
              </li>
            ))}
          </ul>
        </Card>
        {b && <BackupPanel data={b} L={L} />}
        <Card title={L("الأدوار والصلاحيات", "Roles and permissions")} icon="key" className="lg:col-span-2">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-sm">
              <thead>
                <tr>
                  <th />
                  {ROLES.map((r) => (
                    <th key={r} className="p-2 text-center font-medium text-ink-2">
                      {T(ROLE_LABELS[r])}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {PERMISSIONS.map((p) => (
                  <tr key={p} className="border-t border-hair">
                    <td className="p-2">{L(...WORDS[p]!)}</td>
                    {ROLES.map((r) => (
                      <td key={r} className="p-2 text-center">
                        {can(r, p) ? (
                          <Icon name="check" size={15} className="mx-auto text-accent" />
                        ) : (
                          <span className="text-ink-3">·</span>
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Note className="mt-3">
            {L(
              "الخزنة الخاصة للمالك وحده، حتى المدير والمطوّر لا يريان أسماء ملفاتها.",
              "The private vault is the owner's alone: even admins and developers can't see its file names.",
            )}{" "}
            <Badge tone="gold">{L("المالك", "Owner")}</Badge>
          </Note>
        </Card>
        <div className="lg:col-span-2">
          <AuditLog />
        </div>
      </div>
    </>
  );
}
export const SecurityView = () => (
  <StaffOnly need="audit.read">
    <Inner />
  </StaffOnly>
);
