import { entityId, meters, metersPerSecond, seconds, seed, tick } from "./units";

export const DEFAULT_TICK_RATE = 60;
export const FIXED_TIMESTEP_SECONDS = seconds(1 / DEFAULT_TICK_RATE);
export const MAX_FRAME_DELTA_SECONDS = seconds(0.1);
export const INITIAL_TICK = tick(0);

export const LEVEL_GROUND_HALF_EXTENT = meters(12);
export const GROUND_THICKNESS = meters(1);
export const PLAYER_HALF_EXTENT = meters(0.5);
export const PROP_HALF_EXTENT = meters(0.6);
export const PLAYER_SPAWN_Y = meters(1.5);
export const PLAYER_MOVE_SPEED = metersPerSecond(7);
export const PLAYER_JUMP_SPEED = metersPerSecond(7.5);
export const DEFAULT_GRAVITY_Y = -20;

export const DEFAULT_SEED = seed(1337);
export const GROUND_ENTITY_ID = entityId("level-ground");
export const PLAYER_ENTITY_ID = entityId("player-1");
export const LANDMARK_PROP_ENTITY_ID = entityId("prop-landmark-1");
