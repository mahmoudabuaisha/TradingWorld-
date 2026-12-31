import type { Repositories } from "../repositories/memory.js";

/** Feature flags: a stopped engine or section answers with a clear 503, keeps its data, and breaks nothing else. */
let cache: { at: number; repos: Repositories; value: Record<string, boolean> } | undefined;
async function read(repos: Repositories): Promise<Record<string, boolean>> {
  if (cache && cache.repos === repos && Date.now() - cache.at < 5000) return cache.value;
  const d = await repos.docs.byKey("flags", "all");
  cache = { at: Date.now(), repos, value: (d?.data ?? {}) as Record<string, boolean> };
  return cache.value;
}
async function set(repos: Repositories, key: string, on: boolean): Promise<void> {
  const d = (await repos.docs.byKey("flags", "all")) ?? (await repos.docs.create({ collection: "flags", key: "all", data: {} }));
  await repos.docs.update(d.id, { data: { ...d.data, [key]: on } });
  cache = undefined;
}
export const flags = Object.assign(read, { set });

/** which engine a route needs */
export const ROUTE_ENGINE: [RegExp, string][] = [
  [/^\/api\/v1\/analysis/, "zones"],
  [/^\/api\/v1\/confluence/, "confluence"],
  [/^\/api\/v1\/scanner/, "scanner"],
  [/^\/api\/v1\/(backtest|patterns)/, "backtest"],
  [/^\/api\/v1\/ai\//, "assistant"],
];
