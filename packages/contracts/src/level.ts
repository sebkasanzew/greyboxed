import { z } from "zod";
import {
  DEFAULT_GRAVITY_Y,
  GROUND_ENTITY_ID,
  GROUND_THICKNESS,
  LANDMARK_PROP_ENTITY_ID,
  LEVEL_GROUND_HALF_EXTENT,
  PLAYER_SPAWN_Y,
  PROP_HALF_EXTENT,
  STEP_PLATFORM_ENTITY_ID,
} from "./constants";
import { entityId, IDENTITY_QUAT, meters, vec3Meters } from "./units";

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

export const LevelConfigSchema = z.object({
  id: z.string().trim().min(1),
  groundHalfExtent: PositiveMetersSchema.default(LEVEL_GROUND_HALF_EXTENT),
  gravityY: z.number().finite().negative().default(DEFAULT_GRAVITY_Y),
  playerSpawn: Vec3MetersSchema.default(vec3Meters(0, PLAYER_SPAWN_Y, 0)),
  staticObjects: z.array(StaticLevelObjectSchema).readonly(),
  props: z.array(LevelPropSpawnSchema).readonly(),
});

export type LevelConfigInput = z.input<typeof LevelConfigSchema>;
export type LevelConfig = z.output<typeof LevelConfigSchema>;

export const LevelColliderManifestSchema = z.object({
  version: z.literal(1),
  staticObjects: z.array(StaticLevelObjectSchema).readonly(),
  playerSpawn: Vec3MetersSchema.optional(),
});

export type LevelColliderManifest = z.output<typeof LevelColliderManifestSchema>;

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

export const DEFAULT_LEVEL_CONFIG: LevelConfig = LevelConfigSchema.parse({
  id: "greybox-level",
  groundHalfExtent: LEVEL_GROUND_HALF_EXTENT,
  gravityY: DEFAULT_GRAVITY_Y,
  playerSpawn: { x: 0, y: PLAYER_SPAWN_Y, z: 0 },
  staticObjects: [
    {
      id: GROUND_ENTITY_ID,
      position: { x: 0, y: -(GROUND_THICKNESS / 2), z: 0 },
      collider: {
        shape: "box",
        halfExtents: {
          x: LEVEL_GROUND_HALF_EXTENT,
          y: GROUND_THICKNESS / 2,
          z: LEVEL_GROUND_HALF_EXTENT,
        },
      },
      visual: {
        shape: "box",
        halfExtents: {
          x: LEVEL_GROUND_HALF_EXTENT,
          y: GROUND_THICKNESS / 2,
          z: LEVEL_GROUND_HALF_EXTENT,
        },
        colorHex: 0x1e293b,
      },
    },
    {
      id: STEP_PLATFORM_ENTITY_ID,
      position: { x: 4, y: 0.25, z: -5 },
      collider: {
        shape: "box",
        halfExtents: { x: 1.5, y: 0.25, z: 1.5 },
      },
      visual: {
        shape: "box",
        halfExtents: { x: 1.5, y: 0.25, z: 1.5 },
        colorHex: 0x334155,
      },
    },
  ],
  props: [
    {
      id: LANDMARK_PROP_ENTITY_ID,
      position: { x: -5, y: PROP_HALF_EXTENT, z: -4 },
      randomXz: { minX: -7, maxX: -3, minZ: -6, maxZ: -2 },
      collider: {
        shape: "box",
        halfExtents: { x: PROP_HALF_EXTENT, y: PROP_HALF_EXTENT, z: PROP_HALF_EXTENT },
      },
      visual: {
        shape: "box",
        halfExtents: { x: PROP_HALF_EXTENT, y: PROP_HALF_EXTENT, z: PROP_HALF_EXTENT },
        colorHex: 0xf59e0b,
      },
    },
  ],
});
