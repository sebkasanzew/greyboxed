import { z } from "zod";
import {
  DEFAULT_GRAVITY_Y,
  DEFAULT_SEED,
  DEFAULT_TICK_RATE,
  FIXED_TIMESTEP_SECONDS,
  LEVEL_GROUND_HALF_EXTENT,
  PLAYER_JUMP_SPEED,
  PLAYER_MOVE_SPEED,
  PLAYER_SPAWN_Y,
  PROP_HALF_EXTENT,
} from "./constants";
import {
  type Meters,
  type MetersPerSecond,
  meters,
  metersPerSecond,
  type Seconds,
  type Seed,
  seconds,
  seed,
  type Tick,
  tick,
} from "./units";

export const LevelConfigSchema = z
  .object({
    id: z.string().trim().min(1),
    groundHalfExtent: z.number().finite().positive(),
    gravityY: z.number().finite().negative(),
    spawnHeight: z.number().finite().positive(),
    propHalfExtent: z.number().finite().positive().default(PROP_HALF_EXTENT),
  })
  .transform((raw) => ({
    id: raw.id,
    groundHalfExtent: meters(raw.groundHalfExtent),
    gravityY: raw.gravityY,
    spawnHeight: meters(raw.spawnHeight),
    propHalfExtent: meters(raw.propHalfExtent),
  }));

export type LevelConfigInput = z.input<typeof LevelConfigSchema>;

export interface LevelConfig {
  readonly id: string;
  readonly groundHalfExtent: Meters;
  readonly gravityY: number;
  readonly spawnHeight: Meters;
  readonly propHalfExtent: Meters;
}

export const GameConfigSchema = z
  .object({
    seed: z.number().int().min(0).max(0xffff_ffff),
    tickRate: z.number().int().positive().default(DEFAULT_TICK_RATE),
    fixedTimestepSeconds: z.number().finite().positive(),
    moveSpeed: z.number().finite().positive(),
    jumpSpeed: z.number().finite().positive(),
  })
  .transform((raw) => ({
    seed: seed(raw.seed),
    tickRate: raw.tickRate,
    fixedTimestepSeconds: seconds(raw.fixedTimestepSeconds),
    moveSpeed: metersPerSecond(raw.moveSpeed),
    jumpSpeed: metersPerSecond(raw.jumpSpeed),
  }));

export type GameConfigInput = z.input<typeof GameConfigSchema>;

export interface GameConfig {
  readonly seed: Seed;
  readonly tickRate: number;
  readonly fixedTimestepSeconds: Seconds;
  readonly moveSpeed: MetersPerSecond;
  readonly jumpSpeed: MetersPerSecond;
}

export const PlayerIntentSchema = z.object({
  moveX: z.number().finite().min(-1).max(1),
  moveZ: z.number().finite().min(-1).max(1),
  jump: z.boolean(),
  reset: z.boolean(),
});

export interface PlayerIntent {
  readonly moveX: number;
  readonly moveZ: number;
  readonly jump: boolean;
  readonly reset: boolean;
}

export const InputFrameSchema = z
  .object({
    tick: z.number().int().min(0),
    intent: PlayerIntentSchema,
  })
  .transform((raw) => ({
    tick: tick(raw.tick),
    intent: raw.intent,
  }));

export interface InputFrame {
  readonly tick: Tick;
  readonly intent: PlayerIntent;
}

export const PhysicsAdapterIdentitySchema = z.object({
  id: z.string().trim().min(1),
  version: z.string().trim().min(1),
});

export interface PhysicsAdapterIdentity {
  readonly id: string;
  readonly version: string;
}

export const ReplayHeaderSchema = z
  .object({
    seed: z.number().int().min(0).max(0xffff_ffff),
    levelId: z.string().trim().min(1),
    tickRate: z.number().int().positive(),
    physicsAdapter: PhysicsAdapterIdentitySchema,
  })
  .transform((raw) => ({
    seed: seed(raw.seed),
    levelId: raw.levelId,
    tickRate: raw.tickRate,
    physicsAdapter: raw.physicsAdapter,
  }));

export interface ReplayHeader {
  readonly seed: Seed;
  readonly levelId: string;
  readonly tickRate: number;
  readonly physicsAdapter: PhysicsAdapterIdentity;
}

export const ReplaySchema = z.object({
  header: ReplayHeaderSchema,
  frames: z.array(InputFrameSchema).readonly(),
});

export interface Replay {
  readonly header: ReplayHeader;
  readonly frames: readonly InputFrame[];
}

export const SaveStateSchema = z
  .object({
    version: z.literal(1),
    tick: z.number().int().min(0),
    seed: z.number().int().min(0).max(0xffff_ffff),
    playerPosition: z.object({
      x: z.number().finite(),
      y: z.number().finite(),
      z: z.number().finite(),
    }),
  })
  .transform((raw) => ({
    version: raw.version,
    tick: tick(raw.tick),
    seed: seed(raw.seed),
    playerPosition: {
      x: meters(raw.playerPosition.x),
      y: meters(raw.playerPosition.y),
      z: meters(raw.playerPosition.z),
    },
  }));

const BooleanEnvSchema = z
  .enum(["true", "false"])
  .default("true")
  .transform((value) => value === "true");

export const RenderBackendPreferenceSchema = z.enum(["auto", "webgpu", "webgl2"]);
export type RenderBackendPreference = z.infer<typeof RenderBackendPreferenceSchema>;

export const SimRuntimePreferenceSchema = z.enum(["local", "worker"]);
export type SimRuntimePreference = z.infer<typeof SimRuntimePreferenceSchema>;

const ClientEnvSchema = z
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

export interface ClientEnv {
  readonly VITE_GAME_DEBUG: boolean;
  readonly VITE_RENDER_BACKEND: RenderBackendPreference;
  readonly VITE_SIM_RUNTIME: SimRuntimePreference;
  readonly VITE_DEFAULT_SEED: Seed;
}

export function parseClientEnv(raw: Readonly<Record<string, unknown>>): ClientEnv {
  return ClientEnvSchema.parse({
    VITE_GAME_DEBUG: raw["VITE_GAME_DEBUG"],
    VITE_RENDER_BACKEND: raw["VITE_RENDER_BACKEND"],
    VITE_SIM_RUNTIME: raw["VITE_SIM_RUNTIME"],
    VITE_DEFAULT_SEED: raw["VITE_DEFAULT_SEED"],
  });
}

export const DEFAULT_LEVEL_CONFIG: LevelConfig = LevelConfigSchema.parse({
  id: "greybox-level",
  groundHalfExtent: LEVEL_GROUND_HALF_EXTENT,
  gravityY: DEFAULT_GRAVITY_Y,
  spawnHeight: PLAYER_SPAWN_Y,
  propHalfExtent: PROP_HALF_EXTENT,
});

export const DEFAULT_GAME_CONFIG: GameConfig = GameConfigSchema.parse({
  seed: DEFAULT_SEED,
  tickRate: DEFAULT_TICK_RATE,
  fixedTimestepSeconds: FIXED_TIMESTEP_SECONDS,
  moveSpeed: PLAYER_MOVE_SPEED,
  jumpSpeed: PLAYER_JUMP_SPEED,
});
