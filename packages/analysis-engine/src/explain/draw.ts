import { levelName } from "./levels.js";
import type { AnalysisResult } from "../types.js";

/**
 * What the assistant draws, one step at a time, on its own layer. Each step carries the evidence the engine recorded, so
 * the text under a drawing is the reason it is there. The user's drawings are never read as input to be replaced, only
 * reviewed next to it.
 */
type Bi = { ar: string; en: string };
export interface DrawStep {
  id: string;
  kind: "structure" | "level" | "zone" | "invalidation" | "scenario";
  title: Bi;
  explain: Bi;
  shape:
    | { type: "line"; from: { time: number; price: number }; to?: { time: number; price: number } }
    | { type: "box"; time: number; top: number; bottom: number; direction: "bullish" | "bearish" };
}
export interface ReviewNote {
  drawingId: string;
  tone: "ok" | "check" | "nodata";
  text: Bi;
}
const LABEL = { bullish: { ar: "صاعد", en: "bullish" }, bearish: { ar: "هابط", en: "bearish" }, neutral: { ar: "محايد", en: "neutral" } };

export function drawingPlan(r: AnalysisResult, precision: number): DrawStep[] {
  if (r.base.bars < 100) return [];
  const f = (n: number) => n.toFixed(precision);
  const steps: DrawStep[] = [];
  for (const e of r.base.structure.events.slice(-2))
    steps.push({
      id: e.id,
      kind: "structure",
      title: { ar: `${e.kind} ${LABEL[e.direction].ar}`, en: `${LABEL[e.direction].en} ${e.kind}` },
      explain: {
        ar: `أغلقت شمعة ${e.direction === "bullish" ? "فوق" : "تحت"} ${f(e.level)}: ${e.kind === "CHoCH" ? "أول إشارة تغيّر في الهيكل" : "استمرار في اتجاه الهيكل"}. الذيول لا تُحسب كسرًا.`,
        en: `A candle closed ${e.direction === "bullish" ? "above" : "below"} ${f(e.level)}: ${e.kind === "CHoCH" ? "the first sign the structure is changing" : "the structure continues"}. Wicks do not count as a break.`,
      },
      shape: { type: "line", from: { time: e.time, price: e.level }, to: { time: r.lastCandleTime, price: e.level } },
    });
  for (const k of r.keyLevels.slice(0, 3))
    steps.push({
      id: k.id,
      kind: "level",
      title: { ar: levelName(k.label, true), en: k.label },
      explain: {
        ar: `مستوى من فريم ${k.timeframe} عند ${f(k.price)}، من أقرب المستويات للسعر. عنده تتجمع أوامر، وليس توقعًا لاتجاه.`,
        en: `A ${k.timeframe} level at ${f(k.price)}, among the nearest to price. Orders rest there; it is not a forecast.`,
      },
      shape: { type: "line", from: { time: r.lastCandleTime, price: k.price } },
    });
  for (const z of r.zones.slice(0, 3)) {
    steps.push({
      id: z.id,
      kind: "zone",
      title: { ar: z.nameAr, en: z.name },
      explain: {
        ar: `${z.explanation.summary.ar} ${z.explanation.reasons.map((x) => x.ar).join(" ")}`.trim(),
        en: `${z.explanation.summary.en} ${z.explanation.reasons.map((x) => x.en).join(" ")}`.trim(),
      },
      shape: { type: "box", time: z.createdTime, top: z.top, bottom: z.bottom, direction: z.direction },
    });
  }
  const first = r.zones[0];
  if (first)
    steps.push({
      id: `${first.id}-inv`,
      kind: "invalidation",
      title: { ar: "مستوى الإبطال", en: "Invalidation" },
      explain: { ar: first.invalidation.ar, en: first.invalidation.en },
      shape: { type: "line", from: { time: r.lastCandleTime, price: first.invalidation.price } },
    });
  return steps;
}

interface UserDrawing {
  id: string;
  kind: string;
  points: { time: number; price: number }[];
}
/** Reads the user's drawings against what the engine measured. It comments; it never edits. */
export function reviewDrawings(r: AnalysisResult, drawings: UserDrawing[], precision: number): ReviewNote[] {
  const f = (n: number) => n.toFixed(precision);
  const near = r.base.atr * 0.35;
  const levels = r.keyLevels;
  return drawings.map((d): ReviewNote => {
    const note = (tone: ReviewNote["tone"], ar: string, en: string): ReviewNote => ({ drawingId: d.id, tone, text: { ar, en } });
    if (r.base.bars < 100) return note("nodata", "عدد الشموع لا يكفي للمراجعة.", "Too few candles to review.");
    const [a, b] = d.points;
    if (!a) return note("nodata", "رسم بلا نقاط.", "A drawing with no points.");
    if (d.kind === "hline") {
      const k = [...levels].sort((x, y) => Math.abs(x.price - a.price) - Math.abs(y.price - a.price))[0];
      if (k && Math.abs(k.price - a.price) <= near)
        return note(
          "ok",
          `خطك عند ${f(a.price)} يطابق ${levelName(k.label, true)} (${f(k.price)}).`,
          `Your line at ${f(a.price)} agrees with ${k.label} (${f(k.price)}).`,
        );
      return note(
        "check",
        k
          ? `لا مستوى مقاس قرب ${f(a.price)}. أقرب مستوى ${levelName(k.label, true)} عند ${f(k.price)}.`
          : `لا مستوى مقاس قرب ${f(a.price)}.`,
        k ? `No measured level near ${f(a.price)}. The nearest is ${k.label} at ${f(k.price)}.` : `No measured level near ${f(a.price)}.`,
      );
    }
    if (!b) return note("nodata", "الرسم غير مكتمل.", "The drawing is not complete.");
    const top = Math.max(a.price, b.price);
    const bottom = Math.min(a.price, b.price);
    if (d.kind === "rect") {
      const z = r.zones.find((x) => x.bottom <= top && x.top >= bottom);
      const height = (top - bottom) / (r.base.atr || 1);
      if (height > 4)
        return note(
          "check",
          `منطقتك بارتفاع ${height.toFixed(1)} ATR: واسعة، فيصعب تحديد الإبطال.`,
          `Your zone is ${height.toFixed(1)} ATR tall: wide, so its invalidation is hard to place.`,
        );
      return z
        ? note(
            "ok",
            `منطقتك تتقاطع مع ${z.nameAr} (${f(z.bottom)} – ${f(z.top)})، درجتها ${z.score}.`,
            `Your zone overlaps ${z.name} (${f(z.bottom)} – ${f(z.top)}), scored ${z.score}.`,
          )
        : note(
            "check",
            "لا منطقة مقاسة تتقاطع معها. ما الدليل الذي رسمتها عليه؟",
            "No measured zone overlaps it. What evidence is it drawn on?",
          );
    }
    const swings = r.base.structure.swings;
    const touching = [a, b].filter((p) => swings.some((s) => Math.abs(s.price - p.price) <= near)).length;
    if (d.kind === "fib")
      return touching === 2
        ? note("ok", "طرفا الفيبوناتشي على قمة وقاع مؤكدين.", "Both ends of the Fibonacci sit on confirmed swings.")
        : note("check", "أحد طرفي الفيبوناتشي ليس على قمة أو قاع مؤكد.", "One end of the Fibonacci is not on a confirmed swing.");
    const slope = b.time === a.time ? 0 : (b.price - a.price) * Math.sign(b.time - a.time);
    const dir = slope > 0 ? "bullish" : slope < 0 ? "bearish" : "neutral";
    if (dir !== "neutral" && r.base.bias !== "neutral" && dir !== r.base.bias)
      return note(
        "check",
        `ميل الخط ${LABEL[dir].ar} بينما الهيكل ${LABEL[r.base.bias].ar} على هذا الفريم: تعارض يستحق التبرير.`,
        `The line is ${LABEL[dir].en} while the structure is ${LABEL[r.base.bias].en} on this timeframe: a conflict worth explaining.`,
      );
    return touching === 2
      ? note("ok", "نقطتا الخط على قمم أو قيعان مؤكدة.", "Both points of the line sit on confirmed swings.")
      : note("check", "نقطة على الأقل ليست على قمة أو قاع مؤكد.", "At least one point is not on a confirmed swing.");
  });
}
