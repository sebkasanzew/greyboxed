import { NodeIO } from "@gltf-transform/core";
import {
  DEFAULT_LEVEL_CONFIG,
  GROUND_ENTITY_ID,
  GROUND_THICKNESS,
  type LevelConfig,
  LevelConfigSchema,
  PLAYER_SPAWN_Y,
} from "@greyboxed/contracts";
import { validateBytes } from "gltf-validator";
import { describe, expect, it } from "vitest";
import { EXAMPLE_LEVEL_DEFINITIONS } from "../src/example-levels";
import { diffLevels } from "../src/level-gltf/compare";
import { compileLevelDocument } from "../src/level-gltf/compile";
import { exportLevelDocument } from "../src/level-gltf/export";

const FULL_FEATURE_LEVEL: LevelConfig = LevelConfigSchema.parse({
  id: "full-roundtrip-level",
  groundHalfExtent: 20,
  gravityY: -15.5,
  playerSpawn: { x: 1.5, y: PLAYER_SPAWN_Y, z: 6.25 },
  staticObjects: [
    {
      id: GROUND_ENTITY_ID,
      position: { x: 0, y: -(GROUND_THICKNESS / 2), z: 0 },
      collider: { shape: "box", halfExtents: { x: 20, y: GROUND_THICKNESS / 2, z: 20 } },
      visual: {
        shape: "box",
        halfExtents: { x: 20, y: GROUND_THICKNESS / 2, z: 20 },
        colorHex: 0x1e293b,
      },
    },
    {
      id: "sphere-boulder",
      position: { x: -4, y: 1.25, z: -2 },
      rotation: { x: 0, y: Math.SQRT1_2, z: 0, w: Math.SQRT1_2 },
      collider: { shape: "sphere", radius: 1.25 },
      visual: { shape: "sphere", radius: 1.25, colorHex: 0x64748b },
    },
    {
      id: "capsule-column",
      position: { x: 4, y: 1.75, z: -2 },
      collider: { shape: "capsule", halfHeight: 1.0, radius: 0.5 },
      visual: { shape: "capsule", halfHeight: 1.0, radius: 0.5, colorHex: 0x38bdf8 },
    },
    {
      id: "ramp-trimesh",
      position: { x: 0, y: 0, z: -6 },
      collider: {
        shape: "trimesh",
        vertices: [-2, 0, 2, 2, 0, 2, 2, 2, -2, -2, 2, -2],
        indices: [0, 1, 2, 0, 2, 3],
      },
      visual: { shape: "box", halfExtents: { x: 2, y: 1, z: 2 }, colorHex: 0x475569 },
    },
  ],
  triggerVolumes: [
    {
      id: "goal-zone",
      kind: "goal",
      position: { x: 0, y: 3, z: -10 },
      collider: { shape: "box", halfExtents: { x: 2, y: 1.5, z: 1.5 } },
    },
    {
      id: "hazard-lava",
      kind: "hazard",
      position: { x: -8, y: 0.5, z: 0 },
      collider: { shape: "sphere", radius: 2 },
    },
    {
      id: "checkpoint-alpha",
      kind: "checkpoint",
      position: { x: 6, y: 1.2, z: 2 },
      collider: { shape: "capsule", halfHeight: 0.6, radius: 0.8 },
    },
  ],
  kinematicPlatforms: [
    {
      id: "lift-main",
      origin: { x: 0, y: 0.75, z: -3 },
      travelOffset: { x: 3.5, y: 1.5, z: 0 },
      periodTicks: 120,
      collider: { shape: "box", halfExtents: { x: 2, y: 0.25, z: 2 } },
      visual: { shape: "box", halfExtents: { x: 2, y: 0.25, z: 2 }, colorHex: 0x0ea5e9 },
    },
  ],
  props: [
    {
      id: "crate-glb",
      position: { x: 2.5, y: 0.5, z: 1.5 },
      randomXz: { minX: 1, maxX: 4, minZ: 0, maxZ: 3 },
      collider: { shape: "box", halfExtents: { x: 0.52, y: 0.5, z: 0.52 } },
      visual: {
        shape: "glb",
        url: "/assets/props/crate/crate.glb",
        scale: { x: 1, y: 1, z: 1 },
      },
    },
    {
      id: "ball-dyn",
      position: { x: -2.5, y: 0.6, z: 2.5 },
      collider: { shape: "sphere", radius: 0.6 },
      visual: { shape: "sphere", radius: 0.6, colorHex: 0xec4899 },
    },
  ],
});

describe("level-gltf 2-way compiler & exporter", () => {
  it("round-trips full LevelConfig losslessly with 0 gltf-validator errors/warnings", async () => {
    const io = new NodeIO();
    const bytes = await io.writeBinary(exportLevelDocument(FULL_FEATURE_LEVEL));
    const report = await validateBytes(bytes);
    expect(report.issues.numErrors).toBe(0);
    expect(report.issues.numWarnings).toBe(0);

    const compiled = compileLevelDocument(await io.readBinary(bytes));
    expect(compiled.warnings).toEqual([]);
    expect(compiled.artDocument).toBeUndefined();
    expect(diffLevels(FULL_FEATURE_LEVEL, compiled.level)).toEqual([]);
  });

  it("round-trips DEFAULT_LEVEL_CONFIG and discovered example levels cleanly", async () => {
    const io = new NodeIO();
    const samples = [
      DEFAULT_LEVEL_CONFIG,
      ...EXAMPLE_LEVEL_DEFINITIONS.map((entry) => entry.level),
    ];
    const results = await Promise.all(
      samples.map(async (sample) => {
        const bytes = await io.writeBinary(exportLevelDocument(sample));
        const report = await validateBytes(bytes);
        const compiled = compileLevelDocument(await io.readBinary(bytes));
        return { sample, report, compiled };
      }),
    );
    for (const { sample, report, compiled } of results) {
      expect(report.issues.numErrors).toBe(0);
      expect(report.issues.numWarnings).toBe(0);
      expect(compiled.warnings).toEqual([]);
      expect(diffLevels(sample, compiled.level)).toEqual([]);
    }
  });
});
