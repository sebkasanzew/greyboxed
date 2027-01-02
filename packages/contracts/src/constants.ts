import {
  type EntityId,
  entityId,
  type Meters,
  type MetersPerSecond,
  meters,
  metersPerSecond,
  type Radians,
  radians,
  type Seconds,
  type Seed,
  seconds,
  seed,
  type Tick,
  tick,
} from "./units";

export const DEFAULT_TICK_RATE = 60;
export const FIXED_TIMESTEP_SECONDS: Seconds = seconds(1 / DEFAULT_TICK_RATE);
export const MAX_FRAME_DELTA_SECONDS: Seconds = seconds(0.1);
export const MAX_IN_FLIGHT_TICKS = 4;
export const INITIAL_TICK: Tick = tick(0);

export const LEVEL_GROUND_HALF_EXTENT: Meters = meters(12);
export const GROUND_THICKNESS: Meters = meters(1);
export const PLAYER_CAPSULE_HALF_HEIGHT: Meters = meters(0.25);
export const PLAYER_CAPSULE_RADIUS: Meters = meters(0.35);
export const PROP_HALF_EXTENT: Meters = meters(0.6);
export const PLAYER_SPAWN_Y: Meters = meters(1.5);
export const PLAYER_MOVE_SPEED: MetersPerSecond = metersPerSecond(7);
export const PLAYER_JUMP_SPEED: MetersPerSecond = metersPerSecond(7.5);
export const MAX_LOOK_PITCH_RADIANS: Radians = radians(1.4);
export const DEFAULT_GRAVITY_Y: number = -20;

export const DEFAULT_SEED: Seed = seed(1337);
export const GROUND_ENTITY_ID: EntityId = entityId("level-ground");
export const STEP_PLATFORM_ENTITY_ID: EntityId = entityId("level-platform-north");
export const PLAYER_ENTITY_ID: EntityId = entityId("player-1");
export const LANDMARK_PROP_ENTITY_ID: EntityId = entityId("prop-landmark-1");
