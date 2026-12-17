import { describe, expect, it } from "vitest";
import { formatCents, formatDuration, quote } from "./plans";
import { plural } from "./text";

describe("quote", () => {
  it("rounds up to the next tenth of a minute", () => {
    expect(quote(61, "standard").billableTenths).toBe(11);
    expect(quote(60, "standard").billableTenths).toBe(10);
    expect(quote(1, "standard").billableTenths).toBe(1);
    expect(quote(30.03, "standard").billableTenths).toBe(5);
    expect(quote(53.97, "standard").billableTenths).toBe(9);
  });

  it("charges three times the minutes for high accuracy", () => {
    expect(quote(60, "high").billableTenths).toBe(30);
  });

  it("has a minimum price per video", () => {
    expect(quote(30, "standard").payPerVideoCents).toBe(200);
    expect(quote(60 * 60, "standard").payPerVideoCents).toBe(300);
  });
});

describe("formatting", () => {
  it("formats money, durations and plurals", () => {
    expect(formatCents(1400)).toBe("$14");
    expect(formatCents(250)).toBe("$2.50");
    expect(formatDuration(3725)).toBe("1:02:05");
    expect(plural("person")).toBe("people");
    expect(plural("bus")).toBe("buses");
    expect(plural("traffic light")).toBe("traffic lights");
  });
});
