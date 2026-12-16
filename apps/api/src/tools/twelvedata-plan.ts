/**
 * Twelve Data plan — asks the API which plan the key in the environment belongs to (`/api_usage`):
 *   node apps/api/dist/tools/twelvedata-plan.js
 * Prints one `name=value` line per fact (plan, per_minute, used_minute, and on the free plan per_day and used_today),
 * for deploy/sources.sh to set the budgets from. Exit code 1 with the API's reason when the key is refused.
 */
import { loadConfig } from "../config.js";
import { TwelveDataProvider } from "../providers/twelvedata.js";

const cfg = loadConfig();
if (!cfg.TWELVEDATA_API_KEY) {
  console.error("FAIL     : TWELVEDATA_API_KEY is not set");
  process.exit(1);
}
const provider = new TwelveDataProvider({ apiKey: cfg.TWELVEDATA_API_KEY, baseUrl: cfg.TWELVEDATA_API_URL, creditsPerMinute: 8 });
try {
  const u = await provider.usage();
  console.log(`plan=${u.plan.replace(/[^a-z0-9+_-]/g, "")}`);
  console.log(`per_minute=${u.perMinute}`);
  console.log(`used_minute=${u.usedThisMinute}`);
  if (u.perDay !== undefined) console.log(`per_day=${u.perDay}`);
  if (u.usedToday !== undefined) console.log(`used_today=${u.usedToday}`);
  process.exit(0);
} catch (e) {
  console.error("FAIL     :", (e as Error).message);
  process.exit(1);
}
