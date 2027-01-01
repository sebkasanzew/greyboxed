import {
  DEFAULT_GRAVITY_Y,
  type LevelConfig,
  LevelConfigSchema,
  PLAYER_SPAWN_Y,
} from "@greyboxed/contracts";
import type { ExampleLevelDefinition } from "../../src/example-levels";
import { makeGroundFloor, makePropBox, makeStaticBox } from "../level-helpers";

export const COURTYARD_PILLARS_LEVEL: LevelConfig = LevelConfigSchema.parse({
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

export const exampleLevel: ExampleLevelDefinition = {
  level: COURTYARD_PILLARS_LEVEL,
  label: "courtyard-pillars",
  detail: "Pillars & sightlines",
  features: ["sightlines", "random-xz"],
};
