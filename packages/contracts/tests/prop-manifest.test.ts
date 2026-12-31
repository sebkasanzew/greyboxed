import { describe, expect, it } from "vitest";
import {
  createPropSpawnFromManifest,
  PropAssetManifestSchema,
  VisualSpecSchema,
  vec3Meters,
} from "../src";

const SAMPLE_MANIFEST = PropAssetManifestSchema.parse({
  version: 1,
  props: {
    beacon: {
      id: "beacon",
      url: "/assets/props/beacon/beacon.glb",
      bounds: {
        size: { x: 0.84, y: 1.6, z: 0.84 },
        minY: 0,
      },
      collider: {
        shape: "box",
        halfExtents: { x: 0.42, y: 0.8, z: 0.42 },
      },
      lods: {
        lod1: "/assets/props/beacon/beacon.lod1.glb",
      },
    },
    crate: {
      id: "crate",
      url: "/assets/props/crate/crate.glb",
      bounds: {
        size: { x: 1.04, y: 1.0, z: 1.04 },
        minY: 0,
      },
      collider: {
        shape: "box",
        halfExtents: { x: 0.52, y: 0.5, z: 0.52 },
      },
    },
    noCollider: {
      id: "noCollider",
      url: "/assets/props/decor/decor.glb",
      bounds: {
        size: { x: 0.5, y: 0.5, z: 0.5 },
        minY: 0,
      },
    },
  },
});

describe("VisualSpecSchema glb lods", () => {
  it("accepts optional lod1 and lod2 .glb URLs and rejects non-.glb URLs", () => {
    const parsed = VisualSpecSchema.parse({
      shape: "glb",
      url: "/assets/props/beacon/beacon.glb",
      lods: {
        lod1: "/assets/props/beacon/beacon.lod1.glb",
        lod2: "/assets/props/beacon/beacon.lod2.glb",
      },
    });
    expect(parsed).toEqual({
      shape: "glb",
      url: "/assets/props/beacon/beacon.glb",
      scale: vec3Meters(1, 1, 1),
      lods: {
        lod1: "/assets/props/beacon/beacon.lod1.glb",
        lod2: "/assets/props/beacon/beacon.lod2.glb",
      },
    });

    const withoutLods = VisualSpecSchema.parse({
      shape: "glb",
      url: "/assets/props/crate/crate.glb",
    });
    expect(withoutLods).toEqual({
      shape: "glb",
      url: "/assets/props/crate/crate.glb",
      scale: vec3Meters(1, 1, 1),
    });

    expect(() =>
      VisualSpecSchema.parse({
        shape: "glb",
        url: "/assets/props/beacon/beacon.glb",
        lods: { lod1: "/assets/props/beacon/beacon.gltf" },
      }),
    ).toThrow(/Expected optimized \.glb/);
  });
});

describe("createPropSpawnFromManifest", () => {
  it("builds a validated LevelPropSpawn preserving lods and optional randomXz", () => {
    const beaconSpawn = createPropSpawnFromManifest(SAMPLE_MANIFEST, "beacon", {
      id: "beacon-1",
      position: { x: 3, y: 0.8, z: -4 },
      randomXz: { minX: 1, maxX: 5, minZ: -6, maxZ: -2 },
    });
    expect(beaconSpawn).toEqual({
      id: "beacon-1",
      position: vec3Meters(3, 0.8, -4),
      randomXz: { minX: 1, maxX: 5, minZ: -6, maxZ: -2 },
      collider: {
        shape: "box",
        halfExtents: vec3Meters(0.42, 0.8, 0.42),
      },
      visual: {
        shape: "glb",
        url: "/assets/props/beacon/beacon.glb",
        scale: vec3Meters(1, 1, 1),
        lods: {
          lod1: "/assets/props/beacon/beacon.lod1.glb",
        },
      },
    });

    const crateSpawn = createPropSpawnFromManifest(SAMPLE_MANIFEST, "crate", {
      id: "crate-1",
      position: { x: -2, y: 0.5, z: -3 },
    });
    expect(crateSpawn.visual).toEqual({
      shape: "glb",
      url: "/assets/props/crate/crate.glb",
      scale: vec3Meters(1, 1, 1),
    });
    expect("lods" in crateSpawn.visual).toBe(false);
    expect("randomXz" in crateSpawn).toBe(false);
  });

  it("throws clear errors for missing props or props without colliders", () => {
    expect(() =>
      createPropSpawnFromManifest(SAMPLE_MANIFEST, "missing", {
        id: "m-1",
        position: { x: 0, y: 0, z: 0 },
      }),
    ).toThrow(/missing/i);

    expect(() =>
      createPropSpawnFromManifest(SAMPLE_MANIFEST, "noCollider", {
        id: "n-1",
        position: { x: 0, y: 0, z: 0 },
      }),
    ).toThrow(/collider/i);
  });
});
