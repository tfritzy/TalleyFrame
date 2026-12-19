import { describe, expect, it } from "vitest";
import everyday from "@/data/everyday.json";
import { hasTargetIcon } from "@/components/target-icon";
import { USE_CASES } from "@/lib/content/use-cases";
import { CATALOG, CATALOG_VALUES, DEFAULT_PRESET, searchCatalog } from "./catalog";
import { planTargets } from "./targets";

describe("catalog", () => {
  it("covers every everyday class once", () => {
    expect(new Set(CATALOG_VALUES).size).toBe(CATALOG_VALUES.length);
    const plan = planTargets(CATALOG_VALUES);
    expect([...plan.classes].sort()).toEqual([...everyday].sort());
  });

  it("has an icon for every item", () => {
    for (const value of CATALOG_VALUES) expect(hasTargetIcon(value), value).toBe(true);
  });

  it("only uses catalog items in presets", () => {
    for (const preset of [DEFAULT_PRESET, ...USE_CASES.map((u) => u.picker)]) {
      for (const value of [...preset.featured, ...preset.selected]) expect(CATALOG_VALUES).toContain(value);
      for (const value of preset.selected) expect(preset.featured).toContain(value);
    }
  });

  it("finds items by label and by other names", () => {
    expect(searchCatalog("truck").map((i) => i.value)).toEqual(["vehicle"]);
    expect(searchCatalog("phones").map((i) => i.value)).toEqual(["cell phone"]);
    expect(searchCatalog("Glove").map((i) => i.value)).toEqual(["baseball glove"]);
    expect(searchCatalog("animals").length).toBe(CATALOG.find((g) => g.name === "Animals")?.items.length);
    expect(searchCatalog("   ")).toEqual([]);
  });
});
