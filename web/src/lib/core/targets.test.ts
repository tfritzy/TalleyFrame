import { describe, expect, it } from "vitest";
import { planTargets, resolveTarget, suggest, viewOf } from "./targets";

describe("targets", () => {
  it("maps common words onto the everyday model", () => {
    const plan = planTargets(["People", "bikes", "cars"]);
    expect(plan.model).toBe("everyday");
    expect(plan.classes).toEqual(["person", "bicycle", "car", "truck"]);
  });

  it("expands groups and removes duplicates", () => {
    expect(planTargets(["vehicles", "car"]).classes).toEqual(["car", "truck", "bus", "motorcycle", "bicycle"]);
    expect(planTargets(["trucks"]).targets.map((t) => t.label)).toEqual(["vehicle"]);
    expect(planTargets(["cars and trucks"]).model).toBe("everyday");
  });

  it("uses the open model for anything outside the everyday list", () => {
    const plan = planTargets(["cars", "shopping carts"]);
    expect(plan.model).toBe("open");
    expect(resolveTarget("shopping carts")[0].source).not.toBe("everyday");
  });

  it("keeps a description it does not recognise", () => {
    expect(resolveTarget("red delivery vans with ladders")[0]).toMatchObject({ source: "custom" });
  });

  it("rejects an empty list", () => {
    expect(() => planTargets(["  "])).toThrow();
  });

  it("suggests labels as you type", () => {
    expect(suggest("bic")).toContain("bicycle");
    expect(suggest("peo")).toContain("person");
  });

  it("uses the open model for overhead cameras and keeps the labels", () => {
    const plan = planTargets(["cars"], "overhead");
    expect(plan.model).toBe("open");
    expect(plan.classes).toEqual(["car", "truck"]);
    expect(viewOf(plan.model, ["cars"])).toBe("overhead");
    expect(viewOf("open", ["shopping cart"])).toBe("side");
    expect(viewOf("everyday", ["car"])).toBe("side");
  });
});
