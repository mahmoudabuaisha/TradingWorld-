/**
 * Platform Module Registry — the 60 product modules from the TraderWorld specification.
 * The registry drives navigation, feature flags, permissions and the progress tracker.
 * Adding a feature = adding an entry here + a route; nothing else needs rebuilding.
 */
export type ModuleGroup =
  | "core"
  | "analysis"
  | "intelligence"
  | "markets"
  | "tools"
  | "testing"
  | "journal"
  | "education"
  | "community"
  | "productivity"
  | "account"
  | "admin";

export type ModulePhase = "MVP" | "P2" | "P3" | "P4";
export type ModuleStatus = "planned" | "scaffold" | "in_progress" | "done" | "approved";

export interface PlatformModule {
  id: string;
  order: number;
  nameAr: string;
  nameEn: string;
  /** name of a line icon in the web design system */
  icon: string;
  group: ModuleGroup;
  route: string;
  phase: ModulePhase;
  status: ModuleStatus;
  /** minimal role allowed to see the module */
  minRole: "user" | "student" | "coach" | "moderator" | "admin" | "developer" | "owner";
}

type Row = [
  id: string,
  nameAr: string,
  nameEn: string,
  icon: string,
  group: ModuleGroup,
  route: string,
  phase: ModulePhase,
  minRole?: PlatformModule["minRole"],
];
/** In the order of the approved specification: a module's position is its section number. */
const ROWS: Row[] = [
  ["dashboard", "ورقة اليوم", "Daily Sheet", "sheet", "core", "/", "MVP"],
  ["analysis", "مركز التحليل", "Analysis Center", "analysis", "analysis", "/chart", "MVP"],
  ["proprietary-intel", "المعلومات الخاصة", "Private Knowledge", "lock", "admin", "/intel", "P2", "owner"],
  ["ai-assistant", "مساعد التحليل AI", "AI Assistant", "spark", "analysis", "/chart?panel=ai", "MVP"],
  ["strategies", "الاستراتيجيات", "Strategies", "layers", "analysis", "/strategies", "P2"],
  ["setups", "نماذج الفرص", "Setups", "target", "analysis", "/setups", "P2"],
  ["algorithms", "الخوارزميات والمحركات", "Algorithms and Engines", "brain", "admin", "/admin/algorithms", "P2", "developer"],
  ["scanner", "فاحص الأسواق", "Market Scanner", "filter", "markets", "/scanner", "P2"],
  ["market-map", "خريطة الأسواق", "Market Map", "map", "markets", "/market-map", "P3"],
  ["market-overview", "نظرة الأسواق", "Market Overview", "markets", "markets", "/markets", "MVP"],
  ["alerts", "التنبيهات", "Alerts", "bell", "markets", "/alerts", "MVP"],
  ["trading-clock", "ساعة التداول", "Trading Clock", "clock", "tools", "/tools/clock", "MVP"],
  ["sessions", "الجلسات", "Sessions", "sun", "tools", "/tools/sessions", "MVP"],
  ["news", "الأخبار", "News", "news", "markets", "/news", "P2"],
  ["calendar", "التقويم الاقتصادي", "Economic Calendar", "calendar", "markets", "/calendar", "P2"],
  ["risk-calculator", "حاسبة المخاطرة", "Risk Calculator", "scale", "tools", "/tools/risk", "MVP"],
  ["position-calculator", "حجم الصفقة", "Position Size", "wallet", "tools", "/tools/position", "MVP"],
  ["scenario-builder", "السيناريوهات", "Scenarios", "trend", "analysis", "/scenarios", "P2"],
  ["backtesting", "المختبر التاريخي", "Backtesting Lab", "lab", "testing", "/lab/backtest", "MVP"],
  ["replay", "إعادة السوق", "Market Replay", "history", "testing", "/lab/replay", "P3"],
  ["strategy-tester", "مختبر الاستراتيجية", "Strategy Lab", "layers", "testing", "/lab/strategy", "P3"],
  ["playbook", "دفتر التداول", "Playbook", "journal", "journal", "/playbook", "P2"],
  ["trader-memory", "ذاكرة المتداول", "Trader Memory", "brain", "journal", "/memory", "P3"],
  ["ai-trade-review", "مراجعة AI", "AI Review", "spark", "journal", "/journal/review", "P3"],
  ["pattern-search", "الأنماط التاريخية", "Historical Patterns", "search", "testing", "/lab/patterns", "P4"],
  ["confluence", "توافق التحليل", "Confluence", "check", "analysis", "/confluence", "MVP"],
  ["journal", "سجل التداول", "Trading Journal", "journal", "journal", "/journal", "MVP"],
  ["trade-tracker", "المتابعة والديمو", "Tracking and Demo", "briefcase", "journal", "/journal/tracker", "P2"],
  ["performance", "الأداء", "Performance", "trend", "journal", "/journal/performance", "P2"],
  ["psychology", "النفسية", "Mindset", "heart", "journal", "/journal/psychology", "P3"],
  ["routine", "الروتين", "Routine", "calendar", "productivity", "/routine", "P2"],
  ["notes", "الملاحظات", "Notes", "edit", "productivity", "/notes", "P2"],
  ["snapshots", "لقطات الشارت", "Chart Snapshots", "camera", "analysis", "/snapshots", "P2"],
  ["trade-chart-link", "ربط الصفقة", "Trade Links", "link", "journal", "/journal/links", "P2"],
  ["learn-from-trades", "التعلّم من الصفقات", "Learning from Trades", "learn", "journal", "/journal/lessons", "P3"],
  ["goals", "الأهداف", "Goals", "target", "productivity", "/goals", "P2"],
  ["from-zero", "ابدأ من الصفر", "From Zero", "flag", "education", "/academy/from-zero", "P2"],
  ["academy", "الأكاديمية", "Academy", "cap", "education", "/academy", "P2"],
  ["world-guide", "دليل التداول", "Trading Guide", "map", "education", "/academy/guide", "P2"],
  ["fundamentals", "أساسيات الأسواق", "Market Fundamentals", "markets", "education", "/academy/fundamentals", "P2"],
  ["dictionary", "القاموس", "Dictionary", "learn", "education", "/academy/dictionary", "P2"],
  ["islamic-guide", "التداول الشرعي", "Islamic Trading", "moon", "education", "/academy/islamic", "P2"],
  ["shariah", "الضوابط الشرعية", "Shariah Guidelines", "scale", "education", "/academy/shariah", "P2"],
  ["education", "المقالات", "Articles", "news", "education", "/academy/articles", "P2"],
  ["community", "المجتمع", "Community", "community", "community", "/community", "P3"],
  ["private-rooms", "الغرف والاجتماعات", "Rooms and Meetings", "chat", "community", "/community/rooms", "P3"],
  ["teams", "الفرق", "Teams", "briefcase", "community", "/community/teams", "P3"],
  ["progress-system", "الإنجازات", "Achievements", "trophy", "productivity", "/progress", "P3"],
  ["cloud-sync", "المزامنة", "Sync", "sync", "account", "/settings/sync", "P2"],
  ["global-search", "البحث الشامل", "Global Search", "search", "core", "/search", "P2"],
  ["alarms", "المنبهات", "Reminders", "alarm", "tools", "/tools/alarms", "P2"],
  ["timer", "المؤقت", "Timer", "timer", "tools", "/tools/timer", "MVP"],
  ["stopwatch", "ساعة الإيقاف", "Stopwatch", "timer", "tools", "/tools/stopwatch", "MVP"],
  ["calculator", "الحاسبة العامة", "Calculator", "tools", "tools", "/tools/calculator", "MVP"],
  ["timezone-converter", "محول الوقت", "Time Converter", "clock", "tools", "/tools/timezones", "MVP"],
  ["profile", "الملف الشخصي", "Profile", "user", "account", "/profile", "MVP"],
  ["settings", "الإعدادات", "Settings", "settings", "account", "/settings", "MVP"],
  ["admin", "الإدارة", "Administration", "admin", "admin", "/admin", "MVP", "moderator"],
  ["security", "الحماية والصلاحيات", "Security and Permissions", "shield", "admin", "/admin/security", "MVP", "admin"],
  ["subscriptions", "الباقات", "Plans", "card", "account", "/plans", "P3"],
];
export const PLATFORM_MODULES: PlatformModule[] = ROWS.map(([id, nameAr, nameEn, icon, group, route, phase, minRole], i) => ({
  id,
  order: i + 1,
  nameAr,
  nameEn,
  icon,
  group,
  route,
  phase,
  status: "done",
  minRole: minRole ?? "user",
}));

export const MODULE_GROUP_LABELS: Record<ModuleGroup, { ar: string; en: string }> = {
  core: { ar: "الأساس", en: "Core" },
  analysis: { ar: "التحليل", en: "Analysis" },
  intelligence: { ar: "الذكاء", en: "Intelligence" },
  markets: { ar: "الأسواق", en: "Markets" },
  tools: { ar: "الأدوات", en: "Tools" },
  testing: { ar: "الاختبار", en: "Testing" },
  journal: { ar: "السجل والأداء", en: "Journal & Performance" },
  education: { ar: "التعليم", en: "Education" },
  community: { ar: "المجتمع", en: "Community" },
  productivity: { ar: "الإنتاجية", en: "Productivity" },
  account: { ar: "الحساب", en: "Account" },
  admin: { ar: "الإدارة", en: "Admin" },
};

export function modulesByGroup(): Record<ModuleGroup, PlatformModule[]> {
  const out = {} as Record<ModuleGroup, PlatformModule[]>;
  for (const m of PLATFORM_MODULES) (out[m.group] ??= []).push(m);
  return out;
}

/**
 * The areas of the navigation. A module only needs a `group`; the menu follows from it.
 */
export type AtlasId = "home" | "analysis" | "markets" | "lab" | "journal" | "learn" | "community" | "tools" | "account" | "admin";

export interface Atlas {
  id: AtlasId;
  nameAr: string;
  nameEn: string;
  route: string;
  groups: ModuleGroup[];
}

export const ATLASES: Atlas[] = [
  { id: "home", nameAr: "ورقة اليوم", nameEn: "Daily Sheet", route: "/", groups: ["core", "productivity"] },
  { id: "analysis", nameAr: "مركز التحليل", nameEn: "Analysis", route: "/chart", groups: ["analysis", "intelligence"] },
  { id: "markets", nameAr: "الأسواق", nameEn: "Markets", route: "/markets", groups: ["markets"] },
  { id: "lab", nameAr: "المختبر", nameEn: "Lab", route: "/lab/backtest", groups: ["testing"] },
  { id: "journal", nameAr: "سجل التداول", nameEn: "Journal", route: "/journal", groups: ["journal"] },
  { id: "learn", nameAr: "التعليم", nameEn: "Learning", route: "/academy", groups: ["education"] },
  { id: "community", nameAr: "المجتمع", nameEn: "Community", route: "/community", groups: ["community"] },
  { id: "tools", nameAr: "الأدوات", nameEn: "Tools", route: "/tools/risk", groups: ["tools"] },
  { id: "account", nameAr: "الملف الشخصي", nameEn: "Profile", route: "/profile", groups: ["account"] },
  { id: "admin", nameAr: "الإدارة", nameEn: "Administration", route: "/admin", groups: ["admin"] },
];

export function atlasOf(group: ModuleGroup): Atlas | undefined {
  return ATLASES.find((a) => a.groups.includes(group));
}

export function modulesOfAtlas(id: AtlasId): PlatformModule[] {
  const atlas = ATLASES.find((a) => a.id === id);
  if (!atlas) return [];
  return PLATFORM_MODULES.filter((m) => atlas.groups.includes(m.group)).sort((a, b) => a.order - b.order);
}

const pathOf = (route: string) => route.split(/[?#]/)[0] ?? route;
/** The section a path belongs to: the longest matching route wins, on whole path segments. */
export function moduleForRoute(pathname: string): PlatformModule | undefined {
  const clean = pathOf(pathname);
  if (clean === "/") return PLATFORM_MODULES[0];
  return PLATFORM_MODULES.filter((m) => m.route !== "/" && (clean === pathOf(m.route) || clean.startsWith(`${pathOf(m.route)}/`))).sort(
    (a, b) => pathOf(b.route).length - pathOf(a.route).length || Number(/[?#]/.test(a.route)) - Number(/[?#]/.test(b.route)),
  )[0];
}
export function atlasForRoute(pathname: string): Atlas | undefined {
  const m = moduleForRoute(pathname);
  return m && atlasOf(m.group);
}
