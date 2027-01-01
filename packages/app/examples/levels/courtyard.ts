import {
  DEFAULT_GRAVITY_Y,
  GROUND_ENTITY_ID,
  GROUND_THICKNESS,
  type LevelConfig,
  LevelConfigSchema,
  PLAYER_SPAWN_Y,
} from "@greyboxed/contracts";
import type { ExampleLevelDefinition } from "../../src/example-levels";

const COURTYARD_SAMPLE_LEVEL: LevelConfig = LevelConfigSchema.parse({
  id: "courtyard",
  groundHalfExtent: 14,
  gravityY: DEFAULT_GRAVITY_Y,
  playerSpawn: { x: 0, y: PLAYER_SPAWN_Y, z: 8 },
  staticObjects: [
    {
      id: GROUND_ENTITY_ID,
      position: { x: 0, y: -(GROUND_THICKNESS / 2), z: 0 },
      collider: { shape: "box", halfExtents: { x: 14, y: GROUND_THICKNESS / 2, z: 14 } },
      visual: {
        shape: "box",
        halfExtents: { x: 14, y: GROUND_THICKNESS / 2, z: 14 },
        colorHex: 0x1e293b,
      },
    },
    {
      id: "wall-north",
      position: { x: 0, y: 1.5, z: -11 },
      collider: { shape: "box", halfExtents: { x: 9, y: 1.5, z: 0.6 } },
      visual: { shape: "box", halfExtents: { x: 9, y: 1.5, z: 0.6 }, colorHex: 0x475569 },
    },
    {
      id: "pillar-nw",
      position: { x: -5.5, y: 2.0, z: -4 },
      collider: { shape: "box", halfExtents: { x: 0.85, y: 2.0, z: 0.85 } },
      visual: { shape: "box", halfExtents: { x: 0.85, y: 2.0, z: 0.85 }, colorHex: 0x64748b },
    },
    {
      id: "pillar-ne",
      position: { x: 5.5, y: 2.0, z: -4 },
      collider: { shape: "box", halfExtents: { x: 0.85, y: 2.0, z: 0.85 } },
      visual: { shape: "box", halfExtents: { x: 0.85, y: 2.0, z: 0.85 }, colorHex: 0x64748b },
    },
    {
      id: "goal-dais",
      position: { x: 0, y: 1.4, z: -8 },
      collider: { shape: "box", halfExtents: { x: 3.0, y: 0.4, z: 2.0 } },
      visual: { shape: "box", halfExtents: { x: 3.0, y: 0.4, z: 2.0 }, colorHex: 0x334155 },
    },
  ],
  triggerVolumes: [
    {
      id: "checkpoint-mid",
      kind: "checkpoint",
      position: { x: 0, y: 1.0, z: 2.5 },
      collider: { shape: "box", halfExtents: { x: 2.2, y: 1.0, z: 0.8 } },
    },
    {
      id: "hazard-pit",
      kind: "hazard",
      position: { x: -7.5, y: 0.4, z: 2.5 },
      collider: { shape: "box", halfExtents: { x: 2.2, y: 0.4, z: 2.2 } },
    },
    {
      id: "goal-summit",
      kind: "goal",
      position: { x: 0, y: 2.8, z: -8 },
      collider: { shape: "box", halfExtents: { x: 1.8, y: 1.0, z: 1.2 } },
    },
  ],
  kinematicPlatforms: [
    {
      id: "elevator-center",
      origin: { x: 0, y: 0.5, z: -2.5 },
      travelOffset: { x: 0, y: 1.4, z: 0 },
      periodTicks: 180,
      collider: { shape: "box", halfExtents: { x: 1.8, y: 0.25, z: 1.6 } },
      visual: { shape: "box", halfExtents: { x: 1.8, y: 0.25, z: 1.6 }, colorHex: 0x0ea5e9 },
    },
  ],
  props: [
    {
      id: "crate-hero",
      position: { x: 3.5, y: 0.5, z: 3.5 },
      randomXz: { minX: 2.5, maxX: 5.0, minZ: 2.0, maxZ: 5.0 },
      collider: { shape: "box", halfExtents: { x: 0.52, y: 0.5, z: 0.52 } },
      visual: { shape: "glb", url: "/assets/props/crate/crate.glb", scale: { x: 1, y: 1, z: 1 } },
    },
    {
      id: "orb-accent",
      position: { x: -3.2, y: 0.55, z: 4.5 },
      collider: { shape: "sphere", radius: 0.55 },
      visual: { shape: "sphere", radius: 0.55, colorHex: 0xf59e0b },
    },
  ],
});

export const exampleLevel: ExampleLevelDefinition = {
  level: COURTYARD_SAMPLE_LEVEL,
  label: "Courtyard",
  detail: "5S · 3T · 1P · 2D",
  features: ["triggers", "kinematic-platforms", "glb-prop", "random-xz"],
};
