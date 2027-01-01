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

const ACOUSTIC_COURTYARD_LEVEL: LevelConfig = LevelConfigSchema.parse({
  id: "acoustic-courtyard",
  groundHalfExtent: 16,
  gravityY: DEFAULT_GRAVITY_Y,
  playerSpawn: { x: 0, y: PLAYER_SPAWN_Y, z: 9 },
  staticObjects: [
    makeGroundFloor(16, 0x0f172a),
    makeStaticBox("audio-step-low", { x: 0, y: 0.35, z: 5 }, { x: 2.1, y: 0.35, z: 1.4 }, 0x334155),
    makeStaticBox("audio-step-mid", { x: 0, y: 0.85, z: 2 }, { x: 1.9, y: 0.85, z: 1.2 }, 0x475569),
    makeStaticBox(
      "audio-step-high",
      { x: 0, y: 1.45, z: -5.5 },
      { x: 2.8, y: 1.45, z: 1.5 },
      0x1d4ed8,
    ),
    makeStaticBox(
      "audio-baffle-west",
      { x: -10, y: 1.6, z: 0 },
      { x: 0.6, y: 1.6, z: 6 },
      0x1e293b,
    ),
    makeStaticBox("audio-baffle-east", { x: 10, y: 1.6, z: 0 }, { x: 0.6, y: 1.6, z: 6 }, 0x1e293b),
  ],
  triggerVolumes: [
    {
      id: entityId("trigger-checkpoint-left"),
      kind: "checkpoint",
      position: vec3Meters(-6, 1.0, 2),
      collider: { shape: "box", halfExtents: vec3Meters(2.0, 1.0, 2.0) },
    },
    {
      id: entityId("trigger-goal-right"),
      kind: "goal",
      position: vec3Meters(6, 1.0, 2),
      collider: { shape: "box", halfExtents: vec3Meters(2.0, 1.0, 2.0) },
    },
    {
      id: entityId("trigger-hazard-north"),
      kind: "hazard",
      position: vec3Meters(0, 0.6, -9.5),
      collider: { shape: "box", halfExtents: vec3Meters(2.8, 0.6, 1.5) },
    },
  ],
  kinematicPlatforms: [
    {
      id: entityId("platform-ferry"),
      origin: vec3Meters(-4.5, 1.15, -2),
      travelOffset: vec3Meters(9.0, 0, 0),
      periodTicks: 220,
      collider: { shape: "box", halfExtents: vec3Meters(1.8, 0.25, 1.5) },
      visual: { shape: "box", halfExtents: vec3Meters(1.8, 0.25, 1.5), colorHex: 0x0ea5e9 },
    },
  ],
  props: [
    makePropBox("prop-crate-left", { x: -3.6, y: 0.5, z: 6.5 }, 0.5, 0xf97316),
    makePropBox("prop-crate-right", { x: 3.6, y: 0.5, z: 6.5 }, 0.5, 0x22c55e),
    makePropBox("prop-crate-center", { x: 0, y: 3.4, z: -5.5 }, 0.45, 0xfbbf24),
    {
      id: entityId("prop-orb-echo"),
      position: vec3Meters(-6, 0.55, -4.5),
      collider: { shape: "sphere", radius: 0.55 },
      visual: { shape: "sphere", radius: 0.55, colorHex: 0xa78bfa },
    },
  ],
});

export const exampleLevel: ExampleLevelDefinition = {
  level: ACOUSTIC_COURTYARD_LEVEL,
  label: "Acoustic Courtyard",
  detail: "Spatial audio · jumps · triggers · crates",
  features: ["audio", "triggers", "platforms", "props"],
};
