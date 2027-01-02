import { Document, NodeIO } from "@gltf-transform/core";
import { DEFAULT_GRAVITY_Y } from "@greyboxed/contracts";
import { validateBytes } from "gltf-validator";
import { describe, expect, it } from "vitest";
import { diffLevels } from "../src/level-gltf/compare";
import { compileLevelDocument } from "../src/level-gltf/compile";
import { exportLevelDocument } from "../src/level-gltf/export";
import { buildBoxMesh } from "../src/level-gltf/geometry-builders";
import { MaterialPalette } from "../src/level-gltf/geometry-materials";

function buildHandAuthoredDccDocument(): Document {
  const doc = new Document();
  const buffer = doc.createBuffer("hand-authored");
  const scene = doc.createScene("DccScene").setExtras({
    gb_id: "dcc-temple",
    gb_gravity_y: DEFAULT_GRAVITY_Y,
    gb_ground_half_extent: 16,
  });
  doc.getRoot().setDefaultScene(scene);
  const palette = new MaterialPalette(doc);

  // Parent empty rotated 90 degrees around Y, translated to (10, 0, -4).
  const empty = doc
    .createNode("Section_North")
    .setTranslation([10, 0, -4])
    .setRotation([0, Math.SQRT1_2, 0, Math.SQRT1_2]);
  scene.addChild(empty);

  // Child COL_wall under rotated empty: local (0, 1, 2) -> world (12, 1, -4).
  empty.addChild(
    doc
      .createNode("COL_temple_wall")
      .setMesh(buildBoxMesh(doc, buffer, "wall", 2, 1, 0.5, palette.get(0x64748b)))
      .setTranslation([0, 1, 2])
      .setExtras({ gb_collider: "box", gb_color: "#334155" }),
  );
  scene.addChild(doc.createNode("SPAWN_PLAYER").setTranslation([0, 1.5, 5]));
  scene.addChild(
    doc
      .createNode("TRIG_checkpoint_mid")
      .setMesh(buildBoxMesh(doc, buffer, "chk", 1, 1, 1, palette.get(0x38bdf8)))
      .setTranslation([2, 1, 0])
      .setExtras({ gb_trigger_once: true }),
  );
  scene.addChild(
    doc
      .createNode("PLAT_shutter")
      .setMesh(buildBoxMesh(doc, buffer, "plat", 1.5, 0.25, 1.5, palette.get(0x0ea5e9)))
      .setTranslation([-3, 1, -2])
      .setExtras({ gb_platform_axis: "x", gb_platform_amplitude: 4, gb_platform_period: 150 }),
  );
  scene.addChild(
    doc
      .createNode("PROP_supply_crate")
      .setMesh(buildBoxMesh(doc, buffer, "crate", 0.5, 0.5, 0.5, palette.get(0xf59e0b)))
      .setTranslation([1, 0.5, 3])
      .setExtras({
        gb_prop_url: "/assets/props/crate/crate.glb",
        gb_random_xz: JSON.stringify({ minX: 0, maxX: 2, minZ: 2, maxZ: 4 }),
      }),
  );
  scene.addChild(
    doc
      .createNode("Decor_Archway")
      .setMesh(buildBoxMesh(doc, buffer, "arch", 3, 2.5, 0.4, palette.get(0xe2e8f0)))
      .setTranslation([0, 2.5, -8]),
  );
  return doc;
}

describe("level-gltf hand-authored DCC workflow", () => {
  it("resolves nested parent empties and flat gb_* custom property aliases", async () => {
    const io = new NodeIO();
    const compiled = compileLevelDocument(
      await io.readBinary(await io.writeBinary(buildHandAuthoredDccDocument())),
    );
    expect(compiled.level.id).toBe("dcc-temple");
    expect(compiled.level.groundHalfExtent).toBe(16);
    expect(compiled.level.playerSpawn).toEqual({ x: 0, y: 1.5, z: 5 });

    const wall = compiled.level.staticObjects.find((obj) => obj.id === "temple_wall");
    expect(wall?.position.x).toBeCloseTo(12, 4);
    expect(wall?.position.y).toBeCloseTo(1, 4);
    expect(wall?.position.z).toBeCloseTo(-4, 4);
    expect(wall?.visual).toMatchObject({ shape: "box", colorHex: 0x334155 });
  });

  it("compiles triggers, platforms, props, and gb_trigger_once warnings", async () => {
    const io = new NodeIO();
    const compiled = compileLevelDocument(
      await io.readBinary(await io.writeBinary(buildHandAuthoredDccDocument())),
    );
    expect(compiled.level.triggerVolumes[0]?.kind).toBe("checkpoint");
    expect(compiled.level.kinematicPlatforms[0]?.travelOffset).toEqual({ x: 4, y: 0, z: 0 });
    expect(compiled.level.kinematicPlatforms[0]?.periodTicks).toBe(150);
    expect(compiled.level.props[0]?.visual.shape).toBe("glb");
    expect(compiled.level.props[0]?.randomXz).toEqual({ minX: 0, maxX: 2, minZ: 2, maxZ: 4 });
    expect(compiled.warnings.some((w) => w.includes("gb_trigger_once"))).toBe(true);
  });

  it("extracts visual art meshes cleanly and re-exports idempotently", async () => {
    const io = new NodeIO();
    const compiled1 = compileLevelDocument(
      await io.readBinary(await io.writeBinary(buildHandAuthoredDccDocument())),
    );
    expect(compiled1.artDocument).toBeDefined();
    if (compiled1.artDocument !== undefined) {
      const names = compiled1.artDocument
        .getRoot()
        .listNodes()
        .map((n) => n.getName());
      expect(names).toEqual(["Decor_Archway"]);
      const artReport = await validateBytes(await io.writeBinary(compiled1.artDocument));
      expect(artReport.issues.numErrors).toBe(0);
    }

    const reExported = await io.writeBinary(exportLevelDocument(compiled1.level));
    const compiled2 = compileLevelDocument(await io.readBinary(reExported));
    expect(diffLevels(compiled1.level, compiled2.level)).toEqual([]);
  });

  it("throws clear actionable errors for empty scenes and malformed extras", () => {
    expect(() => compileLevelDocument(new Document())).toThrow(/no scenes/i);

    const emptyDoc = new Document();
    emptyDoc.getRoot().setDefaultScene(emptyDoc.createScene("Empty"));
    expect(() => compileLevelDocument(emptyDoc)).toThrow(/empty/i);

    const badColliderDoc = new Document();
    const badScene = badColliderDoc.createScene("Bad");
    badColliderDoc.getRoot().setDefaultScene(badScene);
    badScene.addChild(
      badColliderDoc.createNode("COL_broken").setExtras({
        greyboxed: {
          kind: "static",
          id: "broken",
          collider: { shape: "box", halfExtents: { x: -1, y: 1, z: 1 } },
        },
      }),
    );
    expect(() => compileLevelDocument(badColliderDoc)).toThrow(/collider/i);

    const badUrlDoc = new Document();
    const badUrlScene = badUrlDoc.createScene("BadUrl");
    badUrlDoc.getRoot().setDefaultScene(badUrlScene);
    badUrlScene.addChild(
      badUrlDoc.createNode("PROP_bad").setExtras({ gb_prop_url: "/assets/props/not-a-glb.obj" }),
    );
    expect(() => compileLevelDocument(badUrlDoc)).toThrow(/gb_prop_url/i);
  });
});
