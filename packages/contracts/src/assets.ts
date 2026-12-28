import { z } from "zod";
import { ColliderShapeSchema, GlbUrlSchema, Vec3MetersSchema } from "./level";

export const PropAssetEntrySchema = z.object({
  id: z.string().trim().min(1),
  url: GlbUrlSchema,
  lods: z
    .object({
      lod1: GlbUrlSchema.optional(),
      lod2: GlbUrlSchema.optional(),
    })
    .optional(),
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
