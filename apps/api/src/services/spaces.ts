import { can, type SpaceRole } from "@tradingworld/shared";
import type { Doc, Repositories } from "../repositories/memory.js";
import type { JwtUser } from "../plugins/auth.js";

/** Rooms and teams: one membership check for posts, chat, files, tasks and meetings. */
export interface SpaceData {
  kind: "room" | "team";
  name: string;
  description: string;
  rules: string;
  cover?: string;
  archived?: boolean;
}
export interface MemberData {
  role: SpaceRole;
  joinedAt: number;
}
export const memberKey = (spaceId: string, userId: string) => `${spaceId}:${userId}`;
export async function membership(repos: Repositories, spaceId: string, userId: string): Promise<MemberData | undefined> {
  const m = await repos.docs.byKey("member", memberKey(spaceId, userId));
  return m && !m.deletedAt ? (m.data as unknown as MemberData) : undefined;
}
/** Undefined = no access, and the space answers as if it did not exist. Moderators of the platform read, to act on reports. */
export async function spaceAccess(
  repos: Repositories,
  spaceId: string,
  user: Pick<JwtUser, "id" | "role">,
): Promise<{ space: Doc; role?: SpaceRole } | undefined> {
  const space = await repos.docs.get("space", spaceId);
  if (!space) return undefined;
  const m = await membership(repos, spaceId, user.id);
  if (m) return { space, role: m.role };
  return can(user.role, "community.moderate") && space.status === "reported" ? { space } : undefined;
}
