import {
  DEFAULT_GRAVITY_Y,
  type LevelConfig,
  LevelConfigSchema,
  PLAYER_SPAWN_Y,
} from "@greyboxed/contracts";
import type { ExampleLevelDefinition } from "../../src/example-levels";
import { makeGroundFloor, makePropBox, makeStaticBox } from "../level-helpers";

const ROLLBACK_DUEL_ARENA_LEVEL: LevelConfig = LevelConfigSchema.parse({
  id: "rollback-duel-arena",
  groundHalfExtent: 14,
  gravityY: DEFAULT_GRAVITY_Y,
  playerSpawn: { x: -8, y: PLAYER_SPAWN_Y, z: 0 },
  staticObjects: [
    makeGroundFloor(14, 0x1e293b),
    makeStaticBox("wall-north", { x: 0, y: 0.8, z: -9.5 }, { x: 12, y: 0.8, z: 0.5 }, 0x334155),
    makeStaticBox("wall-south", { x: 0, y: 0.8, z: 9.5 }, { x: 12, y: 0.8, z: 0.5 }, 0x334155),
    makeStaticBox("wall-west", { x: -12, y: 0.8, z: 0 }, { x: 0.5, y: 0.8, z: 9.5 }, 0x334155),
    makeStaticBox("wall-east", { x: 12, y: 0.8, z: 0 }, { x: 0.5, y: 0.8, z: 9.5 }, 0x334155),
    makeStaticBox("pillar-nw", { x: -5, y: 1.0, z: -4 }, { x: 0.8, y: 1.0, z: 0.8 }, 0x38bdf8),
    makeStaticBox("pillar-sw", { x: -5, y: 1.0, z: 4 }, { x: 0.8, y: 1.0, z: 0.8 }, 0x38bdf8),
    makeStaticBox("pillar-ne", { x: 5, y: 1.0, z: -4 }, { x: 0.8, y: 1.0, z: 0.8 }, 0xfb7185),
    makeStaticBox("pillar-se", { x: 5, y: 1.0, z: 4 }, { x: 0.8, y: 1.0, z: 0.8 }, 0xfb7185),
  ],
  triggerVolumes: [
    {
      id: "goal-west",
      kind: "goal",
      position: { x: -10.2, y: 1.0, z: 0 },
      collider: { shape: "box", halfExtents: { x: 1.0, y: 1.0, z: 2.5 } },
    },
    {
      id: "goal-east",
      kind: "goal",
      position: { x: 10.2, y: 1.0, z: 0 },
      collider: { shape: "box", halfExtents: { x: 1.0, y: 1.0, z: 2.5 } },
    },
    {
      id: "checkpoint-center",
      kind: "checkpoint",
      position: { x: 0, y: 1.1, z: 0 },
      collider: { shape: "box", halfExtents: { x: 1.6, y: 0.9, z: 1.6 } },
    },
  ],
  kinematicPlatforms: [
    {
      id: "dais-center",
      origin: { x: 0, y: 0.35, z: 0 },
      travelOffset: { x: 0, y: 1.2, z: 0 },
      periodTicks: 180,
      collider: { shape: "box", halfExtents: { x: 2.2, y: 0.35, z: 2.2 } },
      visual: { shape: "box", halfExtents: { x: 2.2, y: 0.35, z: 2.2 }, colorHex: 0x0ea5e9 },
    },
  ],
  props: [
    makePropBox("prop-cube-nw", { x: -2.6, y: 0.5, z: -2.2 }, 0.5, 0xfbbf24),
    makePropBox("prop-cube-se", { x: 2.6, y: 0.5, z: 2.2 }, 0.5, 0xfbbf24),
    makePropBox("prop-cube-west", { x: -7.5, y: 0.45, z: -3.2 }, 0.45, 0x38bdf8),
    makePropBox("prop-cube-east", { x: 7.5, y: 0.45, z: 3.2 }, 0.45, 0xfb7185),
  ],
});

export const exampleLevel: ExampleLevelDefinition = {
  level: ROLLBACK_DUEL_ARENA_LEVEL,
  label: "Rollback Duel Arena",
  detail: "9S · 3T · 1P · 4D",
  features: ["pillars", "kinematic-platform", "checkpoint", "goal", "props"],
};
