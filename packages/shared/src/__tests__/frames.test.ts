import { describe, expect, it } from "vitest";
import { buildFrame, chartFrame, frameStart } from "../timeframes.js";
import { hitTest, measure, rayEnd } from "../drawings.js";

const bars = (n: number, step: number, from: number) =>
  Array.from({ length: n }, (_, i) => ({ time: from + i * step, open: i, high: i + 2, low: i - 2, close: i + 1, volume: 1 }));

describe("custom timeframes", () => {
  it("builds from the largest served timeframe that divides it", () => {
    expect(chartFrame("45m")).toMatchObject({ base: "15m", factor: 3, step: 2700 });
    expect(chartFrame("6h")).toMatchObject({ base: "2h", factor: 3 });
    expect(chartFrame("2w")).toMatchObject({ base: "1w", factor: 2 });
    expect(chartFrame("1Y")).toMatchObject({ base: "1M", factor: 12 });
    expect(chartFrame("5m")).toMatchObject({ base: "5m", factor: 1 });
  });
  it("refuses what cannot be built from real bars", () => {
    for (const x of ["30s", "1t", "0m", "x", "1500m", "24h", "90M"]) expect(chartFrame(x)).toBeUndefined();
  });
  it("joins open, high, low, close and volume", () => {
    const f = chartFrame("45m")!;
    const out = buildFrame(bars(7, 900, 86400 * 20000), f);
    expect(out).toHaveLength(3);
    expect(out[0]).toEqual({ time: 86400 * 20000, open: 0, high: 4, low: -2, close: 3, volume: 3 });
    expect(out[2]!.volume).toBe(1);
  });
  it("opens years on 1 January and weeks on Monday", () => {
    expect(frameStart(Date.UTC(2026, 6, 1) / 1000, chartFrame("1Y")!)).toBe(Date.UTC(2026, 0, 1) / 1000);
    expect(new Date(frameStart(Date.UTC(2026, 6, 6) / 1000, chartFrame("2w")!) * 1000).getUTCDay()).toBe(1);
  });
});
describe("drawing geometry", () => {
  it("extends a ray to the plot's edge and hits it there", () => {
    expect(rayEnd({ x: 0, y: 0 }, { x: 10, y: 5 }, 100)).toEqual({ x: 100, y: 50 });
    expect(
      hitTest(
        {
          kind: "ray",
          pts: [
            { x: 0, y: 0 },
            { x: 10, y: 5 },
          ],
        },
        80,
        41,
        100,
      ),
    ).toEqual({ part: "body" });
    expect(
      hitTest(
        {
          kind: "trendline",
          pts: [
            { x: 0, y: 0 },
            { x: 10, y: 5 },
          ],
        },
        80,
        41,
        100,
      ),
    ).toBeUndefined();
  });
  it("measures price, percent, bars and time", () => {
    expect(measure({ time: 0, price: 100 }, { time: 3000, price: 102 }, 300)).toEqual({ change: 2, percent: 2, bars: 10, seconds: 3000 });
  });
});
