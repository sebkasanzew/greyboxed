import {
  DEFAULT_GRAVITY_Y,
  DEFAULT_LEVEL_CONFIG,
  entityId,
  GROUND_ENTITY_ID,
  GROUND_THICKNESS,
  IDENTITY_QUAT,
  type LevelConfig,
  LevelConfigSchema,
  type LevelPropSpawn,
  PLAYER_SPAWN_Y,
  PROP_HALF_EXTENT,
  type StaticLevelObject,
  vec3Meters,
} from "@greyboxed/contracts";

export function makeStaticBox(
  id: string,
  position: { readonly x: number; readonly y: number; readonly z: number },
  halfExtents: { readonly x: number; readonly y: number; readonly z: number },
  colorHex: number,
): StaticLevelObject {
  const extents = vec3Meters(halfExtents.x, halfExtents.y, halfExtents.z);
  return {
    id: entityId(id),
    position: vec3Meters(position.x, position.y, position.z),
    rotation: IDENTITY_QUAT,
    collider: { shape: "box", halfExtents: extents },
    visual: { shape: "box", halfExtents: extents, colorHex },
  };
}

export function makePropBox(
  id: string,
  position: { readonly x: number; readonly y: number; readonly z: number },
  halfExtent: number,
  colorHex: number,
  randomXz?: {
    readonly minX: number;
    readonly maxX: number;
    readonly minZ: number;
    readonly maxZ: number;
  },
): LevelPropSpawn {
  const halfExtents = vec3Meters(halfExtent, halfExtent, halfExtent);
  return {
    id: entityId(id),
    position: vec3Meters(position.x, position.y, position.z),
    ...(randomXz !== undefined ? { randomXz } : {}),
    collider: { shape: "box", halfExtents },
    visual: { shape: "box", halfExtents, colorHex },
  };
}

export function makeGroundFloor(halfExtent: number, colorHex: number): StaticLevelObject {
  return makeStaticBox(
    GROUND_ENTITY_ID,
    { x: 0, y: -(GROUND_THICKNESS / 2), z: 0 },
    { x: halfExtent, y: GROUND_THICKNESS / 2, z: halfExtent },
    colorHex,
  );
}

const STEPPING_STONES_LEVEL: LevelConfig = LevelConfigSchema.parse({
  id: "stepping-stones",
  groundHalfExtent: 14,
  gravityY: DEFAULT_GRAVITY_Y,
  playerSpawn: { x: 0, y: PLAYER_SPAWN_Y, z: 4 },
  staticObjects: [
    makeGroundFloor(14, 0x172554),
    makeStaticBox("step-1", { x: 3.2, y: 0.45, z: 1.5 }, { x: 1.6, y: 0.45, z: 1.6 }, 0x334155),
    makeStaticBox("step-2", { x: 4.5, y: 1.05, z: -2.5 }, { x: 1.5, y: 0.35, z: 1.5 }, 0x475569),
    makeStaticBox("step-3", { x: 0.8, y: 1.75, z: -5.2 }, { x: 1.5, y: 0.35, z: 1.5 }, 0x3b82f6),
    makeStaticBox("step-4", { x: -3.6, y: 2.45, z: -3.2 }, { x: 1.5, y: 0.35, z: 1.5 }, 0x0ea5e9),
    makeStaticBox("step-5", { x: -3.2, y: 3.15, z: 1.2 }, { x: 2.2, y: 0.35, z: 2.2 }, 0x14b8a6),
  ],
  props: [
    makePropBox(
      "prop-summit-beacon",
      { x: -3.2, y: 3.5 + PROP_HALF_EXTENT, z: 1.2 },
      PROP_HALF_EXTENT,
      0xfbbf24,
    ),
  ],
});

const COURTYARD_PILLARS_LEVEL: LevelConfig = LevelConfigSchema.parse({
  id: "courtyard-pillars",
  groundHalfExtent: 18,
  gravityY: DEFAULT_GRAVITY_Y,
  playerSpawn: { x: 0, y: PLAYER_SPAWN_Y, z: 10 },
  staticObjects: [
    makeGroundFloor(18, 0x1e293b),
    makeStaticBox("pillar-nw", { x: -7, y: 2.5, z: -7 }, { x: 1.1, y: 2.5, z: 1.1 }, 0x64748b),
    makeStaticBox("pillar-ne", { x: 7, y: 2.5, z: -7 }, { x: 1.1, y: 2.5, z: 1.1 }, 0x64748b),
    makeStaticBox("pillar-sw", { x: -7, y: 2.5, z: 4 }, { x: 1.1, y: 2.5, z: 1.1 }, 0x64748b),
    makeStaticBox("pillar-se", { x: 7, y: 2.5, z: 4 }, { x: 1.1, y: 2.5, z: 1.1 }, 0x64748b),
    makeStaticBox("courtyard-dais", { x: 0, y: 0.4, z: -2 }, { x: 3.5, y: 0.4, z: 3.5 }, 0x475569),
  ],
  props: [
    makePropBox("prop-crate-north", { x: -2, y: 0.6, z: -11 }, 0.6, 0xf97316, {
      minX: -5,
      maxX: 5,
      minZ: -13,
      maxZ: -9,
    }),
    makePropBox("prop-crate-west", { x: -11, y: 0.55, z: -1 }, 0.55, 0xeab308, {
      minX: -13,
      maxX: -9,
      minZ: -5,
      maxZ: 3,
    }),
    makePropBox("prop-crate-east", { x: 11, y: 0.55, z: -1 }, 0.55, 0x22c55e, {
      minX: 9,
      maxX: 13,
      minZ: -5,
      maxZ: 3,
    }),
  ],
});

export const LEVEL_CATALOG: readonly [LevelConfig, ...LevelConfig[]] = [
  DEFAULT_LEVEL_CONFIG,
  STEPPING_STONES_LEVEL,
  COURTYARD_PILLARS_LEVEL,
];
