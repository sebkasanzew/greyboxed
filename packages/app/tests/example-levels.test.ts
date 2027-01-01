import { DEFAULT_LEVEL_CONFIG, LevelConfigSchema } from "@greyboxed/contracts";
import { describe, expect, it } from "vitest";
import { collectExampleLevels, EXAMPLE_LEVEL_DEFINITIONS } from "../src/example-levels";
import { LEVEL_CATALOG, LEVEL_CATALOG_ENTRIES } from "../src/level-catalog";
import { lintLevelSpatialHealth } from "../src/level-spatial-lint";

describe("optional example levels auto-discovery", () => {
  it("returns an empty array when no example modules exist", () => {
    expect(collectExampleLevels({})).toEqual([]);
  });

  it("sorts discovered example levels by level.id and skips helper modules", () => {
    const alpha = { ...DEFAULT_LEVEL_CONFIG, id: "alpha" };
    const zeta = { ...DEFAULT_LEVEL_CONFIG, id: "zeta" };

    const result = collectExampleLevels({
      "./zeta.ts": { exampleLevel: { level: zeta, label: "Zeta", detail: "Last" } },
      "./helpers.ts": {},
      "./alpha.ts": {
        exampleLevel: { level: alpha, label: "Alpha", detail: "First", features: ["demo"] },
      },
    });

    expect(result.map((entry) => entry.level.id)).toEqual(["alpha", "zeta"]);
    expect(result[0]?.features).toEqual(["demo"]);
  });

  it("keeps DEFAULT_LEVEL_CONFIG as the first entry in LEVEL_CATALOG", () => {
    expect(LEVEL_CATALOG[0]).toBe(DEFAULT_LEVEL_CONFIG);
    expect(LEVEL_CATALOG_ENTRIES[0].id).toBe(DEFAULT_LEVEL_CONFIG.id);
    expect(LEVEL_CATALOG.length).toBe(1 + EXAMPLE_LEVEL_DEFINITIONS.length);
  });

  it("validates every discovered example level against schema and spatial lint", () => {
    for (const entry of EXAMPLE_LEVEL_DEFINITIONS) {
      expect(LevelConfigSchema.safeParse(entry.level).success).toBe(true);
      const errors = lintLevelSpatialHealth(entry.level).filter((f) => f.severity === "error");
      expect(errors).toEqual([]);
    }
  });
});
