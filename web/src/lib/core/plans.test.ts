import { describe, expect, it } from "vitest";
import { chargeFor, formatCents, formatDuration, quote } from "./plans";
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

  it("uses free minutes first and charges $2 an hour for the rest", () => {
    expect(chargeFor(quote(35 * 60, "standard").billableTenths, 600)).toEqual({ freeTenths: 350, paidTenths: 0, cents: 0, leftoverTenths: 0 });
    expect(chargeFor(quote(3 * 3600, "standard").billableTenths, 600)).toEqual({ freeTenths: 600, paidTenths: 1200, cents: 400, leftoverTenths: 0 });
    expect(chargeFor(quote(5 * 60, "standard").billableTenths, 0)).toEqual({ freeTenths: 0, paidTenths: 50, cents: 100, leftoverTenths: 250 });
    expect(chargeFor(quote(31 * 60, "standard").billableTenths, 0)).toEqual({ freeTenths: 0, paidTenths: 310, cents: 104, leftoverTenths: 2 });
    expect(chargeFor(quote(24 * 3600, "standard").billableTenths, 0).cents).toBe(4800);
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
