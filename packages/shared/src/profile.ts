import { z } from "zod";
import { isTimeZone } from "./zones.js";

/**
 * One full private profile per user and a short public one the user composes. Every field has its own audience.
 * Balance, trades, risk, state of mind and messages have no public setting at all.
 */
export const VISIBILITIES = ["private", "team", "public"] as const;
export type Visibility = (typeof VISIBILITIES)[number];
export const PROFILE_FIELDS = [
  "avatar",
  "cover",
  "bio",
  "country",
  "links",
  "joined",
  "level",
  "identity",
  "learning",
  "achievements",
  "posts",
  "watchlist",
] as const;
export type ProfileField = (typeof PROFILE_FIELDS)[number];
export const DEFAULT_VISIBILITY: Record<ProfileField, Visibility> = {
  avatar: "public",
  cover: "public",
  bio: "private",
  country: "private",
  links: "private",
  joined: "private",
  level: "private",
  identity: "private",
  learning: "private",
  achievements: "private",
  posts: "public",
  watchlist: "private",
};
export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9](?:[a-z0-9._]{1,28})[a-z0-9]$/, "3 to 30 characters: a-z, 0-9, dot and underscore")
  .refine((s) => !/[._]{2}/.test(s), "no two marks in a row")
  .refine((s) => !["admin", "owner", "support", "traderworld", "system", "moderator"].includes(s), "reserved");
export const profilePatchSchema = z.object({
  displayName: z.string().trim().min(2).max(60).optional(),
  bio: z.string().trim().max(600).optional(),
  country: z.string().trim().max(60).optional(),
  tz: z.string().max(60).refine(isTimeZone).optional(),
  locale: z.enum(["ar", "en"]).optional(),
  links: z
    .array(z.object({ label: z.string().trim().min(1).max(40), url: z.string().url().startsWith("https://").max(300) }))
    .max(6)
    .optional(),
  avatar: z.string().max(80).nullable().optional(),
  cover: z.string().max(80).nullable().optional(),
  visibility: z.record(z.enum(PROFILE_FIELDS), z.enum(VISIBILITIES)).optional(),
  contact: z.enum(["nobody", "following", "everyone"]).optional(),
  follow: z.enum(["everyone", "approve", "nobody"]).optional(),
});
export const memberNumber = (n: number) => `TW-${String(n).padStart(5, "0")}`;

/** The placement test: concepts any general trading textbook covers, not the owner's method. */
export const PLACEMENT: {
  id: string;
  weight: 1 | 2 | 3;
  text: { ar: string; en: string };
  options: { ar: string; en: string }[];
  answer: number;
}[] = [
  {
    id: "spread",
    weight: 1,
    text: { ar: "ما هو السبريد؟", en: "What is the spread?" },
    options: [
      { ar: "الفرق بين سعر الشراء وسعر البيع", en: "The difference between the ask and the bid" },
      { ar: "عمولة شهرية للوسيط", en: "A monthly broker fee" },
      { ar: "المسافة بين الهدف والوقف", en: "The distance between target and stop" },
    ],
    answer: 0,
  },
  {
    id: "candle",
    weight: 1,
    text: { ar: "ماذا يمثل جسم الشمعة؟", en: "What does the body of a candle show?" },
    options: [
      { ar: "أعلى وأدنى سعر", en: "The high and the low" },
      { ar: "المسافة بين الافتتاح والإغلاق", en: "The distance between open and close" },
      { ar: "حجم التداول", en: "The volume" },
    ],
    answer: 1,
  },
  {
    id: "risk",
    weight: 1,
    text: { ar: "رصيد 10,000 ومخاطرة 1%: كم مبلغ المخاطرة؟", en: "A 10,000 balance at 1% risk: how much is at risk?" },
    options: [
      { ar: "10", en: "10" },
      { ar: "100", en: "100" },
      { ar: "1,000", en: "1,000" },
    ],
    answer: 1,
  },
  {
    id: "leverage",
    weight: 2,
    text: { ar: "ماذا تفعل الرافعة المالية؟", en: "What does leverage do?" },
    options: [
      { ar: "تقلل الخسارة المحتملة", en: "It lowers the possible loss" },
      {
        ar: "تزيد حجم المركز مقابل هامش أصغر، فتكبّر الربح والخسارة",
        en: "It opens a larger position on a smaller margin, so gains and losses both grow",
      },
      { ar: "تضمن تنفيذ الوقف بسعره", en: "It guarantees the stop price" },
    ],
    answer: 1,
  },
  {
    id: "structure",
    weight: 2,
    text: {
      ar: "في اتجاه صاعد، ما الذي يشير أولًا إلى احتمال تغيّر الهيكل؟",
      en: "In an uptrend, what first suggests the structure may be changing?",
    },
    options: [
      { ar: "إغلاق تحت آخر قاع مهم", en: "A close below the last significant low" },
      { ar: "شمعة حمراء واحدة", en: "One red candle" },
      { ar: "قمة أعلى جديدة", en: "A new higher high" },
    ],
    answer: 0,
  },
  {
    id: "recovery",
    weight: 2,
    text: { ar: "خسرت 20% من الحساب: كم تحتاج لتعود؟", en: "You lost 20% of the account: what gain gets it back?" },
    options: [
      { ar: "20%", en: "20%" },
      { ar: "25%", en: "25%" },
      { ar: "40%", en: "40%" },
    ],
    answer: 1,
  },
  {
    id: "expectancy",
    weight: 3,
    text: {
      ar: "نسبة نجاح 40%، ومتوسط ربح 2R، ومتوسط خسارة 1R: ما التوقع لكل صفقة؟",
      en: "40% winners at 2R on average, losers at 1R: what is the expectancy per trade?",
    },
    options: [
      { ar: "سالب", en: "Negative" },
      { ar: "+0.2R", en: "+0.2R" },
      { ar: "+0.8R", en: "+0.8R" },
    ],
    answer: 1,
  },
  {
    id: "lookahead",
    weight: 3,
    text: { ar: "ما هو تسرّب المستقبل في الاختبار التاريخي؟", en: "What is look-ahead in a backtest?" },
    options: [
      { ar: "استخدام معلومة لم تكن متاحة لحظة القرار", en: "Using information that was not available at the moment of the decision" },
      { ar: "اختبار فترة طويلة", en: "Testing a long period" },
      { ar: "حساب العمولة", en: "Counting the commission" },
    ],
    answer: 0,
  },
  {
    id: "oos",
    weight: 3,
    text: { ar: "لماذا نختبر خارج العينة؟", en: "Why test out of sample?" },
    options: [
      { ar: "لزيادة عدد الصفقات", en: "To get more trades" },
      { ar: "للتأكد أن النتيجة ليست تفصيلًا على بيانات بعينها", en: "To see whether the result was fitted to one stretch of data" },
      { ar: "لتقليل السبريد", en: "To lower the spread" },
    ],
    answer: 1,
  },
];
export function gradePlacement(answers: Record<string, number>): {
  score: number;
  suggested: "beginner" | "intermediate" | "professional";
  wrong: string[];
} {
  const total = PLACEMENT.reduce((s, q) => s + q.weight, 0);
  const got = PLACEMENT.reduce((s, q) => s + (answers[q.id] === q.answer ? q.weight : 0), 0);
  const score = Math.round((got / total) * 100);
  return {
    score,
    suggested: score >= 80 ? "professional" : score >= 40 ? "intermediate" : "beginner",
    wrong: PLACEMENT.filter((q) => answers[q.id] !== q.answer).map((q) => q.id),
  };
}
