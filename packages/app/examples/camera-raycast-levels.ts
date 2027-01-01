import {
  DEFAULT_GRAVITY_Y,
  DEFAULT_LEVEL_CONFIG,
  type LevelConfig,
  LevelConfigSchema,
  PLAYER_SPAWN_Y,
} from "@greyboxed/contracts";
import { makeGroundFloor, makePropBox, makeStaticBox } from "./level-helpers";
import { COURTYARD_PILLARS_LEVEL } from "./levels/courtyard-pillars";
import { STEPPING_STONES_LEVEL } from "./levels/stepping-stones";

interface PlaygroundLevelOption {
  readonly id: string;
  readonly label: string;
  readonly level: LevelConfig;
}

const CAMERA_OCCLUSION_LAB: LevelConfig = LevelConfigSchema.parse({
  id: "camera-occlusion-lab",
  groundHalfExtent: 14,
  gravityY: DEFAULT_GRAVITY_Y,
  playerSpawn: { x: 0, y: PLAYER_SPAWN_Y, z: 2 },
  staticObjects: [
    makeGroundFloor(14, 0x172554),
    // Tall corridor walls flanking spawn for immediate spring-arm pull-in when orbiting
    makeStaticBox("corridor-wall-west", { x: -5.5, y: 3, z: 1 }, { x: 0.4, y: 3, z: 7 }, 0x334155),
    makeStaticBox("corridor-wall-east", { x: 5.5, y: 3, z: 1 }, { x: 0.4, y: 3, z: 7 }, 0x334155),
    // Archway & overhead beam behind spawn to test vertical/rear occlusion
    makeStaticBox(
      "arch-pillar-west",
      { x: -2.8, y: 2.5, z: 6.5 },
      { x: 0.7, y: 2.5, z: 0.7 },
      0x475569,
    ),
    makeStaticBox(
      "arch-pillar-east",
      { x: 2.8, y: 2.5, z: 6.5 },
      { x: 0.7, y: 2.5, z: 0.7 },
      0x475569,
    ),
    makeStaticBox("arch-beam-top", { x: 0, y: 4.5, z: 6.5 }, { x: 3.5, y: 0.6, z: 0.8 }, 0x64748b),
    // Corner pillars near spawn
    makeStaticBox(
      "corner-pillar-nw",
      { x: -3.2, y: 2.2, z: -1.5 },
      { x: 0.6, y: 2.2, z: 0.6 },
      0x475569,
    ),
    makeStaticBox(
      "corner-pillar-ne",
      { x: 3.2, y: 2.2, z: -1.5 },
      { x: 0.6, y: 2.2, z: 0.6 },
      0x475569,
    ),
    // Solid occluder wall shielding one crate from raycast interaction
    makeStaticBox(
      "occlusion-shield-wall",
      { x: -3.8, y: 1.5, z: -3.8 },
      { x: 1.6, y: 1.5, z: 0.3 },
      0x991b1b,
    ),
  ],
  props: [
    makePropBox("crate-open-center", { x: 0, y: 0.6, z: -1.5 }, 0.6, 0x38bdf8),
    makePropBox("crate-open-left", { x: -2.1, y: 0.6, z: -2.4 }, 0.55, 0xf59e0b),
    makePropBox("crate-open-right", { x: 2.1, y: 0.6, z: -2.4 }, 0.55, 0x22c55e),
    makePropBox("crate-behind-wall", { x: -3.8, y: 0.6, z: -5.5 }, 0.6, 0xf43f5e),
  ],
});

const RAYCAST_TARGET_RANGE: LevelConfig = LevelConfigSchema.parse({
  id: "raycast-target-range",
  groundHalfExtent: 14,
  gravityY: DEFAULT_GRAVITY_Y,
  playerSpawn: { x: 0, y: PLAYER_SPAWN_Y, z: 4 },
  staticObjects: [
    makeGroundFloor(14, 0x1e293b),
    // Side distance marker posts (6 m max interact range lies at z = -2.0 from spawn z = 4.0)
    makeStaticBox(
      "range-post-2p5m",
      { x: 5.2, y: 0.75, z: 1.5 },
      { x: 0.2, y: 0.75, z: 0.2 },
      0x22c55e,
    ),
    makeStaticBox(
      "range-post-4p0m",
      { x: 5.2, y: 0.9, z: 0 },
      { x: 0.2, y: 0.9, z: 0.2 },
      0x38bdf8,
    ),
    makeStaticBox(
      "range-post-5p5m",
      { x: 5.2, y: 1.05, z: -1.5 },
      { x: 0.2, y: 1.05, z: 0.2 },
      0xf59e0b,
    ),
    makeStaticBox(
      "range-post-6p0m-max",
      { x: 5.2, y: 1.4, z: -2.0 },
      { x: 0.2, y: 1.4, z: 0.2 },
      0xef4444,
    ),
    makeStaticBox(
      "range-post-7p5m",
      { x: 5.2, y: 1.2, z: -3.5 },
      { x: 0.2, y: 1.2, z: 0.2 },
      0x64748b,
    ),
    // Mid-range shield wall blocking the shielded target
    makeStaticBox(
      "range-mid-wall",
      { x: -4.2, y: 1.5, z: 1.0 },
      { x: 1.5, y: 1.5, z: 0.3 },
      0x991b1b,
    ),
    // Backstop wall behind the firing range
    makeStaticBox("range-backstop", { x: 0, y: 2.2, z: -7.5 }, { x: 8, y: 2.2, z: 0.4 }, 0x334155),
  ],
  props: [
    makePropBox("target-2p5m", { x: 0, y: 0.6, z: 1.5 }, 0.55, 0x22c55e),
    makePropBox("target-4p0m", { x: -1.8, y: 0.6, z: 0 }, 0.55, 0x38bdf8),
    makePropBox("target-5p5m", { x: 1.8, y: 0.6, z: -1.5 }, 0.55, 0xf59e0b),
    makePropBox("target-7p5m-oob", { x: 0, y: 0.6, z: -3.5 }, 0.55, 0xef4444),
    makePropBox("target-shielded", { x: -4.2, y: 0.6, z: -1.2 }, 0.55, 0xe879f9),
  ],
});

const CATALOG_SHORT_LABELS: Readonly<Record<string, string>> = {
  "greybox-level": "Greybox",
  "stepping-stones": "Steps",
  "courtyard-pillars": "Courtyard",
};

const PRESET_CATALOG: readonly LevelConfig[] = [
  DEFAULT_LEVEL_CONFIG,
  STEPPING_STONES_LEVEL,
  COURTYARD_PILLARS_LEVEL,
];

export const CAMERA_RAYCAST_LEVELS: readonly PlaygroundLevelOption[] = [
  { id: CAMERA_OCCLUSION_LAB.id, label: "Occlusion", level: CAMERA_OCCLUSION_LAB },
  { id: RAYCAST_TARGET_RANGE.id, label: "Range", level: RAYCAST_TARGET_RANGE },
  ...PRESET_CATALOG.map((level) => ({
    id: level.id,
    label: CATALOG_SHORT_LABELS[level.id] ?? level.id,
    level,
  })),
];
