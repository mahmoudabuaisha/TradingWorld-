const AR: Record<string, string> = {
  "Swing High": "قمة",
  "Swing Low": "قاع",
  "bullish FVG": "فجوة صاعدة",
  "bearish FVG": "فجوة هابطة",
  "bullish OB": "كتلة أوامر صاعدة",
  "bearish OB": "كتلة أوامر هابطة",
  "Equal Highs": "قمم متساوية",
  "Equal Lows": "قيعان متساوية",
  "Previous Day High": "قمة أمس",
  "Previous Day Low": "قاع أمس",
  "Previous Week High": "قمة الأسبوع السابق",
  "Previous Week Low": "قاع الأسبوع السابق",
  "ASIA Session High": "قمة جلسة آسيا",
  "ASIA Session Low": "قاع جلسة آسيا",
  "LONDON Session High": "قمة جلسة لندن",
  "LONDON Session Low": "قاع جلسة لندن",
  "NEW_YORK Session High": "قمة جلسة نيويورك",
  "NEW_YORK Session Low": "قاع جلسة نيويورك",
};
/** The engine names a key level in English, timeframe first ("1h bearish FVG"); this is the same name in the reader's language. */
export function levelName(label: string, ar: boolean): string {
  if (!ar) return label;
  const m = /^(\d+\w+ )?(.+?)( ×\d+)?$/.exec(label);
  const name = m && AR[m[2]!];
  if (!name) return label;
  // the number and the timeframe read left to right inside the Arabic name; without the marks a canvas label scrambles them
  const ltr = (s?: string) => (s ? ` \u2066${s.trim()}\u2069` : "");
  return `\u2067${name}${ltr(m[3])}${ltr(m[1])}\u2069`;
}
