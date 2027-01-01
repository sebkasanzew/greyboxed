import {
  DEFAULT_GRAVITY_Y,
  type LevelConfig,
  LevelConfigSchema,
  PLAYER_SPAWN_Y,
  PROP_HALF_EXTENT,
} from "@greyboxed/contracts";
import type { ExampleLevelDefinition } from "../../src/example-levels";
import { makeGroundFloor, makePropBox, makeStaticBox } from "../level-helpers";

export const STEPPING_STONES_LEVEL: LevelConfig = LevelConfigSchema.parse({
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

export const exampleLevel: ExampleLevelDefinition = {
  level: STEPPING_STONES_LEVEL,
  label: "stepping-stones",
  detail: "Jump course",
  features: ["platforming", "verticality"],
};
