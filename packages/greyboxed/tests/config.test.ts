import { describe, expect, it } from "vitest";
import { defineConfig, GREYBOXED_VERSION, GreyboxedConfigSchema } from "../src/index";

describe("defineConfig / GreyboxedConfigSchema", () => {
  it("applies deterministic defaults for a minimal game config", () => {
    const config = defineConfig({
      id: "courtyard-demo",
      appName: "Courtyard Demo",
    });

    expect(GREYBOXED_VERSION).toBe("0.1.0");
    expect(config.id).toBe("courtyard-demo");
    expect(config.appName).toBe("Courtyard Demo");
    expect(config.levels).toEqual([{ id: "main", path: "./src/levels/main-level.ts" }]);
    expect(config.sim).toEqual({
      seed: 1337,
      tickRate: 60,
      runtime: "local",
    });
    expect(config.render).toEqual({
      backend: "auto",
    });
    expect(config.assets).toEqual({
      rawDir: "assets/raw",
      publicDir: "public/assets",
      manifestUrl: "/assets/colliders.manifest.json",
      artBible: "assets/art-bible.md",
    });
    expect(config.devWorkbench).toEqual({
      enabled: true,
      defaultOpen: false,
    });
    expect(config.guardrails).toEqual({});
    expect(Object.isFrozen(config)).toBe(true);
  });

  it("accepts explicit overrides for levels, sim, render, assets, workbench, and guardrails", () => {
    const config = defineConfig({
      id: "orbital-drift",
      appName: "Orbital Drift",
      levels: [
        { id: "hangar", path: "./src/levels/hangar.ts", title: "Hangar" },
        { id: "dock", path: "./src/levels/dock.ts" },
      ],
      sim: { seed: 9001, tickRate: 120, runtime: "worker" },
      render: { backend: "webgpu" },
      assets: {
        rawDir: "art/raw",
        publicDir: "static/assets",
        manifestUrl: "/static/assets/colliders.manifest.json",
        artBible: "art/BIBLE.md",
      },
      devWorkbench: { enabled: false, defaultOpen: false },
      guardrails: {
        maxFileLines: 200,
        mutationThreshold: 92,
        bundleBudgetsKb: {
          rapierRuntime: 5200,
          threeEngine: 750,
          appChunk: 400,
        },
      },
    });

    expect(config.levels).toHaveLength(2);
    expect(config.sim.runtime).toBe("worker");
    expect(config.sim.seed).toBe(9001);
    expect(config.sim.tickRate).toBe(120);
    expect(config.render.backend).toBe("webgpu");
    expect(config.guardrails.maxFileLines).toBe(200);
    expect(config.guardrails.bundleBudgetsKb?.appChunk).toBe(400);
  });

  it("rejects invalid ids, duplicate level ids, empty levels, and out-of-range seeds", () => {
    expect(() => defineConfig({ id: "Bad ID!", appName: "Test" })).toThrow();
    expect(() => defineConfig({ id: "valid-id", appName: "   " })).toThrow();
    expect(() => defineConfig({ id: "valid-id", appName: "Test", levels: [] })).toThrow();
    expect(() =>
      defineConfig({
        id: "valid-id",
        appName: "Test",
        levels: [
          { id: "dup", path: "./a.ts" },
          { id: "dup", path: "./b.ts" },
        ],
      }),
    ).toThrow(/Duplicate level id/);
    expect(() =>
      GreyboxedConfigSchema.parse({
        id: "valid-id",
        appName: "Test",
        sim: { seed: -1 },
      }),
    ).toThrow();
    expect(() =>
      GreyboxedConfigSchema.parse({
        id: "valid-id",
        appName: "Test",
        guardrails: { mutationThreshold: 105 },
      }),
    ).toThrow();
  });
});
