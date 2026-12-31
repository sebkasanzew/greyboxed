import {
  DEFAULT_GRAVITY_Y,
  GROUND_ENTITY_ID,
  GROUND_THICKNESS,
  type LevelConfig,
  type LevelConfigInput,
  LevelConfigSchema,
  PLAYER_SPAWN_Y,
  seed,
} from "@greyboxed/contracts";
import { SeededPrng } from "@greyboxed/sim";

export {
  lintLevelSpatialHealth,
  type SpatialLintFinding,
} from "./level-spatial-lint";

export type ProceduralLevelPreset = "spiral-tower" | "parkour-gauntlet" | "crate-courtyard";

export const CRATE_ASSET_URL = "/assets/props/crate/crate.glb";
export const CRATE_COLLIDER_HALF_EXTENTS = { x: 0.52, y: 0.5, z: 0.52 } as const;

type StaticObjectInput = LevelConfigInput["staticObjects"][number];
type PropSpawnInput = LevelConfigInput["props"][number];

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function makeGround(halfExtent: number): StaticObjectInput {
  return {
    id: GROUND_ENTITY_ID,
    position: { x: 0, y: -(GROUND_THICKNESS / 2), z: 0 },
    collider: {
      shape: "box",
      halfExtents: { x: halfExtent, y: GROUND_THICKNESS / 2, z: halfExtent },
    },
    visual: {
      shape: "box",
      halfExtents: { x: halfExtent, y: GROUND_THICKNESS / 2, z: halfExtent },
      colorHex: 0x1e293b,
    },
  };
}

function makeStaticBox(
  id: string,
  pos: { x: number; y: number; z: number },
  halfExtents: { x: number; y: number; z: number },
  colorHex: number,
): StaticObjectInput {
  return {
    id,
    position: { x: round2(pos.x), y: round2(pos.y), z: round2(pos.z) },
    collider: { shape: "box", halfExtents },
    visual: { shape: "box", halfExtents, colorHex },
  };
}

function makeGlbCrateProp(id: string, x: number, y: number, z: number): PropSpawnInput {
  return {
    id,
    position: { x: round2(x), y: round2(y), z: round2(z) },
    collider: { shape: "box", halfExtents: { ...CRATE_COLLIDER_HALF_EXTENTS } },
    visual: { shape: "glb", url: CRATE_ASSET_URL, scale: { x: 1, y: 1, z: 1 } },
  };
}

function buildSpiralTower(prng: SeededPrng, seedNumber: number): LevelConfigInput {
  const groundHalfExtent = 12;
  const stepCount = 6;
  const baseRadius = 4.6 + prng.nextRange(-0.4, 0.5);
  const startAngle = prng.nextRange(0, Math.PI * 2);
  const staticObjects: StaticObjectInput[] = [makeGround(groundHalfExtent)];

  let topY = 0;
  for (let i = 0; i < stepCount; i += 1) {
    const angle = startAngle + i * 0.92 + prng.nextRange(-0.08, 0.08);
    const radius = baseRadius + prng.nextRange(-0.3, 0.3);
    const halfY = 0.25;
    topY += prng.nextRange(1.0, 1.35);
    const halfW = round2(prng.nextRange(1.3, 1.65));
    const colorHex = i === stepCount - 1 ? 0x10b981 : i % 2 === 0 ? 0x334155 : 0x475569;
    staticObjects.push(
      makeStaticBox(
        `spiral-step-${i + 1}`,
        { x: Math.cos(angle) * radius, y: topY - halfY, z: Math.sin(angle) * radius },
        { x: halfW, y: halfY, z: halfW },
        colorHex,
      ),
    );
  }

  const props: PropSpawnInput[] = [
    {
      id: "spiral-orb-1",
      position: {
        x: round2(prng.nextRange(-2.2, 2.2)),
        y: 0.5,
        z: round2(prng.nextRange(-2.2, 2.2)),
      },
      collider: { shape: "sphere", radius: 0.5 },
      visual: { shape: "sphere", radius: 0.5, colorHex: 0x38bdf8 },
    },
    {
      id: "spiral-box-1",
      position: { x: round2(prng.nextRange(-3, 3)), y: 0.55, z: round2(prng.nextRange(-3, 3)) },
      collider: { shape: "box", halfExtents: { x: 0.55, y: 0.55, z: 0.55 } },
      visual: { shape: "box", halfExtents: { x: 0.55, y: 0.55, z: 0.55 }, colorHex: 0xf59e0b },
    },
  ];

  return {
    id: `spiral-tower-${seedNumber}`,
    groundHalfExtent,
    gravityY: DEFAULT_GRAVITY_Y,
    playerSpawn: { x: 0, y: PLAYER_SPAWN_Y, z: 2.5 },
    staticObjects,
    props,
  };
}

function buildParkourGauntlet(prng: SeededPrng, seedNumber: number): LevelConfigInput {
  const groundHalfExtent = 14;
  const staticObjects: StaticObjectInput[] = [makeGround(groundHalfExtent)];
  let z = 6;
  let topY = 0;

  for (let i = 0; i < 6; i += 1) {
    z -= round2(prng.nextRange(2.4, 3.0));
    const laneX = (i % 2 === 0 ? -1 : 1) * prng.nextRange(1.2, 2.8);
    topY = round2(topY + prng.nextRange(0.5, 1.05));
    const halfY = 0.25;
    staticObjects.push(
      makeStaticBox(
        `gauntlet-pad-${i + 1}`,
        { x: laneX, y: topY - halfY, z },
        { x: round2(prng.nextRange(1.15, 1.45)), y: halfY, z: 1.1 },
        i === 5 ? 0x10b981 : 0x3b82f6,
      ),
    );
  }

  const props: PropSpawnInput[] = [
    {
      id: "gauntlet-sphere-1",
      position: { x: round2(prng.nextRange(-5, -2)), y: 0.5, z: 4 },
      collider: { shape: "sphere", radius: 0.5 },
      visual: { shape: "sphere", radius: 0.5, colorHex: 0xec4899 },
    },
    {
      id: "gauntlet-box-1",
      position: { x: round2(prng.nextRange(2, 5)), y: 0.6, z: 3 },
      collider: { shape: "box", halfExtents: { x: 0.6, y: 0.6, z: 0.6 } },
      visual: { shape: "box", halfExtents: { x: 0.6, y: 0.6, z: 0.6 }, colorHex: 0xf59e0b },
    },
  ];

  return {
    id: `parkour-gauntlet-${seedNumber}`,
    groundHalfExtent,
    gravityY: DEFAULT_GRAVITY_Y,
    playerSpawn: { x: 0, y: PLAYER_SPAWN_Y, z: 9 },
    staticObjects,
    props,
  };
}

function buildCrateCourtyard(prng: SeededPrng, seedNumber: number): LevelConfigInput {
  const groundHalfExtent = 12;
  const staticObjects: StaticObjectInput[] = [
    makeGround(groundHalfExtent),
    makeStaticBox(
      "courtyard-wall-north",
      { x: 0, y: 0.85, z: -8 },
      { x: 6, y: 0.85, z: 0.5 },
      0x475569,
    ),
    makeStaticBox(
      "courtyard-wall-west",
      { x: -8, y: 0.75, z: 0 },
      { x: 0.5, y: 0.75, z: 5 },
      0x475569,
    ),
    makeStaticBox(
      "courtyard-wall-east",
      { x: 8, y: 0.75, z: 0 },
      { x: 0.5, y: 0.75, z: 5 },
      0x475569,
    ),
    makeStaticBox(
      "courtyard-dais",
      { x: 0, y: 0.35, z: -5.2 },
      { x: 2.5, y: 0.35, z: 1.6 },
      0x334155,
    ),
  ];

  const props: PropSpawnInput[] = [];
  for (let i = 0; i < 6; i += 1) {
    const col = i % 3;
    const row = Math.floor(i / 3);
    const x = (col - 1) * 2.4 + prng.nextRange(-0.35, 0.35);
    const z = -2.2 + row * 2.4 + prng.nextRange(-0.35, 0.35);
    props.push(makeGlbCrateProp(`courtyard-crate-${i + 1}`, x, CRATE_COLLIDER_HALF_EXTENTS.y, z));
  }

  return {
    id: `crate-courtyard-${seedNumber}`,
    groundHalfExtent,
    gravityY: DEFAULT_GRAVITY_Y,
    playerSpawn: { x: 0, y: PLAYER_SPAWN_Y, z: 6 },
    staticObjects,
    props,
  };
}

export function generateProceduralLevel(
  preset: ProceduralLevelPreset,
  seedNumber: number,
): LevelConfig {
  const safeSeed = Number.isFinite(seedNumber) ? Math.trunc(seedNumber) : 1;
  const prng = new SeededPrng(seed(safeSeed));
  const raw =
    preset === "spiral-tower"
      ? buildSpiralTower(prng, safeSeed)
      : preset === "parkour-gauntlet"
        ? buildParkourGauntlet(prng, safeSeed)
        : buildCrateCourtyard(prng, safeSeed);
  return LevelConfigSchema.parse(raw);
}
