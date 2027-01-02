import { z } from "zod";
import { DEFAULT_GRAVITY_Y, LEVEL_GROUND_HALF_EXTENT, PLAYER_SPAWN_Y } from "./constants";
import { entityId, IDENTITY_QUAT, meters, vec3Meters } from "./units";

/** Asserts that `url` points to a `.glb` asset (ignoring query and hash fragments). */
export function assertGlbUrl(url: string): string {
  const cleanUrl = url.split("?")[0]?.split("#")[0] ?? "";
  if (!cleanUrl.toLowerCase().endsWith(".glb")) {
    throw new Error(`Expected optimized .glb asset URL, received: ${url}`);
  }
  return url;
}

const PositiveMetersSchema = z
  .number()
  .finite()
  .positive()
  .transform((value) => meters(value));

export const Vec3MetersSchema = z
  .object({
    x: z.number().finite(),
    y: z.number().finite(),
    z: z.number().finite(),
  })
  .transform((raw) => vec3Meters(raw.x, raw.y, raw.z));

export type Vec3MetersInput = z.input<typeof Vec3MetersSchema>;

export const QuatSchema = z.object({
  x: z.number().finite(),
  y: z.number().finite(),
  z: z.number().finite(),
  w: z.number().finite(),
});

const ColorHexSchema = z.number().int().min(0).max(0xff_ff_ff);

export const GlbUrlSchema = z
  .string()
  .trim()
  .min(1)
  .transform((value, ctx) => {
    try {
      return assertGlbUrl(value);
    } catch (error) {
      ctx.addIssue({
        code: "custom",
        message: error instanceof Error ? error.message : String(error),
      });
      return z.NEVER;
    }
  });

export const ColliderShapeSchema = z.discriminatedUnion("shape", [
  z.object({
    shape: z.literal("box"),
    halfExtents: Vec3MetersSchema,
  }),
  z.object({
    shape: z.literal("sphere"),
    radius: PositiveMetersSchema,
  }),
  z.object({
    shape: z.literal("capsule"),
    halfHeight: PositiveMetersSchema,
    radius: PositiveMetersSchema,
  }),
  z.object({
    shape: z.literal("trimesh"),
    vertices: z.array(z.number().finite()).min(9).readonly(),
    indices: z.array(z.number().int().min(0)).min(3).readonly(),
  }),
]);

export type ColliderShapeSpec = z.output<typeof ColliderShapeSchema>;

export const GlbLodsSchema = z.object({
  lod1: GlbUrlSchema.optional(),
  lod2: GlbUrlSchema.optional(),
});

export const VisualSpecSchema = z.discriminatedUnion("shape", [
  z.object({
    shape: z.literal("box"),
    halfExtents: Vec3MetersSchema,
    colorHex: ColorHexSchema.default(0xf59e0b),
  }),
  z.object({
    shape: z.literal("sphere"),
    radius: PositiveMetersSchema,
    colorHex: ColorHexSchema.default(0xf59e0b),
  }),
  z.object({
    shape: z.literal("capsule"),
    halfHeight: PositiveMetersSchema,
    radius: PositiveMetersSchema,
    colorHex: ColorHexSchema.default(0x38bdf8),
  }),
  z.object({
    shape: z.literal("glb"),
    url: GlbUrlSchema,
    scale: Vec3MetersSchema.default(vec3Meters(1, 1, 1)),
    lods: GlbLodsSchema.optional(),
  }),
]);

export type VisualSpec = z.output<typeof VisualSpecSchema>;

export const EntityIdFieldSchema = z
  .string()
  .trim()
  .min(1)
  .transform((value) => entityId(value));

export const StaticLevelObjectSchema = z.object({
  id: EntityIdFieldSchema,
  position: Vec3MetersSchema,
  rotation: QuatSchema.default(IDENTITY_QUAT),
  collider: ColliderShapeSchema,
  visual: VisualSpecSchema,
});

export type StaticLevelObject = z.output<typeof StaticLevelObjectSchema>;

export const RandomXzRangeSchema = z
  .object({
    minX: z.number().finite(),
    maxX: z.number().finite(),
    minZ: z.number().finite(),
    maxZ: z.number().finite(),
  })
  .refine((range) => range.maxX > range.minX && range.maxZ > range.minZ, {
    message: "RandomXzRange max bounds must exceed min bounds",
  });

export const LevelPropSpawnSchema = z.object({
  id: EntityIdFieldSchema,
  position: Vec3MetersSchema,
  randomXz: RandomXzRangeSchema.optional(),
  collider: ColliderShapeSchema,
  visual: VisualSpecSchema,
});

export type LevelPropSpawn = z.output<typeof LevelPropSpawnSchema>;

export const TriggerKindSchema = z.enum(["goal", "hazard", "checkpoint"]);

export type TriggerKind = z.output<typeof TriggerKindSchema>;

export const TriggerVolumeSchema = z.object({
  id: EntityIdFieldSchema,
  kind: TriggerKindSchema,
  position: Vec3MetersSchema,
  rotation: QuatSchema.default(IDENTITY_QUAT),
  collider: ColliderShapeSchema,
});

export type TriggerVolume = z.output<typeof TriggerVolumeSchema>;

export const KinematicPlatformSpecSchema = z.object({
  id: EntityIdFieldSchema,
  origin: Vec3MetersSchema,
  travelOffset: Vec3MetersSchema,
  periodTicks: z.number().int().min(2),
  collider: ColliderShapeSchema,
  visual: VisualSpecSchema,
});

export type KinematicPlatformSpec = z.output<typeof KinematicPlatformSpecSchema>;

export const LevelConfigSchema = z.object({
  id: z.string().trim().min(1),
  groundHalfExtent: PositiveMetersSchema.default(LEVEL_GROUND_HALF_EXTENT),
  gravityY: z.number().finite().negative().default(DEFAULT_GRAVITY_Y),
  playerSpawn: Vec3MetersSchema.default(vec3Meters(0, PLAYER_SPAWN_Y, 0)),
  staticObjects: z.array(StaticLevelObjectSchema).readonly(),
  props: z.array(LevelPropSpawnSchema).readonly(),
  triggerVolumes: z.array(TriggerVolumeSchema).readonly().default([]),
  kinematicPlatforms: z.array(KinematicPlatformSpecSchema).readonly().default([]),
});

export type LevelConfigInput = z.input<typeof LevelConfigSchema>;
export type LevelConfig = z.output<typeof LevelConfigSchema>;

export const LevelColliderManifestSchema = z.object({
  version: z.literal(1),
  staticObjects: z.array(StaticLevelObjectSchema).readonly(),
  playerSpawn: Vec3MetersSchema.optional(),
});

export type LevelColliderManifest = z.output<typeof LevelColliderManifestSchema>;

/** Returns a new {@link LevelConfig} with static objects and optional spawn merged from a collider manifest. */
export function mergeColliderManifestIntoLevel(
  base: LevelConfig,
  manifest: LevelColliderManifest,
): LevelConfig {
  return {
    ...base,
    playerSpawn: manifest.playerSpawn ?? base.playerSpawn,
    staticObjects: [...base.staticObjects, ...manifest.staticObjects],
  };
}
