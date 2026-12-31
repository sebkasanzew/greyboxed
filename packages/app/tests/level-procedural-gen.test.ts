import {
  DEFAULT_LEVEL_CONFIG,
  entityId,
  LevelConfigSchema,
  meters,
  vec3Meters,
} from "@greyboxed/contracts";
import { describe, expect, it } from "vitest";
import {
  CRATE_ASSET_URL,
  CRATE_COLLIDER_HALF_EXTENTS,
  generateProceduralLevel,
  lintLevelSpatialHealth,
  type ProceduralLevelPreset,
} from "../src/level-procedural-gen";

const PRESETS: readonly ProceduralLevelPreset[] = [
  "spiral-tower",
  "parkour-gauntlet",
  "crate-courtyard",
];

describe("generateProceduralLevel", () => {
  it("produces deterministic, schema-valid, lint-clean levels for every preset", () => {
    for (const preset of PRESETS) {
      const first = generateProceduralLevel(preset, 42);
      const second = generateProceduralLevel(preset, 42);
      const otherSeed = generateProceduralLevel(preset, 99);

      expect(LevelConfigSchema.safeParse(first).success).toBe(true);
      expect(first).toEqual(second);
      expect(otherSeed).not.toEqual(first);
      expect(lintLevelSpatialHealth(first)).toEqual([]);
    }
  });

  it("uses real crate.glb with manifest-matching collider half-extents in crate-courtyard", () => {
    const level = generateProceduralLevel("crate-courtyard", 42);
    const glbCrates = level.props.filter((prop) => prop.visual.shape === "glb");

    expect(glbCrates.length).toBeGreaterThanOrEqual(4);
    for (const crate of glbCrates) {
      expect(crate.visual).toEqual({
        shape: "glb",
        url: CRATE_ASSET_URL,
        scale: vec3Meters(1, 1, 1),
      });
      expect(crate.collider).toEqual({
        shape: "box",
        halfExtents: vec3Meters(
          CRATE_COLLIDER_HALF_EXTENTS.x,
          CRATE_COLLIDER_HALF_EXTENTS.y,
          CRATE_COLLIDER_HALF_EXTENTS.z,
        ),
      });
    }
  });
});

describe("lintLevelSpatialHealth", () => {
  it("passes cleanly on DEFAULT_LEVEL_CONFIG", () => {
    expect(lintLevelSpatialHealth(DEFAULT_LEVEL_CONFIG)).toEqual([]);
  });

  it("flags out-of-bounds spawn, underground objects, duplicate IDs, and unreachable vertical gaps", () => {
    const basePlatform = DEFAULT_LEVEL_CONFIG.staticObjects[1];
    expect(basePlatform).toBeDefined();
    if (basePlatform === undefined) {
      return;
    }

    const findings = lintLevelSpatialHealth({
      ...DEFAULT_LEVEL_CONFIG,
      playerSpawn: vec3Meters(20, -0.5, 0),
      staticObjects: [
        ...DEFAULT_LEVEL_CONFIG.staticObjects,
        {
          ...basePlatform,
          id: entityId("sunken-block"),
          position: vec3Meters(0, -2, 0),
        },
        {
          ...basePlatform,
          id: entityId("too-high-platform"),
          position: vec3Meters(2, 4.5, -2),
        },
        {
          ...basePlatform,
          id: entityId("duplicate-id"),
          position: vec3Meters(0, 1.5, 0),
        },
      ],
      props: [
        ...DEFAULT_LEVEL_CONFIG.props,
        {
          id: entityId("duplicate-id"),
          position: vec3Meters(1, 0.5, 1),
          collider: { shape: "sphere", radius: meters(0.5) },
          visual: { shape: "sphere", radius: meters(0.5), colorHex: 0x22c55e },
        },
      ],
    });

    const codes = findings.map((finding) => finding.code);
    expect(codes).toContain("spawn-out-of-bounds");
    expect(codes).toContain("object-underground");
    expect(codes).toContain("duplicate-id");
    expect(codes).toContain("unreachable-step-gap");
  });
});
