import { describe, expect, it } from "vitest";
import { planTargets, resolveTarget, viewOf } from "./targets";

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

  it("rejects anything outside the everyday list", () => {
    expect(() => planTargets(["cars", "shopping carts"])).toThrow("shopping carts");
    expect(resolveTarget("red delivery vans with ladders")[0]).toMatchObject({ source: "custom" });
  });

  it("rejects an empty list", () => {
    expect(() => planTargets(["  "])).toThrow();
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
