import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { dedup, meshopt, prune, textureCompress, weld } from "@gltf-transform/functions";
import { MeshoptEncoder } from "meshoptimizer";
import sharp from "sharp";
import { findGlbFiles } from "./lib/find-glb.mjs";

const RAW_DIR = path.resolve("assets/raw");
const OUT_DIR = path.resolve("packages/app/public/assets");
const MANIFEST_PATH = path.join(OUT_DIR, "colliders.manifest.json");

function isSpawnNode(lowerName, extras) {
  return lowerName.startsWith("spawn") || Boolean(extras["playerSpawn"]);
}

function isColliderMeshNode(lowerName, extras) {
  return (
    lowerName.includes("collider") || lowerName.includes("static") || Boolean(extras["collider"])
  );
}

function collectSequentialIndices(indices, vertexOffset, count) {
  for (let i = 0; i < count; i += 1) {
    indices.push(vertexOffset + i);
  }
}

function collectIndexedBuffer(indices, idxArray, vertexOffset) {
  for (const rawIndex of idxArray) {
    indices.push(vertexOffset + rawIndex);
  }
}

function appendPrimitiveIndices(prim, indices, vertexOffset, count) {
  const idxAccessor = prim.getIndices();
  const idxArray = idxAccessor === null ? null : idxAccessor.getArray();
  if (idxArray === null) {
    collectSequentialIndices(indices, vertexOffset, count);
    return;
  }
  collectIndexedBuffer(indices, idxArray, vertexOffset);
}

function appendPrimitiveVertices(posAccessor, scale, vertices) {
  const count = posAccessor.getCount();
  const vertex = [0, 0, 0];
  for (let i = 0; i < count; i += 1) {
    posAccessor.getElement(i, vertex);
    vertices.push(vertex[0] * scale[0], vertex[1] * scale[1], vertex[2] * scale[2]);
  }
  return count;
}

function extractMeshTriangles(mesh, scale) {
  const vertices = [];
  const indices = [];
  let vertexOffset = 0;

  for (const prim of mesh.listPrimitives()) {
    const posAccessor = prim.getAttribute("POSITION");
    if (posAccessor !== null) {
      const count = appendPrimitiveVertices(posAccessor, scale, vertices);
      appendPrimitiveIndices(prim, indices, vertexOffset, count);
      vertexOffset += count;
    }
  }

  return { vertices, indices };
}

function buildStaticObjectEntry(node, mesh, assetUrl, baseId, nextIndex) {
  const scale = node.getScale();
  const { vertices, indices } = extractMeshTriangles(mesh, scale);
  if (vertices.length < 9 || indices.length < 3) {
    return undefined;
  }
  const name = node.getName().trim();
  const suffix = name.length > 0 ? name : String(nextIndex);
  const translation = node.getTranslation();
  const rotation = node.getRotation();
  return {
    id: `${baseId}-${suffix}`,
    position: { x: translation[0], y: translation[1], z: translation[2] },
    rotation: { x: rotation[0], y: rotation[1], z: rotation[2], w: rotation[3] },
    collider: { shape: "trimesh", vertices, indices },
    visual: {
      shape: "glb",
      url: assetUrl,
      scale: { x: scale[0], y: scale[1], z: scale[2] },
    },
  };
}

function classifyDocNode(node, assetUrl, baseId, nextIndex) {
  const lowerName = node.getName().trim().toLowerCase();
  const extras = node.getExtras();

  if (isSpawnNode(lowerName, extras)) {
    const t = node.getTranslation();
    return { playerSpawn: { x: t[0], y: t[1], z: t[2] } };
  }

  const mesh = node.getMesh();
  if (mesh === null || !isColliderMeshNode(lowerName, extras)) {
    return {};
  }

  return { staticObject: buildStaticObjectEntry(node, mesh, assetUrl, baseId, nextIndex) };
}

function extractLevelEntriesFromDoc(doc, assetUrl, baseId) {
  const staticObjects = [];
  let playerSpawn;

  for (const node of doc.getRoot().listNodes()) {
    const result = classifyDocNode(node, assetUrl, baseId, staticObjects.length);
    if (result.playerSpawn !== undefined) {
      playerSpawn = result.playerSpawn;
    }
    if (result.staticObject !== undefined) {
      staticObjects.push(result.staticObject);
    }
  }

  return { staticObjects, playerSpawn };
}

async function optimizeFile(io, inputPath) {
  const relativePath = path.relative(RAW_DIR, inputPath);
  const posixRel = relativePath.split(path.sep).join("/");
  const assetUrl = `/assets/${posixRel}`;
  const baseId = posixRel.replace(/\.glb$/i, "").replace(/[^a-zA-Z0-9_-]/g, "-");
  const outputPath = path.join(OUT_DIR, relativePath);
  await mkdir(path.dirname(outputPath), { recursive: true });

  const doc = await io.read(inputPath);
  await doc.transform(dedup(), prune(), weld());
  const extracted = extractLevelEntriesFromDoc(doc, assetUrl, baseId);

  await doc.transform(
    meshopt({ encoder: MeshoptEncoder, level: "medium" }),
    textureCompress({ encoder: sharp, targetFormat: "webp" }),
  );
  await io.write(outputPath, doc);
  process.stdout.write(`assets:optimize: ${relativePath}\n`);
  return extracted;
}

async function main() {
  const files = await findGlbFiles(RAW_DIR);
  if (files.length === 0) {
    process.stdout.write("assets:optimize: 0 .glb files in assets/raw/ (skipped)\n");
    return;
  }

  await MeshoptEncoder.ready;
  const io = new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ "meshopt.encoder": MeshoptEncoder });

  const extractedResults = await Promise.all(files.map((inputPath) => optimizeFile(io, inputPath)));
  const staticObjects = extractedResults.flatMap((entry) => entry.staticObjects);
  const spawnResult = extractedResults.find((entry) => entry.playerSpawn !== undefined);

  const manifest = {
    version: 1,
    ...(spawnResult?.playerSpawn !== undefined ? { playerSpawn: spawnResult.playerSpawn } : {}),
    staticObjects,
  };
  await writeFile(MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
  process.stdout.write(
    `assets:optimize: optimized ${files.length} file(s), extracted ${staticObjects.length} collider(s)\n`,
  );
}

await main();
