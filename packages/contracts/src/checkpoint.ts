import { z } from "zod";
import { EntityIdFieldSchema, Vec3MetersSchema, VisualSpecSchema } from "./level";
import {
  LookPitchSchema,
  LookYawSchema,
  PhysicsRuntimeIdentitySchema,
  Uint32Schema,
} from "./schemas";
import { seed, tick } from "./units";

export const EntityStateSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("player"),
    grounded: z.boolean(),
    lookYaw: LookYawSchema,
    lookPitch: LookPitchSchema,
  }),
  z.object({
    kind: z.literal("prop"),
  }),
  z.object({
    kind: z.literal("kinematic_platform"),
  }),
]);

export const CheckpointEntityEntrySchema = z.object({
  id: EntityIdFieldSchema,
  visual: VisualSpecSchema,
  state: EntityStateSchema,
  bodyHandle: z.number().finite(),
  colliderHandle: z.number().finite(),
});

export type CheckpointEntityEntry = z.output<typeof CheckpointEntityEntrySchema>;

export const CheckpointFixedBodyEntrySchema = z.object({
  id: EntityIdFieldSchema,
  bodyHandle: z.number().finite(),
  colliderHandle: z.number().finite(),
});

export type CheckpointFixedBodyEntry = z.output<typeof CheckpointFixedBodyEntrySchema>;

export const SimulationCheckpointSchema = z
  .object({
    version: z.literal(1),
    tick: z.number().int().min(0),
    seed: Uint32Schema,
    prngState: Uint32Schema,
    levelId: z.string().trim().min(1),
    tickRate: z.number().int().positive(),
    physicsRuntime: PhysicsRuntimeIdentitySchema,
    rapierSnapshotBase64: z.string().min(1),
    fixedBodies: z.array(CheckpointFixedBodyEntrySchema).readonly(),
    entities: z.array(CheckpointEntityEntrySchema).readonly(),
    playerRespawnPoint: Vec3MetersSchema.optional(),
  })
  .transform((raw) => ({
    ...raw,
    tick: tick(raw.tick),
    seed: seed(raw.seed),
  }));

export type SimulationCheckpointInput = z.input<typeof SimulationCheckpointSchema>;
export type SimulationCheckpoint = z.output<typeof SimulationCheckpointSchema>;
