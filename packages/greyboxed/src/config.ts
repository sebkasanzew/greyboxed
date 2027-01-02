import {
  DEFAULT_SEED,
  DEFAULT_TICK_RATE,
  RenderBackendPreferenceSchema,
  SimRuntimePreferenceSchema,
} from "@greyboxed/contracts";
import { z } from "zod";

export const GREYBOXED_VERSION = "0.1.0";

const SlugIdSchema = z
  .string()
  .trim()
  .regex(
    /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/,
    "Must be a lowercase alphanumeric slug (hyphens allowed between characters).",
  );

export const LevelEntrySchema = z.object({
  id: SlugIdSchema,
  path: z.string().trim().min(1),
  title: z.string().trim().min(1).optional(),
});

const DEFAULT_LEVELS: readonly GreyboxedLevelEntry[] = [
  { id: "main", path: "./src/levels/main-level.ts" },
];

const SimConfigSchema = z
  .object({
    seed: z.number().int().min(0).max(0xffff_ffff).default(DEFAULT_SEED),
    tickRate: z.number().int().positive().default(DEFAULT_TICK_RATE),
    runtime: SimRuntimePreferenceSchema.default("local"),
  })
  .default({
    seed: DEFAULT_SEED,
    tickRate: DEFAULT_TICK_RATE,
    runtime: "local",
  });

const RenderConfigSchema = z
  .object({
    backend: RenderBackendPreferenceSchema.default("auto"),
  })
  .default({
    backend: "auto",
  });

export const AssetsConfigSchema = z
  .object({
    rawDir: z.string().trim().min(1).default("assets/raw"),
    publicDir: z.string().trim().min(1).default("public/assets"),
    manifestUrl: z.string().trim().min(1).default("/assets/colliders.manifest.json"),
    artBible: z.string().trim().min(1).default("assets/art-bible.md"),
  })
  .default({
    rawDir: "assets/raw",
    publicDir: "public/assets",
    manifestUrl: "/assets/colliders.manifest.json",
    artBible: "assets/art-bible.md",
  });

export const DevWorkbenchConfigSchema = z
  .object({
    enabled: z.boolean().default(true),
    defaultOpen: z.boolean().default(false),
  })
  .default({
    enabled: true,
    defaultOpen: false,
  });

export const BundleBudgetsKbSchema = z.object({
  rapierRuntime: z.number().finite().positive().optional(),
  threeEngine: z.number().finite().positive().optional(),
  appChunk: z.number().finite().positive().optional(),
});

export const GuardrailsConfigSchema = z
  .object({
    maxFileLines: z.number().int().positive().optional(),
    mutationThreshold: z.number().finite().min(0).max(100).optional(),
    bundleBudgetsKb: BundleBudgetsKbSchema.optional(),
  })
  .default({});

function hasUniqueLevelIds(levels: readonly { readonly id: string }[]): boolean {
  return new Set(levels.map((entry) => entry.id)).size === levels.length;
}

export const GreyboxedConfigSchema = z.object({
  id: SlugIdSchema,
  appName: z.string().trim().min(1),
  agentRules: z.boolean().default(true),
  levels: z
    .array(LevelEntrySchema)
    .min(1, "At least one level entry is required.")
    .refine(hasUniqueLevelIds, { message: "Duplicate level id found in greyboxed config." })
    .default(() => [...DEFAULT_LEVELS]),
  sim: SimConfigSchema,
  render: RenderConfigSchema,
  assets: AssetsConfigSchema,
  devWorkbench: DevWorkbenchConfigSchema,
  guardrails: GuardrailsConfigSchema,
});

export type GreyboxedLevelEntry = z.output<typeof LevelEntrySchema>;
export type GreyboxedAssetsConfig = z.output<typeof AssetsConfigSchema>;
export type GreyboxedDevWorkbenchConfig = z.output<typeof DevWorkbenchConfigSchema>;
export type GreyboxedBundleBudgetsKb = z.output<typeof BundleBudgetsKbSchema>;
export type GreyboxedGuardrailsConfig = z.output<typeof GuardrailsConfigSchema>;
export type GreyboxedConfigInput = z.input<typeof GreyboxedConfigSchema>;
export type GreyboxedConfig = Readonly<z.output<typeof GreyboxedConfigSchema>>;

/** Validates and freezes a `greyboxed.config.ts` configuration object. */
export function defineConfig(input: GreyboxedConfigInput): GreyboxedConfig {
  return Object.freeze(GreyboxedConfigSchema.parse(input));
}
