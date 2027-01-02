import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  createFallowPreset,
  createVitestPreset,
  GuardrailPolicyError,
  resolvePackagedPresetPaths,
} from "../src/index.js";

describe("createFallowPreset", () => {
  it("produces strict defaults for a thin consumer layout", () => {
    const preset = createFallowPreset();
    expect(preset.health.maxFileLines).toBe(250);
    expect(preset.duplication).toEqual({
      enabled: true,
      minTokens: 50,
      minLines: 5,
      minOccurrences: 2,
    });
    expect(preset.bannedDependencies["three"]).toBeDefined();
    expect(preset.bannedDependencies["@dimforge/rapier3d-deterministic-compat"]).toBeDefined();
    expect(preset.ignorePatterns).toContain(".worktrees/**");
  });

  it("composes extra entries, zones, and rules without losing core constraints", () => {
    const preset = createFallowPreset({
      entry: ["src/main.ts"],
      supportEntry: ["vite.config.ts"],
      extraZones: [{ name: "audio", patterns: ["src/audio/**"] }],
      extraRules: [{ from: "audio", allow: ["sim"] }],
    });
    expect(preset.entry).toContain("src/main.ts");
    expect(preset.supportEntry).toContain("vite.config.ts");
    expect(preset.boundaries.zones.some((zone) => zone.name === "audio")).toBe(true);
    expect(preset.boundaries.rules.some((r) => r.from === "audio")).toBe(true);
  });

  it("refuses silent weakening of maxFileLines or duplication", () => {
    expect(() => createFallowPreset({ health: { maxFileLines: 999 } })).toThrow(
      GuardrailPolicyError,
    );
    expect(() => createFallowPreset({ duplication: { enabled: false } })).toThrow(
      GuardrailPolicyError,
    );
  });
});

describe("createVitestPreset", () => {
  it("defaults to node environment and discovers thin-consumer tests", () => {
    const preset = createVitestPreset();
    expect(preset.test.environment).toBe("node");
    expect(preset.test.include).toEqual(["tests/**/*.test.ts", "src/**/*.test.ts"]);
  });

  it("merges extra include patterns and setupFiles cleanly", () => {
    const preset = createVitestPreset({
      include: ["packages/*/tests/**/*.test.ts"],
      setupFiles: ["./tests/setup.ts"],
    });
    expect(preset.test.include).toEqual(["packages/*/tests/**/*.test.ts"]);
    expect(preset.test.setupFiles).toEqual(["./tests/setup.ts"]);
  });
});

describe("resolvePackagedPresetPaths", () => {
  it("resolves all packaged JSON presets and generalized ast-grep rule directory", () => {
    const paths = resolvePackagedPresetPaths();
    for (const file of [
      paths.oxlintPreset,
      paths.biomePreset,
      paths.tsconfigPreset,
      paths.sgConfig,
      paths.rulesDir,
    ]) {
      expect(existsSync(file), `missing packaged asset: ${file}`).toBe(true);
    }

    const oxlint = z
      .object({ rules: z.record(z.string(), z.string()) })
      .parse(JSON.parse(readFileSync(paths.oxlintPreset, "utf8")));
    expect(oxlint.rules["typescript/no-explicit-any"]).toBe("error");

    const biome = z
      .object({ formatter: z.object({ indentWidth: z.number() }) })
      .parse(JSON.parse(readFileSync(paths.biomePreset, "utf8")));
    expect(biome.formatter.indentWidth).toBe(2);

    const tsconfig = z
      .object({
        compilerOptions: z.object({ strict: z.boolean(), erasableSyntaxOnly: z.boolean() }),
      })
      .parse(JSON.parse(readFileSync(paths.tsconfigPreset, "utf8")));
    expect(tsconfig.compilerOptions.strict).toBe(true);
    expect(tsconfig.compilerOptions.erasableSyntaxOnly).toBe(true);
  });
});
