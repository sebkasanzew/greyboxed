import { z } from "zod";
import {
  DEFAULT_SEED,
  DEFAULT_TICK_RATE,
  FIXED_TIMESTEP_SECONDS,
  MAX_LOOK_PITCH_RADIANS,
  PLAYER_JUMP_SPEED,
  PLAYER_MOVE_SPEED,
} from "./constants";
import { metersPerSecond, radians, seconds, seed, tick } from "./units";

export const Uint32Schema = z.number().int().min(0).max(0xffff_ffff);

const RawLookYawSchema = z.number().finite();
const RawLookPitchSchema = z
  .number()
  .finite()
  .min(0 - MAX_LOOK_PITCH_RADIANS)
  .max(MAX_LOOK_PITCH_RADIANS);

export const LookYawSchema = RawLookYawSchema.transform((value) => radians(value));
export const LookPitchSchema = RawLookPitchSchema.transform((value) => radians(value));

export const GameConfigSchema = z
  .object({
    seed: Uint32Schema.default(DEFAULT_SEED),
    tickRate: z.number().int().positive().default(DEFAULT_TICK_RATE),
    fixedTimestepSeconds: z.number().finite().positive().default(FIXED_TIMESTEP_SECONDS),
    moveSpeed: z.number().finite().positive().default(PLAYER_MOVE_SPEED),
    jumpSpeed: z.number().finite().positive().default(PLAYER_JUMP_SPEED),
  })
  .transform((raw) => ({
    seed: seed(raw.seed),
    tickRate: raw.tickRate,
    fixedTimestepSeconds: seconds(raw.fixedTimestepSeconds),
    moveSpeed: metersPerSecond(raw.moveSpeed),
    jumpSpeed: metersPerSecond(raw.jumpSpeed),
  }));

export type GameConfigInput = z.input<typeof GameConfigSchema>;
export type GameConfig = z.output<typeof GameConfigSchema>;

export const PlayerIntentSchema = z
  .object({
    moveX: z.number().finite().min(-1).max(1),
    moveZ: z.number().finite().min(-1).max(1),
    lookYaw: RawLookYawSchema.default(0),
    lookPitch: RawLookPitchSchema.default(0),
    jump: z.boolean(),
    interact: z.boolean().default(false),
    reset: z.boolean(),
  })
  .transform((raw) => ({
    moveX: raw.moveX,
    moveZ: raw.moveZ,
    lookYaw: radians(raw.lookYaw),
    lookPitch: radians(raw.lookPitch),
    jump: raw.jump,
    interact: raw.interact,
    reset: raw.reset,
  }));

export type PlayerIntentInput = z.input<typeof PlayerIntentSchema>;
export type PlayerIntent = z.output<typeof PlayerIntentSchema>;

export const InputFrameSchema = z
  .object({
    tick: z.number().int().min(0),
    intent: PlayerIntentSchema,
  })
  .transform((raw) => ({
    tick: tick(raw.tick),
    intent: raw.intent,
  }));

export type InputFrameInput = z.input<typeof InputFrameSchema>;
export type InputFrame = z.output<typeof InputFrameSchema>;

export const PhysicsRuntimeIdentitySchema = z.object({
  id: z.string().trim().min(1),
  version: z.string().trim().min(1),
});

export type PhysicsRuntimeIdentity = z.output<typeof PhysicsRuntimeIdentitySchema>;

export const ReplayHeaderSchema = z
  .object({
    seed: Uint32Schema,
    levelId: z.string().trim().min(1),
    tickRate: z.number().int().positive(),
    physicsRuntime: PhysicsRuntimeIdentitySchema,
  })
  .transform((raw) => ({
    seed: seed(raw.seed),
    levelId: raw.levelId,
    tickRate: raw.tickRate,
    physicsRuntime: raw.physicsRuntime,
  }));

export type ReplayHeader = z.output<typeof ReplayHeaderSchema>;

export const ReplaySchema = z.object({
  header: ReplayHeaderSchema,
  frames: z.array(InputFrameSchema).readonly(),
});

export type ReplayInput = z.input<typeof ReplaySchema>;
export type Replay = z.output<typeof ReplaySchema>;

const BooleanEnvSchema = z
  .enum(["true", "false"])
  .default("true")
  .transform((value) => value === "true");

export const RenderBackendPreferenceSchema = z.enum(["auto", "webgpu", "webgl2"]);
export type RenderBackendPreference = z.output<typeof RenderBackendPreferenceSchema>;

export const SimRuntimePreferenceSchema = z.enum(["local", "worker"]);
export type SimRuntimePreference = z.output<typeof SimRuntimePreferenceSchema>;

export const ClientEnvSchema = z
  .object({
    VITE_GAME_DEBUG: BooleanEnvSchema,
    VITE_RENDER_BACKEND: RenderBackendPreferenceSchema.default("auto"),
    VITE_SIM_RUNTIME: SimRuntimePreferenceSchema.default("local"),
    VITE_DEFAULT_SEED: z.coerce.number().int().min(0).max(0xffff_ffff).default(DEFAULT_SEED),
  })
  .transform((raw) => ({
    VITE_GAME_DEBUG: raw.VITE_GAME_DEBUG,
    VITE_RENDER_BACKEND: raw.VITE_RENDER_BACKEND,
    VITE_SIM_RUNTIME: raw.VITE_SIM_RUNTIME,
    VITE_DEFAULT_SEED: seed(raw.VITE_DEFAULT_SEED),
  }));

export type ClientEnv = z.output<typeof ClientEnvSchema>;

/** Parses and validates browser client environment variables using {@link ClientEnvSchema}. */
export function parseClientEnv(raw: Readonly<Record<string, unknown>>): ClientEnv {
  return ClientEnvSchema.parse({
    VITE_GAME_DEBUG: raw["VITE_GAME_DEBUG"],
    VITE_RENDER_BACKEND: raw["VITE_RENDER_BACKEND"],
    VITE_SIM_RUNTIME: raw["VITE_SIM_RUNTIME"],
    VITE_DEFAULT_SEED: raw["VITE_DEFAULT_SEED"],
  });
}

export const DEFAULT_GAME_CONFIG: GameConfig = GameConfigSchema.parse({});
