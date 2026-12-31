/**
 * Plans are bundles of rights, checked on the server. No payment provider is connected: a plan is set by the
 * administration until the owner chooses one. A lower plan never deletes what was saved under a higher one: it stops
 * new items above the limit, everything stays readable and exportable.
 */
export const PLAN_IDS = ["free", "plus", "pro"] as const;
export type PlanId = (typeof PLAN_IDS)[number];

export interface PlanLimits {
  /** items of each workspace collection */
  records: number;
  demoAccounts: number;
  alerts: number;
  charts: number;
  filesMb: number;
  rooms: number;
  teams: number;
  /** assistant questions a day */
  aiDaily: number;
  backtestBars: number;
}
export interface Plan {
  id: PlanId;
  name: { ar: string; en: string };
  audience: { ar: string; en: string };
  limits: PlanLimits;
}

export const PLANS: Record<PlanId, Plan> = {
  free: {
    id: "free",
    name: { ar: "الأساسية", en: "Basic" },
    audience: { ar: "للبداية والتعلّم", en: "To start and learn" },
    limits: { records: 300, demoAccounts: 2, alerts: 20, charts: 2, filesMb: 50, rooms: 2, teams: 1, aiDaily: 30, backtestBars: 3000 },
  },
  plus: {
    id: "plus",
    name: { ar: "المتقدمة", en: "Plus" },
    audience: { ar: "للمتداول المنتظم", en: "For the regular trader" },
    limits: { records: 2000, demoAccounts: 5, alerts: 100, charts: 4, filesMb: 500, rooms: 10, teams: 3, aiDaily: 150, backtestBars: 5000 },
  },
  pro: {
    id: "pro",
    name: { ar: "الاحترافية", en: "Pro" },
    audience: { ar: "للمدربين والفرق", en: "For coaches and teams" },
    limits: {
      records: 10000,
      demoAccounts: 20,
      alerts: 500,
      charts: 4,
      filesMb: 2000,
      rooms: 50,
      teams: 20,
      aiDaily: 500,
      backtestBars: 5000,
    },
  },
};
export const planOf = (id: string | undefined): Plan => PLANS[(id as PlanId) in PLANS ? (id as PlanId) : "free"];
