import {
  DEFAULT_GRAVITY_Y,
  entityId,
  type LevelConfig,
  LevelConfigSchema,
  PLAYER_SPAWN_Y,
  vec3Meters,
} from "@greyboxed/contracts";
import type { ExampleLevelDefinition } from "../../src/example-levels";
import { makeGroundFloor, makePropBox, makeStaticBox } from "../level-helpers";

const CROWD_ARENA_LEVEL: LevelConfig = LevelConfigSchema.parse({
  id: "crowd-arena",
  groundHalfExtent: 20,
  gravityY: DEFAULT_GRAVITY_Y,
  playerSpawn: { x: 0, y: PLAYER_SPAWN_Y, z: 14 },
  staticObjects: [
    makeGroundFloor(20, 0x1e293b),
    makeStaticBox("cover-nw", { x: -11, y: 1.0, z: -9 }, { x: 2.5, y: 1.0, z: 0.8 }, 0x475569),
    makeStaticBox("cover-ne", { x: 11, y: 1.0, z: -9 }, { x: 2.5, y: 1.0, z: 0.8 }, 0x475569),
    makeStaticBox("cover-w", { x: -13, y: 1.2, z: 2 }, { x: 0.9, y: 1.2, z: 3.5 }, 0x64748b),
    makeStaticBox("cover-e", { x: 13, y: 1.2, z: 2 }, { x: 0.9, y: 1.2, z: 3.5 }, 0x64748b),
    makeStaticBox("cover-sw", { x: -9, y: 0.9, z: 10 }, { x: 2.4, y: 0.9, z: 0.8 }, 0x475569),
    makeStaticBox("cover-se", { x: 9, y: 0.9, z: 10 }, { x: 2.4, y: 0.9, z: 0.8 }, 0x475569),
    makeStaticBox("goal-dais", { x: 0, y: 0.4, z: -13 }, { x: 3.5, y: 0.4, z: 2.2 }, 0x334155),
  ],
  triggerVolumes: [
    {
      id: "checkpoint-south",
      kind: "checkpoint",
      position: { x: 0, y: 1.0, z: 7.5 },
      collider: { shape: "box", halfExtents: { x: 2.8, y: 1.0, z: 0.9 } },
    },
    {
      id: "checkpoint-north",
      kind: "checkpoint",
      position: { x: 0, y: 1.0, z: -6.5 },
      collider: { shape: "box", halfExtents: { x: 2.8, y: 1.0, z: 0.9 } },
    },
    {
      id: "goal-north",
      kind: "goal",
      position: { x: 0, y: 1.8, z: -13 },
      collider: { shape: "box", halfExtents: { x: 2.0, y: 1.0, z: 1.2 } },
    },
  ],
  kinematicPlatforms: [
    {
      id: "arena-mover",
      origin: { x: 0, y: 0.5, z: 0 },
      travelOffset: { x: 6, y: 0.9, z: 0 },
      periodTicks: 240,
      collider: { shape: "box", halfExtents: { x: 2.2, y: 0.25, z: 2.2 } },
      visual: { shape: "box", halfExtents: { x: 2.2, y: 0.25, z: 2.2 }, colorHex: 0x0ea5e9 },
    },
  ],
  props: [
    makePropBox("cluster-w-1", { x: -8.5, y: 0.5, z: -2.5 }, 0.5, 0xf97316),
    makePropBox("cluster-w-2", { x: -7.1, y: 0.45, z: -1.8 }, 0.45, 0xfbbf24),
    {
      id: entityId("cluster-w-3"),
      position: vec3Meters(-8.2, 0.45, -0.9),
      collider: { shape: "sphere", radius: 0.45 },
      visual: { shape: "sphere", radius: 0.45, colorHex: 0x38bdf8 },
    },
    makePropBox("cluster-e-1", { x: 9.5, y: 0.5, z: 5.0 }, 0.5, 0x22c55e),
    makePropBox("cluster-e-2", { x: 10.9, y: 0.45, z: 5.6 }, 0.45, 0xeab308),
    {
      id: entityId("cluster-e-3"),
      position: vec3Meters(9.8, 0.45, 6.4),
      collider: { shape: "sphere", radius: 0.45 },
      visual: { shape: "sphere", radius: 0.45, colorHex: 0x0ea5e9 },
    },
  ],
});

export const exampleLevel: ExampleLevelDefinition = {
  level: CROWD_ARENA_LEVEL,
  label: "Crowd Arena",
  detail: "8S · 3T · 1P · 6D",
  features: ["moving-platform", "perimeter-cover", "checkpoints", "goal-zone", "prop-clusters"],
};
