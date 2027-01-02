import {
  CORE_GUARDRAIL_DEFAULTS,
  defineGuardrailsConfig,
  type GuardrailOverride,
  type ResolvedFallowRule,
  type ResolvedFallowZone,
} from "../config.js";

export interface FallowPresetOptions {
  readonly entry?: readonly string[];
  readonly supportEntry?: readonly string[];
  readonly ignorePatterns?: readonly string[];
  readonly health?: {
    readonly maxFileLines?: number;
  };
  readonly duplication?: {
    readonly enabled?: boolean;
    readonly minTokens?: number;
    readonly minLines?: number;
    readonly minOccurrences?: number;
  };
  readonly extraZones?: readonly ResolvedFallowZone[];
  readonly extraRules?: readonly ResolvedFallowRule[];
  readonly overrides?: readonly GuardrailOverride[];
}

export interface FallowBannedDependencyRule {
  readonly reason: string;
  readonly allowWorkspaces: readonly string[];
}

export interface FallowPresetConfig {
  readonly entry: readonly string[];
  readonly supportEntry: readonly string[];
  readonly ignorePatterns: readonly string[];
  readonly duplication: {
    readonly enabled: boolean;
    readonly minTokens: number;
    readonly minLines: number;
    readonly minOccurrences: number;
  };
  readonly health: {
    readonly maxFileLines: number;
  };
  readonly bannedDependencies: Readonly<Record<string, FallowBannedDependencyRule>>;
  readonly boundaries: {
    readonly zones: readonly ResolvedFallowZone[];
    readonly rules: readonly ResolvedFallowRule[];
  };
}

const DEFAULT_IGNORE_PATTERNS: readonly string[] = [
  "dist/**",
  "coverage/**",
  "reports/**",
  ".stryker-tmp/**",
  ".worktrees/**",
];

const DEFAULT_BANNED_DEPENDENCIES: Readonly<Record<string, FallowBannedDependencyRule>> = {
  three: {
    reason: "Only render-three may depend on three.js.",
    allowWorkspaces: ["@greyboxed/render-three"],
  },
  "@dimforge/rapier3d-deterministic-compat": {
    reason: "Only sim may depend on Rapier.",
    allowWorkspaces: ["@greyboxed/sim"],
  },
};

const DEFAULT_CONSUMER_ZONES: readonly ResolvedFallowZone[] = [
  { name: "sim", patterns: ["src/sim/**"] },
  { name: "app", patterns: ["src/**"] },
];

const DEFAULT_CONSUMER_RULES: readonly ResolvedFallowRule[] = [
  { from: "sim", allow: [] },
  { from: "app", allow: ["sim"] },
];

/** Builds a validated Fallow configuration preset merging consumer zones, rules, and overrides. */
export function createFallowPreset(options: FallowPresetOptions = {}): FallowPresetConfig {
  const validated = defineGuardrailsConfig({
    ...(options.health !== undefined ? { health: options.health } : {}),
    ...(options.duplication !== undefined ? { duplication: options.duplication } : {}),
    ...(options.entry !== undefined ? { extraFallowEntries: [...options.entry] } : {}),
    ...(options.supportEntry !== undefined
      ? { extraSupportEntries: [...options.supportEntry] }
      : {}),
    ...(options.extraZones !== undefined
      ? {
          extraFallowZones: options.extraZones.map((zone) =>
            zone.publicFiles !== undefined
              ? {
                  name: zone.name,
                  patterns: [...zone.patterns],
                  publicFiles: [...zone.publicFiles],
                }
              : { name: zone.name, patterns: [...zone.patterns] },
          ),
        }
      : {}),
    ...(options.extraRules !== undefined
      ? {
          extraFallowRules: options.extraRules.map((rule) => ({
            from: rule.from,
            allow: [...rule.allow],
          })),
        }
      : {}),
    ...(options.overrides !== undefined ? { overrides: [...options.overrides] } : {}),
  });

  const ignoreSet = new Set([...DEFAULT_IGNORE_PATTERNS, ...(options.ignorePatterns ?? [])]);
  const supportSet = new Set([
    "fallow.config.ts",
    "vitest.config.ts",
    ...validated.extraSupportEntries,
  ]);

  return {
    entry: [...validated.extraFallowEntries],
    supportEntry: [...supportSet],
    ignorePatterns: [...ignoreSet],
    duplication: {
      enabled: validated.duplication.enabled,
      minTokens: validated.duplication.minTokens ?? CORE_GUARDRAIL_DEFAULTS.duplicationMinTokens,
      minLines: validated.duplication.minLines ?? CORE_GUARDRAIL_DEFAULTS.duplicationMinLines,
      minOccurrences:
        validated.duplication.minOccurrences ?? CORE_GUARDRAIL_DEFAULTS.duplicationMinOccurrences,
    },
    health: {
      maxFileLines: validated.health.maxFileLines,
    },
    bannedDependencies: DEFAULT_BANNED_DEPENDENCIES,
    boundaries: {
      zones: [...DEFAULT_CONSUMER_ZONES, ...validated.extraFallowZones],
      rules: [...DEFAULT_CONSUMER_RULES, ...validated.extraFallowRules],
    },
  };
}
