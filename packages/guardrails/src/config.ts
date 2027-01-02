import { z } from "zod";

export const CORE_GUARDRAIL_DEFAULTS = {
  maxFileLines: 250,
  duplicationMinTokens: 50,
  duplicationMinLines: 5,
  duplicationMinOccurrences: 2,
  determinismSeeds: [42, 1337, 9001] as readonly number[],
  determinismTicksPerSeed: 120,
} as const;

export const GuardrailOverrideSchema = z.strictObject({
  rule: z.string().min(1),
  reason: z.string().min(1),
  acknowledgeWeakening: z.boolean(),
});

export type GuardrailOverride = z.infer<typeof GuardrailOverrideSchema>;

export const FallowZoneSchema = z.strictObject({
  name: z.string().min(1),
  patterns: z.array(z.string().min(1)).min(1),
  publicFiles: z.array(z.string().min(1)).optional(),
});

export const FallowRuleSchema = z.strictObject({
  from: z.string().min(1),
  allow: z.array(z.string().min(1)),
});

export const BundleBudgetSchema = z.strictObject({
  name: z.string().min(1),
  match: z.string().min(1),
  maxKb: z.number().positive(),
});

export type BundleBudget = z.infer<typeof BundleBudgetSchema>;

const HealthSchema = z.strictObject({
  maxFileLines: z.number().int().positive().default(CORE_GUARDRAIL_DEFAULTS.maxFileLines),
});

const DuplicationSchema = z.strictObject({
  enabled: z.boolean().default(true),
  minTokens: z.number().int().positive().default(CORE_GUARDRAIL_DEFAULTS.duplicationMinTokens),
  minLines: z.number().int().positive().default(CORE_GUARDRAIL_DEFAULTS.duplicationMinLines),
  minOccurrences: z
    .number()
    .int()
    .min(2)
    .default(CORE_GUARDRAIL_DEFAULTS.duplicationMinOccurrences),
});

const DeterminismSchema = z.strictObject({
  seeds: z
    .array(z.number().int())
    .min(1)
    .default([...CORE_GUARDRAIL_DEFAULTS.determinismSeeds]),
  ticksPerSeed: z
    .number()
    .int()
    .positive()
    .default(CORE_GUARDRAIL_DEFAULTS.determinismTicksPerSeed),
});

export const GuardrailsConfigInputSchema = z.strictObject({
  health: HealthSchema.default({ maxFileLines: CORE_GUARDRAIL_DEFAULTS.maxFileLines }),
  duplication: DuplicationSchema.default({
    enabled: true,
    minTokens: CORE_GUARDRAIL_DEFAULTS.duplicationMinTokens,
    minLines: CORE_GUARDRAIL_DEFAULTS.duplicationMinLines,
    minOccurrences: CORE_GUARDRAIL_DEFAULTS.duplicationMinOccurrences,
  }),
  determinism: DeterminismSchema.default({
    seeds: [...CORE_GUARDRAIL_DEFAULTS.determinismSeeds],
    ticksPerSeed: CORE_GUARDRAIL_DEFAULTS.determinismTicksPerSeed,
  }),
  extraRuleDirs: z.array(z.string().min(1)).default([]),
  extraFallowEntries: z.array(z.string().min(1)).default([]),
  extraSupportEntries: z.array(z.string().min(1)).default([]),
  extraFallowZones: z.array(FallowZoneSchema).default([]),
  extraFallowRules: z.array(FallowRuleSchema).default([]),
  bundleBudgets: z.array(BundleBudgetSchema).default([]),
  distAssetsDir: z.string().min(1).default("dist/assets"),
  assetsValidateCommand: z.array(z.string().min(1)).min(1).optional(),
  determinismCommand: z.array(z.string().min(1)).min(1).optional(),
  disabledRules: z.array(z.string().min(1)).default([]),
  overrides: z.array(GuardrailOverrideSchema).default([]),
});

export type GuardrailsConfigInput = z.input<typeof GuardrailsConfigInputSchema>;

export interface ResolvedFallowZone {
  readonly name: string;
  readonly patterns: readonly string[];
  readonly publicFiles?: readonly string[];
}

export interface ResolvedFallowRule {
  readonly from: string;
  readonly allow: readonly string[];
}

export interface GuardrailsConfig {
  readonly health: {
    readonly maxFileLines: number;
  };
  readonly duplication: {
    readonly enabled: boolean;
    readonly minTokens: number;
    readonly minLines: number;
    readonly minOccurrences: number;
  };
  readonly determinism: {
    readonly seeds: readonly number[];
    readonly ticksPerSeed: number;
  };
  readonly extraRuleDirs: readonly string[];
  readonly extraFallowEntries: readonly string[];
  readonly extraSupportEntries: readonly string[];
  readonly extraFallowZones: readonly ResolvedFallowZone[];
  readonly extraFallowRules: readonly ResolvedFallowRule[];
  readonly bundleBudgets: readonly BundleBudget[];
  readonly distAssetsDir: string;
  readonly assetsValidateCommand?: readonly string[];
  readonly determinismCommand?: readonly string[];
  readonly disabledRules: readonly string[];
  readonly overrides: readonly GuardrailOverride[];
}

/** Error thrown when a guardrails config weakens core thresholds without an acknowledged override. */
export class GuardrailPolicyError extends Error {
  readonly violations: readonly string[];

  constructor(violations: readonly string[]) {
    super(
      `Guardrail policy violation(s):\n${violations.map((v) => `  - ${v}`).join("\n")}\n` +
        "To override intentionally, add an entry to `overrides` with a `reason` and `acknowledgeWeakening: true`.",
    );
    this.name = "GuardrailPolicyError";
    this.violations = violations;
  }
}

function hasAcknowledgedOverride(overrides: readonly GuardrailOverride[], rule: string): boolean {
  return overrides.some((entry) => entry.rule === rule && entry.acknowledgeWeakening);
}

function validateNoSilentWeakening(config: {
  readonly maxFileLines: number;
  readonly duplicationEnabled: boolean;
  readonly minTokens: number;
  readonly minLines: number;
  readonly minOccurrences: number;
  readonly disabledRules: readonly string[];
  readonly overrides: readonly GuardrailOverride[];
}): void {
  const checks: ReadonlyArray<readonly [string, boolean, string]> = [
    [
      "health.maxFileLines",
      config.maxFileLines > CORE_GUARDRAIL_DEFAULTS.maxFileLines,
      `health.maxFileLines (${config.maxFileLines}) exceeds core limit (${CORE_GUARDRAIL_DEFAULTS.maxFileLines})`,
    ],
    [
      "duplication.enabled",
      !config.duplicationEnabled,
      "duplication.enabled cannot be disabled without an acknowledged override",
    ],
    [
      "duplication.minTokens",
      config.minTokens > CORE_GUARDRAIL_DEFAULTS.duplicationMinTokens,
      `duplication.minTokens (${config.minTokens}) exceeds core limit (${CORE_GUARDRAIL_DEFAULTS.duplicationMinTokens})`,
    ],
    [
      "duplication.minLines",
      config.minLines > CORE_GUARDRAIL_DEFAULTS.duplicationMinLines,
      `duplication.minLines (${config.minLines}) exceeds core limit (${CORE_GUARDRAIL_DEFAULTS.duplicationMinLines})`,
    ],
    [
      "duplication.minOccurrences",
      config.minOccurrences > CORE_GUARDRAIL_DEFAULTS.duplicationMinOccurrences,
      `duplication.minOccurrences (${config.minOccurrences}) exceeds core limit (${CORE_GUARDRAIL_DEFAULTS.duplicationMinOccurrences})`,
    ],
  ];

  const violations = checks
    .filter(([rule, weakened]) => weakened && !hasAcknowledgedOverride(config.overrides, rule))
    .map(([, , message]) => message);

  for (const ruleId of config.disabledRules) {
    if (!hasAcknowledgedOverride(config.overrides, ruleId)) {
      violations.push(`disabledRules entry "${ruleId}" lacks an acknowledged override`);
    }
  }

  if (violations.length > 0) {
    throw new GuardrailPolicyError(violations);
  }
}

function buildResolvedConfig(
  parsed: z.infer<typeof GuardrailsConfigInputSchema>,
): GuardrailsConfig {
  const extraFallowZones: ResolvedFallowZone[] = parsed.extraFallowZones.map((zone) =>
    zone.publicFiles !== undefined
      ? { name: zone.name, patterns: zone.patterns, publicFiles: zone.publicFiles }
      : { name: zone.name, patterns: zone.patterns },
  );
  const { assetsValidateCommand, determinismCommand, ...rest } = parsed;
  return {
    ...rest,
    extraFallowZones,
    ...(assetsValidateCommand !== undefined ? { assetsValidateCommand } : {}),
    ...(determinismCommand !== undefined ? { determinismCommand } : {}),
  };
}

/** Parses and validates a {@link GuardrailsConfigInput} against core anti-weakening policy. */
export function defineGuardrailsConfig(input: GuardrailsConfigInput = {}): GuardrailsConfig {
  const resolved = buildResolvedConfig(GuardrailsConfigInputSchema.parse(input));
  validateNoSilentWeakening({
    maxFileLines: resolved.health.maxFileLines,
    duplicationEnabled: resolved.duplication.enabled,
    minTokens: resolved.duplication.minTokens,
    minLines: resolved.duplication.minLines,
    minOccurrences: resolved.duplication.minOccurrences,
    disabledRules: resolved.disabledRules,
    overrides: resolved.overrides,
  });
  return resolved;
}
