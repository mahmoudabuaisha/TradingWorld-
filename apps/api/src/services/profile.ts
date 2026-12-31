import { DEFAULT_VISIBILITY, memberNumber, PROFILE_FIELDS, type ProfileField, type Visibility } from "@tradingworld/shared";
import type { Doc, Repositories, User } from "../repositories/memory.js";
import { achievementsOf } from "./progress.js";

export interface ProfileData {
  bio?: string;
  country?: string;
  tz?: string;
  links?: { label: string; url: string }[];
  avatar?: string;
  cover?: string;
  visibility?: Partial<Record<ProfileField, Visibility>>;
  contact?: "nobody" | "following" | "everyone";
  follow?: "everyone" | "approve" | "nobody";
  hiddenAchievements?: string[];
  verified?: boolean;
}
export async function profileDoc(repos: Repositories, userId: string): Promise<Doc> {
  return (
    (await repos.docs.byKey("profile", userId)) ??
    (await repos.docs
      .create({ collection: "profile", ownerId: userId, key: userId, data: {} })
      .catch(async () => (await repos.docs.byKey("profile", userId))!))
  );
}
export const visibilityOf = (p: ProfileData): Record<ProfileField, Visibility> => ({ ...DEFAULT_VISIBILITY, ...p.visibility });

const edge = (from: string, to: string) => `${from}>${to}`;
export const isFollowing = async (repos: Repositories, from: string, to: string) =>
  (await repos.docs.byKey("follow", edge(from, to)))?.status;
export const isBlocked = async (repos: Repositories, by: string, who: string) => !!(await repos.docs.byKey("block", edge(by, who)));
export { edge };

/** Do two users share a team? That is the middle audience of a profile field. */
export async function shareTeam(repos: Repositories, a: string, b: string): Promise<boolean> {
  const mine = await repos.docs.list({ collection: "member", ownerId: a });
  const theirs = new Set((await repos.docs.list({ collection: "member", ownerId: b })).map((m) => m.scopeId));
  for (const m of mine)
    if (m.scopeId && theirs.has(m.scopeId)) {
      const s = await repos.docs.get("space", m.scopeId);
      if ((s?.data as { kind?: string } | undefined)?.kind === "team") return true;
    }
  return false;
}

/**
 * The public side of a profile, built field by field from what its owner opened to this viewer. Email, balance, trades,
 * risk, state of mind and messages are not in this function at all, so no setting can leak them.
 */
export async function publicProfile(repos: Repositories, u: User, viewer: { id: string } | undefined) {
  const p = (await profileDoc(repos, u.id)).data as ProfileData;
  const own = viewer?.id === u.id;
  const team = !own && viewer ? await shareTeam(repos, viewer.id, u.id) : false;
  const v = visibilityOf(p);
  const see = (f: ProfileField) => v[f] === "public" || own || (team && v[f] === "team");
  const identity =
    see("identity") || see("level")
      ? ((await repos.docs.byKey("rec:tradingIdentity", `${u.id}:me`))?.data as Record<string, unknown> | undefined)
      : undefined;
  const [followers, following] = await Promise.all([
    repos.docs.count({ collection: "follow", scopeId: u.id, status: "accepted" }),
    repos.docs.count({ collection: "follow", ownerId: u.id, status: "accepted" }),
  ]);
  const hidden = new Set(p.hiddenAchievements ?? []);
  return {
    username: u.username,
    displayName: u.displayName,
    member: memberNumber(u.memberNo),
    verified: !!p.verified,
    followers,
    following,
    avatar: see("avatar") ? p.avatar : undefined,
    cover: see("cover") ? p.cover : undefined,
    bio: see("bio") ? p.bio : undefined,
    country: see("country") ? p.country : undefined,
    links: see("links") ? p.links : undefined,
    joined: see("joined") ? u.createdAt : undefined,
    level: see("level") ? identity?.level : undefined,
    identity:
      see("identity") && identity
        ? {
            assets: identity.assets,
            schools: identity.schools,
            sessions: identity.sessions,
            timeframes: identity.timeframes,
            style: identity.style,
          }
        : undefined,
    learning: see("learning")
      ? { completed: await repos.docs.count({ collection: "rec:contentProgress", ownerId: u.id, status: "completed" }) }
      : undefined,
    achievements: see("achievements") ? (await achievementsOf(repos, u.id)).filter((a) => a.at && !hidden.has(a.id)) : undefined,
    watchlist: see("watchlist") ? await repos.watchlists.get(u.id) : undefined,
    posts: see("posts")
      ? (await repos.docs.list({ collection: "post", ownerId: u.id, status: "visible", order: "created", limit: 10 }))
          .filter((d) => !d.scopeId)
          .map((d) => ({
            id: d.id,
            title: d.data.title,
            body: String(d.data.body).slice(0, 280),
            channel: d.data.channel,
            createdAt: d.createdAt,
          }))
      : undefined,
    shows: PROFILE_FIELDS.filter(see),
  };
}
