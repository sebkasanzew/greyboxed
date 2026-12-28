import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { Document, NodeIO } from "@gltf-transform/core";
import { describe, expect, it } from "vitest";
import { PropAssetManifestSchema } from "../../packages/contracts/src/assets.ts";
import { runAssetBrief } from "../assets-generate.ts";
import { normalizeGlbFile } from "../assets-normalize.ts";
import { optimizeAssets } from "../assets-optimize.ts";
import { sha256Hex } from "../assets-preview.ts";
import { validatePublishedAssets } from "../assets-validate.ts";
import { getLodBudget, loadArtBible, parseAssetPathInfo } from "../lib/art-bible.ts";
import { createBoxColliderMesh, inspectDocument } from "../lib/gltf-geometry.ts";

async function createSampleGlbBytes(offsetY = 2.5, size = 2.0): Promise<Uint8Array> {
  const doc = new Document();
  const mesh = createBoxColliderMesh(doc, {
    min: { x: 1, y: offsetY, z: 1 },
    max: { x: 1 + size, y: offsetY + size, z: 1 + size },
    size: { x: size, y: size, z: size },
    center: { x: 1 + size / 2, y: offsetY + size / 2, z: 1 + size / 2 },
  });
  const node = doc.createNode("sample_body").setMesh(mesh);
  const scene = doc.createScene("Scene").addChild(node);
  doc.getRoot().setDefaultScene(scene);
  return new NodeIO().writeBinary(doc);
}

describe("art-bible and path classification", () => {
  it("loads assets/art-bible.json with prop and level LOD budgets", async () => {
    const bible = await loadArtBible();
    expect(bible.version).toBe(1);
    expect(getLodBudget(bible, "prop", "lod0").maxTriangles).toBeGreaterThan(
      getLodBudget(bible, "prop", "lod1").maxTriangles,
    );
    expect(getLodBudget(bible, "level", "lod0").maxTriangles).toBeGreaterThan(
      getLodBudget(bible, "prop", "lod0").maxTriangles,
    );
  });

  it("parses role, assetId, and LOD from per-asset folder paths", () => {
    expect(parseAssetPathInfo("props/crate/crate.glb")).toMatchObject({
      role: "prop",
      assetId: "crate",
      lod: "lod0",
      isLod0: true,
    });
    expect(parseAssetPathInfo("props/crate/crate.lod1.glb")).toMatchObject({
      role: "prop",
      assetId: "crate",
      lod: "lod1",
      isLod0: false,
    });
    expect(parseAssetPathInfo("levels/arena/arena.lod2.glb")).toMatchObject({
      role: "level",
      assetId: "arena",
      lod: "lod2",
      isLod0: false,
    });
  });
});

describe("normalize, optimize, and validate pipeline", () => {
  it("scales, grounds pivot to y=0, synthesizes box collider, generates lod1, strips collider on optimize, and passes validate", async () => {
    const tmp = await mkdtemp(path.join(os.tmpdir(), "greyboxed-asset-test-"));
    try {
      const inputPath = path.join(tmp, "input.glb");
      const rawDir = path.join(tmp, "raw");
      const outDir = path.join(tmp, "public-assets");
      const normalizedPath = path.join(rawDir, "props", "test_box", "test_box.glb");

      await writeFile(inputPath, await createSampleGlbBytes(3.0, 4.0));
      const norm = await normalizeGlbFile({
        inputPath,
        outputPath: normalizedPath,
        role: "prop",
        metadata: {
          targetHeightMeters: 1.5,
          colliderMode: "box",
          lods: ["lod1"],
          spawns: [{ name: "spawn_test", x: 0, y: 1, z: 0 }],
        },
      });

      expect(norm.lodPaths).toHaveLength(1);
      expect(norm.colliderTriangles).toBe(12);

      const normDoc = await new NodeIO().read(normalizedPath);
      const normMetrics = inspectDocument(normDoc);
      expect(normMetrics.bounds?.size.y).toBeCloseTo(1.5, 3);
      expect(normMetrics.bounds?.min.y).toBeCloseTo(0, 3);
      expect(normMetrics.colliderNodes).toContain("collider");
      expect(normMetrics.spawnNodes).toContain("spawn_test");

      const opt = await optimizeAssets(rawDir, outDir);
      expect(opt.fileCount).toBe(2);
      expect(opt.propCount).toBe(1);

      const propManifestRaw = JSON.parse(
        await readFile(path.join(outDir, "props.manifest.json"), "utf8"),
      ) as unknown;
      const parsedManifest = PropAssetManifestSchema.parse(propManifestRaw);
      expect(parsedManifest.props["test_box"]?.collider?.shape).toBe("box");
      expect(parsedManifest.props["test_box"]?.lods?.lod1).toBe(
        "/assets/props/test_box/test_box.lod1.glb",
      );

      expect(await validatePublishedAssets(outDir, undefined, rawDir)).toBe(false);

      const propDir = path.dirname(normalizedPath);
      await writeFile(path.join(propDir, "preview.png"), new Uint8Array([137, 80, 78, 71]));
      await writeFile(
        path.join(propDir, "preview.receipt.json"),
        JSON.stringify({ sourceSha256: sha256Hex(await readFile(normalizedPath)) }),
      );
      expect(await validatePublishedAssets(outDir, undefined, rawDir)).toBe(true);
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  });
});

describe("Lane B generative asset brief workflow", () => {
  it("enforces two-stage concept gate and runs end-to-end with mocked providers", async () => {
    const tmp = await mkdtemp(path.join(os.tmpdir(), "greyboxed-brief-test-"));
    try {
      const briefPath = path.join(tmp, "rock.json");
      const rawDir = path.join(tmp, "raw");
      await writeFile(
        briefPath,
        JSON.stringify({
          id: "mossy_rock",
          role: "prop",
          prompt: "stylized mossy boulder",
          targetHeightMeters: 1.2,
          colliderMode: "trimesh",
        }),
      );

      const sampleGlb = await createSampleGlbBytes(1.0, 2.0);
      const mockImage = {
        name: "mock-image",
        generateConceptImage: async () => new Uint8Array([137, 80, 78, 71]),
      };
      const mock3d = {
        name: "mock-3d",
        generateGlbFromImage: async () => sampleGlb,
      };

      await expect(
        runAssetBrief({ briefPath, stage: "mesh", rawDir, model3dProvider: mock3d }),
      ).rejects.toThrow("Approved concept image not found");

      const conceptRes = await runAssetBrief({
        briefPath,
        stage: "concept",
        rawDir,
        imageProvider: mockImage,
      });
      expect(conceptRes.stageExecuted).toBe("concept");
      expect(conceptRes.outputPath).toBeUndefined();

      const meshRes = await runAssetBrief({
        briefPath,
        stage: "mesh",
        rawDir,
        model3dProvider: mock3d,
        skipPreview: true,
      });
      expect(meshRes.outputPath).toBe(path.join(rawDir, "props", "mossy_rock", "mossy_rock.glb"));
      const normDoc = await new NodeIO().read(meshRes.outputPath ?? "");
      const metrics = inspectDocument(normDoc);
      expect(metrics.bounds?.size.y).toBeCloseTo(1.2, 3);
      expect(metrics.colliderNodes).toContain("collider");
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  });
});
