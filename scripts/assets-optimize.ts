import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { type Document, type Mesh, type Node, NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { dedup, meshopt, prune, textureCompress, weld } from "@gltf-transform/functions";
import { MeshoptDecoder, MeshoptEncoder } from "meshoptimizer";
import sharp from "sharp";
import { parseAssetPathInfo } from "./lib/art-bible.ts";
import { findGlbFiles } from "./lib/find-glb.ts";
import {
  appendPrimitiveIndices,
  computeVisualBounds,
  isColliderNode,
  isSpawnNode,
} from "./lib/gltf-geometry.ts";
import { isRecord, readNumber } from "./lib/json-guards.ts";

const RAW_DIR = path.resolve("assets/raw");
const OUT_DIR = path.resolve("packages/app/public/assets");

type Vec3Obj = { readonly x: number; readonly y: number; readonly z: number };

interface ExtractedCollider {
  readonly shape: "box" | "trimesh";
  readonly halfExtents?: Vec3Obj;
  readonly vertices?: readonly number[];
  readonly indices?: readonly number[];
}

interface StaticLevelEntry {
  readonly id: string;
  readonly position: Vec3Obj;
  readonly rotation: Vec3Obj & { readonly w: number };
  readonly collider: ExtractedCollider;
  readonly visual: { readonly shape: "glb"; readonly url: string; readonly scale: Vec3Obj };
}

interface PropEntry {
  readonly id: string;
  readonly url: string;
  lods?: Partial<Record<"lod1" | "lod2", string>>;
  readonly bounds: { readonly size: Vec3Obj; readonly minY: number };
  readonly collider?: ExtractedCollider;
}

function extractMeshTriangles(
  mesh: Mesh,
  scale: readonly [number, number, number],
): { readonly vertices: number[]; readonly indices: number[] } {
  const vertices: number[] = [];
  const indices: number[] = [];
  let vertexOffset = 0;
  const v: [number, number, number] = [0, 0, 0];
  for (const prim of mesh.listPrimitives()) {
    const pos = prim.getAttribute("POSITION");
    if (pos === null) continue;
    const count = pos.getCount();
    for (let i = 0; i < count; i += 1) {
      pos.getElement(i, v);
      vertices.push(v[0] * scale[0], v[1] * scale[1], v[2] * scale[2]);
    }
    appendPrimitiveIndices(prim, indices, vertexOffset, count);
    vertexOffset += count;
  }
  return { vertices, indices };
}

function extractNodeCollider(node: Node, mesh: Mesh): ExtractedCollider | undefined {
  const extras = node.getExtras();
  const halfExtents = extras["halfExtents"];
  if (extras["colliderShape"] === "box" && isRecord(halfExtents)) {
    const x = readNumber(halfExtents, "x");
    const y = readNumber(halfExtents, "y");
    const z = readNumber(halfExtents, "z");
    if (x !== undefined && y !== undefined && z !== undefined) {
      return { shape: "box", halfExtents: { x, y, z } };
    }
  }
  const { vertices, indices } = extractMeshTriangles(mesh, node.getScale());
  return vertices.length >= 9 && indices.length >= 3
    ? { shape: "trimesh", vertices, indices }
    : undefined;
}

function extractLevelData(
  doc: Document,
  assetUrl: string,
  baseId: string,
): {
  readonly staticObjects: StaticLevelEntry[];
  readonly playerSpawn?: { readonly x: number; readonly y: number; readonly z: number };
} {
  const staticObjects: StaticLevelEntry[] = [];
  let playerSpawn: { readonly x: number; readonly y: number; readonly z: number } | undefined;

  for (const node of doc.getRoot().listNodes()) {
    if (isSpawnNode(node)) {
      const t = node.getTranslation();
      playerSpawn = { x: t[0], y: t[1], z: t[2] };
      continue;
    }
    const mesh = node.getMesh();
    if (mesh === null || !isColliderNode(node)) continue;
    const collider = extractNodeCollider(node, mesh);
    if (!collider) continue;
    const name = node.getName().trim() || String(staticObjects.length);
    const t = node.getTranslation();
    const r = node.getRotation();
    const s = node.getScale();
    staticObjects.push({
      id: `${baseId}-${name}`,
      position: { x: t[0], y: t[1], z: t[2] },
      rotation: { x: r[0], y: r[1], z: r[2], w: r[3] },
      collider,
      visual: { shape: "glb", url: assetUrl, scale: { x: s[0], y: s[1], z: s[2] } },
    });
  }

  return playerSpawn ? { staticObjects, playerSpawn } : { staticObjects };
}

function extractPropEntry(doc: Document, assetId: string, assetUrl: string): PropEntry {
  const bounds = computeVisualBounds(doc);
  let collider: ExtractedCollider | undefined;
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh();
    if (mesh !== null && isColliderNode(node)) {
      collider = extractNodeCollider(node, mesh);
      break;
    }
  }
  return {
    id: assetId,
    url: assetUrl,
    bounds: {
      size: bounds ? bounds.size : { x: 0, y: 0, z: 0 },
      minY: bounds ? bounds.min.y : 0,
    },
    ...(collider ? { collider } : {}),
  };
}

interface OptimizeAccumulator {
  readonly staticObjects: StaticLevelEntry[];
  playerSpawn?: { readonly x: number; readonly y: number; readonly z: number };
  readonly props: Record<string, PropEntry>;
  readonly propLods: Record<string, Partial<Record<"lod1" | "lod2", string>>>;
}

async function optimizeSingleFile(
  io: NodeIO,
  inputPath: string,
  rawDir: string,
  outDir: string,
  acc: OptimizeAccumulator,
): Promise<void> {
  const relativePath = path.relative(rawDir, inputPath);
  const info = parseAssetPathInfo(relativePath);
  const assetUrl = `/assets/${info.relativePosix}`;
  const outputPath = path.join(outDir, relativePath);
  await mkdir(path.dirname(outputPath), { recursive: true });

  const doc = await io.read(inputPath);
  await doc.transform(dedup(), prune({ keepLeaves: true }), weld());

  if (info.isLod0 && info.role === "level") {
    const extracted = extractLevelData(doc, assetUrl, info.assetId);
    acc.staticObjects.push(...extracted.staticObjects);
    if (extracted.playerSpawn) acc.playerSpawn = extracted.playerSpawn;
  } else if (info.isLod0) {
    acc.props[info.assetId] = extractPropEntry(doc, info.assetId, assetUrl);
  } else if (info.role === "prop") {
    acc.propLods[info.assetId] = { ...acc.propLods[info.assetId], [info.lod]: assetUrl };
  }

  for (const node of doc.getRoot().listNodes()) {
    if (isColliderNode(node)) node.dispose();
  }
  await doc.transform(
    prune(),
    meshopt({ encoder: MeshoptEncoder, level: "medium" }),
    textureCompress({ encoder: sharp, targetFormat: "webp" }),
  );
  await io.write(outputPath, doc);
  process.stdout.write(`assets:optimize: ${info.relativePosix}\n`);
}

export async function optimizeAssets(
  rawDir = RAW_DIR,
  outDir = OUT_DIR,
): Promise<{
  readonly fileCount: number;
  readonly levelColliderCount: number;
  readonly propCount: number;
}> {
  const files = await findGlbFiles(rawDir);
  if (files.length === 0) return { fileCount: 0, levelColliderCount: 0, propCount: 0 };

  await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
    "meshopt.decoder": MeshoptDecoder,
    "meshopt.encoder": MeshoptEncoder,
  });

  const acc: OptimizeAccumulator = { staticObjects: [], props: {}, propLods: {} };
  await Promise.all(
    files.map((inputPath) => optimizeSingleFile(io, inputPath, rawDir, outDir, acc)),
  );

  for (const [id, lodMap] of Object.entries(acc.propLods)) {
    const entry = acc.props[id];
    if (entry) entry.lods = lodMap;
  }

  await mkdir(outDir, { recursive: true });
  const levelManifest = {
    version: 1,
    ...(acc.playerSpawn ? { playerSpawn: acc.playerSpawn } : {}),
    staticObjects: acc.staticObjects,
  };
  await writeFile(
    path.join(outDir, "colliders.manifest.json"),
    `${JSON.stringify(levelManifest, null, 2)}\n`,
    "utf8",
  );
  await writeFile(
    path.join(outDir, "props.manifest.json"),
    `${JSON.stringify({ version: 1, props: acc.props }, null, 2)}\n`,
    "utf8",
  );

  return {
    fileCount: files.length,
    levelColliderCount: acc.staticObjects.length,
    propCount: Object.keys(acc.props).length,
  };
}

const isEntrypoint =
  process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isEntrypoint) {
  const result = await optimizeAssets();
  const msg =
    result.fileCount === 0
      ? "0 .glb files in assets/raw/ (skipped)"
      : `optimized ${result.fileCount} file(s), extracted ${result.levelColliderCount} level collider(s), ${result.propCount} prop(s)`;
  process.stdout.write(`assets:optimize: ${msg}\n`);
}
