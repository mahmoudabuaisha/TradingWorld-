import { describe, expect, it } from "vitest";
import { levelName } from "../index.js";

const plain = (s: string) => s.replace(/[\u2066-\u2069]/g, "");
describe("key level names", () => {
  it("reads in Arabic with the timeframe last, and keeps the engine's English name otherwise", () => {
    expect(plain(levelName("1h bearish FVG", true))).toBe("فجوة هابطة 1h");
    expect(plain(levelName("4h Equal Highs ×2", true))).toBe("قمم متساوية ×2 4h");
    expect(plain(levelName("Previous Day High", true))).toBe("قمة أمس");
    expect(plain(levelName("ASIA Session High", true))).toBe("قمة جلسة آسيا");
    expect(levelName("1h bearish FVG", false)).toBe("1h bearish FVG");
    expect(levelName("London open", true), "an unknown name is shown as it is").toBe("London open");
  });
});
