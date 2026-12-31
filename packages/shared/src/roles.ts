/**
 * Roles and what each may do. Every check runs on the server from this one table; the web uses the same table only to
 * decide what to draw. Roles are not a ladder: a developer runs the machines but does not see the owner's knowledge,
 * a coach writes lessons but does not touch plans or keys.
 */
export const ROLES = ["user", "student", "coach", "moderator", "developer", "admin", "owner"] as const;
export type Role = (typeof ROLES)[number];

export const PERMISSIONS = [
  "users.read",
  "users.manage",
  "roles.manage",
  "plans.manage",
  "content.edit",
  "content.publish",
  "community.moderate",
  "vault.manage",
  "engines.read",
  "engines.manage",
  "ops.read",
  "ops.manage",
  "flags.manage",
  "audit.read",
  "research.read",
  "calendar.manage",
] as const;
export type Permission = (typeof PERMISSIONS)[number];

const MATRIX: Record<Role, readonly Permission[]> = {
  user: [],
  student: [],
  coach: ["content.edit"],
  moderator: ["community.moderate"],
  developer: ["engines.read", "ops.read", "ops.manage", "research.read"],
  admin: PERMISSIONS.filter((p) => p !== "vault.manage"),
  owner: PERMISSIONS,
};

export function can(role: Role | string | undefined, permission: Permission): boolean {
  return !!role && (MATRIX[role as Role] ?? []).includes(permission);
}
export const permissionsOf = (role: Role): readonly Permission[] => MATRIX[role] ?? [];

/** staff = anyone who sees some part of the administration */
export const isStaff = (role: Role | string | undefined): boolean => !!role && (MATRIX[role as Role] ?? []).length > 0;

const RANK: Record<Role, number> = { user: 0, student: 1, coach: 2, moderator: 3, developer: 3, admin: 4, owner: 5 };
export function roleAtLeast(role: Role, min: Role): boolean {
  return RANK[role] >= RANK[min];
}
/** Who may give or take a role: never your own, only the owner touches admins and owners. */
export function canAssignRole(actor: Role, target: Role, next: Role): boolean {
  if (!can(actor, "roles.manage")) return false;
  if (actor === "owner") return true;
  return RANK[target] < RANK.admin && RANK[next] < RANK.admin;
}

export const ROLE_LABELS: Record<Role, { ar: string; en: string }> = {
  user: { ar: "عضو", en: "Member" },
  student: { ar: "طالب", en: "Student" },
  coach: { ar: "مدرب", en: "Coach" },
  moderator: { ar: "مشرف", en: "Moderator" },
  developer: { ar: "مطوّر", en: "Developer" },
  admin: { ar: "مدير", en: "Admin" },
  owner: { ar: "مالك", en: "Owner" },
};

export const ACCOUNT_STATUSES = ["active", "muted", "suspended", "deleting"] as const;
export type AccountStatus = (typeof ACCOUNT_STATUSES)[number];
