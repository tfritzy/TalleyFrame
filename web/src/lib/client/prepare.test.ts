import { describe, expect, it } from "vitest";
import { trimmedBytes, worthTrimming } from "./prepare";

const facts = (bitrate: number, duration = 600) => ({ duration, width: 1920, height: 1080, bitrate });

describe("prepare", () => {
  it("estimates a trimmed part from the original's bitrate", () => {
    const f = facts(19_000_000, 35 * 60);
    const part = trimmedBytes(12 * 60, f);
    expect(part).toBeGreaterThan(1.7e9);
    expect(part).toBeLessThan(1.8e9);
  });

  it("offers trimming only for long videos", () => {
    expect(worthTrimming(facts(5_000_000, 11 * 60))).toBe(true);
    expect(worthTrimming(facts(5_000_000, 9 * 60))).toBe(false);
  });
});
