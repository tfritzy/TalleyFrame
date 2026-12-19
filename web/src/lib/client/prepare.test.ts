import { describe, expect, it } from "vitest";
import { preparedBitrate, preparedBytes, worthShrinking } from "./prepare";

const facts = (bitrate: number, duration = 600) => ({ duration, width: 1920, height: 1080, fps: 30, bitrate });

describe("prepare", () => {
  it("never encodes above the source bitrate", () => {
    expect(preparedBitrate(facts(1_000_000))).toBe(1_000_000);
    expect(preparedBitrate(facts(20_000_000))).toBe(2_000_000);
    expect(preparedBitrate(facts(50_000))).toBe(600_000);
  });

  it("estimates a phone video at about a tenth of its size", () => {
    const f = facts(19_000_000, 35 * 60);
    const original = (f.bitrate * f.duration) / 8;
    expect(preparedBytes(f.duration, f)).toBeLessThan(original / 8);
    expect(worthShrinking(f)).toBe(true);
  });

  it("uploads a small low-bitrate video as it is", () => {
    expect(worthShrinking(facts(90_000, 660))).toBe(false);
    expect(worthShrinking(facts(2_500_000))).toBe(false);
  });
});
