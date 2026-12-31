import { isStaff, modulesOfAtlas, roleAtLeast, type AtlasId, type PlatformModule, type Role } from "@tradingworld/shared";
import type { IconName } from "../Icon";

export const AREA_ICONS: Record<AtlasId, IconName> = {
  home: "sheet",
  analysis: "analysis",
  markets: "markets",
  lab: "lab",
  journal: "journal",
  learn: "cap",
  community: "community",
  tools: "tools",
  account: "user",
  admin: "admin",
};
/** What this person can open. The server decides again on every request; here it only decides what is drawn. */
export function visibleModules(id: AtlasId, role?: string): PlatformModule[] {
  return modulesOfAtlas(id).filter((m) => m.minRole === "user" || (!!role && isStaff(role) && roleAtLeast(role as Role, m.minRole)));
}
