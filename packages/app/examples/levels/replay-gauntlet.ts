import {
  DEFAULT_GRAVITY_Y,
  type LevelConfig,
  LevelConfigSchema,
  PLAYER_SPAWN_Y,
} from "@greyboxed/contracts";
import type { ExampleLevelDefinition } from "../../src/example-levels";
import { makeGroundFloor, makePropBox, makeStaticBox } from "../level-helpers";

const REPLAY_GAUNTLET_LEVEL: LevelConfig = LevelConfigSchema.parse({
  id: "replay-gauntlet",
  groundHalfExtent: 16,
  gravityY: DEFAULT_GRAVITY_Y,
  playerSpawn: { x: 0, y: PLAYER_SPAWN_Y, z: 11 },
  staticObjects: [
    makeGroundFloor(16, 0x172554),
    makeStaticBox("step-1", { x: 0, y: 0.3, z: 6.2 }, { x: 2.0, y: 0.3, z: 1.2 }, 0x334155),
    makeStaticBox("step-2", { x: 0, y: 0.6, z: 2.2 }, { x: 1.8, y: 0.6, z: 1.2 }, 0x475569),
    makeStaticBox("goal-dais", { x: 0, y: 1.1, z: -8.5 }, { x: 3.0, y: 1.1, z: 2.4 }, 0x1e293b),
    makeStaticBox(
      "backstop-wall",
      { x: 0, y: 2.2, z: -11.5 },
      { x: 5.0, y: 2.2, z: 0.5 },
      0x64748b,
    ),
  ],
  triggerVolumes: [
    {
      id: "checkpoint-entry",
      kind: "checkpoint",
      position: { x: 0, y: 1.0, z: 8.6 },
      collider: { shape: "box", halfExtents: { x: 2.6, y: 1.0, z: 0.9 } },
    },
    {
      id: "checkpoint-mid",
      kind: "checkpoint",
      position: { x: 0, y: 2.0, z: 2.2 },
      collider: { shape: "box", halfExtents: { x: 1.8, y: 0.8, z: 1.1 } },
    },
    {
      id: "goal-summit",
      kind: "goal",
      position: { x: 0, y: 3.2, z: -8.5 },
      collider: { shape: "box", halfExtents: { x: 2.0, y: 1.0, z: 1.5 } },
    },
  ],
  kinematicPlatforms: [
    {
      id: "elevator-bridge",
      origin: { x: 0, y: 0.9, z: -2.5 },
      travelOffset: { x: 0, y: 1.2, z: 0 },
      periodTicks: 180,
      collider: { shape: "box", halfExtents: { x: 2.0, y: 0.2, z: 1.8 } },
      visual: { shape: "box", halfExtents: { x: 2.0, y: 0.2, z: 1.8 }, colorHex: 0x0ea5e9 },
    },
  ],
  props: [
    makePropBox("crate-start", { x: 1.1, y: 0.5, z: 8.2 }, 0.5, 0xf97316),
    {
      id: "orb-gauntlet",
      position: { x: -1.2, y: 0.5, z: 8.2 },
      collider: { shape: "sphere", radius: 0.5 },
      visual: { shape: "sphere", radius: 0.5, colorHex: 0xfbbf24 },
    },
    makePropBox("crate-summit", { x: 1.8, y: 2.7, z: -8.5 }, 0.5, 0x22c55e),
  ],
});

export const exampleLevel: ExampleLevelDefinition = {
  level: REPLAY_GAUNTLET_LEVEL,
  label: "Replay Gauntlet",
  detail: "4S · 3T · 1P · 3D",
  features: ["replay", "platforms", "triggers", "props"],
};
