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
import { type LevelConfig, LevelConfigSchema } from "./level";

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
