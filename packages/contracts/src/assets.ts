import { z } from "zod";
import {
  ColliderShapeSchema,
  GlbLodsSchema,
  GlbUrlSchema,
  type LevelPropSpawn,
  LevelPropSpawnSchema,
  type RandomXzRangeSchema,
  type Vec3MetersInput,
  Vec3MetersSchema,
} from "./level";

export const PropAssetEntrySchema = z.object({
  id: z.string().trim().min(1),
  url: GlbUrlSchema,
  lods: GlbLodsSchema.optional(),
  bounds: z.object({
    size: Vec3MetersSchema,
    minY: z.number().finite(),
  }),
  collider: ColliderShapeSchema.optional(),
});

export type PropAssetEntry = z.output<typeof PropAssetEntrySchema>;

export const PropAssetManifestSchema = z.object({
  version: z.literal(1),
  props: z.record(z.string().trim().min(1), PropAssetEntrySchema),
});

export type PropAssetManifest = z.output<typeof PropAssetManifestSchema>;

/** Builds a validated {@link LevelPropSpawn} entry from a prop manifest ID. */
export function createPropSpawnFromManifest(
  manifest: PropAssetManifest,
  propId: string,
  spawn: {
    readonly id: string;
    readonly position: Vec3MetersInput;
    readonly randomXz?: z.input<typeof RandomXzRangeSchema>;
  },
): LevelPropSpawn {
  const entry = manifest.props[propId];
  if (entry === undefined) {
    throw new Error(`Prop "${propId}" is missing from PropAssetManifest`);
  }
  if (entry.collider === undefined) {
    throw new Error(`Prop "${propId}" in PropAssetManifest is missing a collider`);
  }
  return LevelPropSpawnSchema.parse({
    id: spawn.id,
    position: spawn.position,
    ...(spawn.randomXz !== undefined ? { randomXz: spawn.randomXz } : {}),
    collider: entry.collider,
    visual: {
      shape: "glb",
      url: entry.url,
      ...(entry.lods !== undefined ? { lods: entry.lods } : {}),
    },
  });
}
