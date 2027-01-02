import { describe, expect, it } from "vitest";
import {
  CORE_GUARDRAIL_DEFAULTS,
  defineGuardrailsConfig,
  GuardrailPolicyError,
  GuardrailsConfigInputSchema,
} from "../src/index.js";

describe("defineGuardrailsConfig", () => {
  it("returns strict core defaults when given an empty object", () => {
    const config = defineGuardrailsConfig({});
    expect(config.health.maxFileLines).toBe(CORE_GUARDRAIL_DEFAULTS.maxFileLines);
    expect(config.duplication.minTokens).toBe(CORE_GUARDRAIL_DEFAULTS.duplicationMinTokens);
    expect(config.duplication.minLines).toBe(CORE_GUARDRAIL_DEFAULTS.duplicationMinLines);
    expect(config.duplication.minOccurrences).toBe(
      CORE_GUARDRAIL_DEFAULTS.duplicationMinOccurrences,
    );
    expect(config.extraRuleDirs).toEqual([]);
    expect(config.overrides).toEqual([]);
    expect(config.determinism.seeds).toEqual([42, 1337, 9001]);
  });

  it("allows tightening thresholds and adding composable extensions without overrides", () => {
    const config = defineGuardrailsConfig({
      health: { maxFileLines: 200 },
      extraRuleDirs: ["custom-rules"],
      extraFallowEntries: ["src/main.ts"],
      extraSupportEntries: ["vite.config.ts"],
      extraFallowZones: [{ name: "audio", patterns: ["src/audio/**"] }],
      extraFallowRules: [{ from: "audio", allow: ["contracts"] }],
      bundleBudgets: [{ name: "game-chunk", match: "^index-.*\\.js$", maxKb: 400 }],
      determinism: { seeds: [7, 99], ticksPerSeed: 60 },
    });

    expect(config.health.maxFileLines).toBe(200);
    expect(config.extraRuleDirs).toEqual(["custom-rules"]);
    expect(config.extraFallowEntries).toEqual(["src/main.ts"]);
    expect(config.extraFallowZones).toEqual([{ name: "audio", patterns: ["src/audio/**"] }]);
    expect(config.bundleBudgets).toHaveLength(1);
    expect(config.determinism).toEqual({ seeds: [7, 99], ticksPerSeed: 60 });
    expect(config.overrides).toEqual([]);
  });

  it("refuses silent weakening of maxFileLines, duplication, and disabledRules", () => {
    expect(() => defineGuardrailsConfig({ health: { maxFileLines: 999 } })).toThrow(
      GuardrailPolicyError,
    );
    expect(() => defineGuardrailsConfig({ duplication: { minTokens: 120 } })).toThrow(
      GuardrailPolicyError,
    );
    expect(() => defineGuardrailsConfig({ duplication: { minLines: 20 } })).toThrow(
      GuardrailPolicyError,
    );
    expect(() => defineGuardrailsConfig({ disabledRules: ["no-explicit-any"] })).toThrow(
      GuardrailPolicyError,
    );
    expect(() =>
      defineGuardrailsConfig({
        health: { maxFileLines: 400 },
        overrides: [
          { rule: "health.maxFileLines", reason: "forgot ack", acknowledgeWeakening: false },
        ],
      }),
    ).toThrow(GuardrailPolicyError);
  });

  it("records explicit acknowledged overrides so doctor/CI can surface drift", () => {
    const config = defineGuardrailsConfig({
      health: { maxFileLines: 320 },
      disabledRules: ["no-native-select-html"],
      overrides: [
        {
          rule: "health.maxFileLines",
          reason: "Legacy level importer pending split in #42",
          acknowledgeWeakening: true,
        },
        {
          rule: "no-native-select-html",
          reason: "Temporary migration shim for legacy debug page",
          acknowledgeWeakening: true,
        },
      ],
    });

    expect(config.health.maxFileLines).toBe(320);
    expect(config.disabledRules).toEqual(["no-native-select-html"]);
    expect(config.overrides).toHaveLength(2);
    expect(config.overrides[0]?.rule).toBe("health.maxFileLines");
  });

  it("rejects unknown config keys via strict Zod schema", () => {
    const raw: unknown = JSON.parse('{"unknownKnob": true}');
    expect(() => GuardrailsConfigInputSchema.parse(raw)).toThrow();
  });
});
