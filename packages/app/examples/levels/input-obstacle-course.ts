import {
  DEFAULT_GRAVITY_Y,
  type LevelConfig,
  LevelConfigSchema,
  PLAYER_SPAWN_Y,
} from "@greyboxed/contracts";
import type { ExampleLevelDefinition } from "../../src/example-levels";
import { makeGroundFloor, makePropBox, makeStaticBox } from "../level-helpers";

// Sloped box ramp rotated +0.24 rad around X so walking toward -Z climbs smoothly from y=0 to y=1.6.
const RAMP_HALF_ANGLE = 0.12;
const RAMP_QUAT = {
  x: Math.sin(RAMP_HALF_ANGLE),
  y: 0,
  z: 0,
  w: Math.cos(RAMP_HALF_ANGLE),
};

const INPUT_OBSTACLE_COURSE_LEVEL: LevelConfig = LevelConfigSchema.parse({
  id: "input-obstacle-course",
  groundHalfExtent: 18,
  gravityY: DEFAULT_GRAVITY_Y,
  playerSpawn: { x: 0, y: PLAYER_SPAWN_Y, z: 12 },
  staticObjects: [
    makeGroundFloor(18, 0x0f172a),
    makeStaticBox("step-1", { x: -5.5, y: 0.3, z: 6.5 }, { x: 1.5, y: 0.3, z: 1.5 }, 0x334155),
    makeStaticBox("step-2", { x: -5.5, y: 0.6, z: 2.5 }, { x: 1.4, y: 0.6, z: 1.4 }, 0x475569),
    makeStaticBox("step-3", { x: -5.5, y: 0.9, z: -1.5 }, { x: 1.5, y: 0.9, z: 1.5 }, 0x3b82f6),
    {
      ...makeStaticBox(
        "east-ramp",
        { x: 5.5, y: 0.58, z: 4.1 },
        { x: 2.0, y: 0.2, z: 3.4 },
        0x64748b,
      ),
      rotation: RAMP_QUAT,
    },
    makeStaticBox(
      "east-elevated-pad",
      { x: 5.5, y: 0.8, z: -1.5 },
      { x: 2.4, y: 0.8, z: 2.4 },
      0x0ea5e9,
    ),
    makeStaticBox("goal-dais", { x: 0, y: 1.0, z: -11 }, { x: 3.5, y: 1.0, z: 2.5 }, 0x14b8a6),
  ],
  kinematicPlatforms: [
    {
      id: "bridge-platform",
      origin: { x: -2.8, y: 1.55, z: -5.5 },
      travelOffset: { x: 5.6, y: 0, z: 0 },
      periodTicks: 180,
      collider: { shape: "box", halfExtents: { x: 1.8, y: 0.25, z: 1.6 } },
      visual: { shape: "box", halfExtents: { x: 1.8, y: 0.25, z: 1.6 }, colorHex: 0x38bdf8 },
    },
  ],
  triggerVolumes: [
    {
      id: "checkpoint-mid",
      kind: "checkpoint",
      position: { x: 0, y: 1.0, z: 5.5 },
      collider: { shape: "box", halfExtents: { x: 2.6, y: 1.0, z: 0.9 } },
    },
    {
      id: "hazard-side-pit",
      kind: "hazard",
      position: { x: 12, y: 0.4, z: 2.5 },
      collider: { shape: "box", halfExtents: { x: 2.2, y: 0.4, z: 2.2 } },
    },
    {
      id: "goal-summit",
      kind: "goal",
      position: { x: 0, y: 3.0, z: -11 },
      collider: { shape: "box", halfExtents: { x: 2.0, y: 1.0, z: 1.4 } },
    },
  ],
  props: [
    makePropBox("prop-crate-left", { x: -1.8, y: 0.55, z: 8.5 }, 0.55, 0xf97316),
    makePropBox("prop-crate-right", { x: 1.8, y: 0.55, z: 8.5 }, 0.55, 0xeab308),
    {
      id: "prop-sphere-center",
      position: { x: 0, y: 0.55, z: 7.5 },
      collider: { shape: "sphere", radius: 0.55 },
      visual: { shape: "sphere", radius: 0.55, colorHex: 0xf59e0b },
    },
  ],
});

export const exampleLevel: ExampleLevelDefinition = {
  level: INPUT_OBSTACLE_COURSE_LEVEL,
  label: "Input Obstacle Course",
  detail: "Steps · Ramp · Platform · Triggers · Props",
  features: ["stepping-stones", "ramp", "kinematic-platform", "triggers", "props"],
};
