import { mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { type Document, NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { dedup, flatten, join, prune, simplify, weld } from "@gltf-transform/functions";
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from "meshoptimizer";
import {
  type ArtBible,
  type AssetRole,
  type AssetSidecarMetadata,
  type ColliderMode,
  defaultColliderModeForRole,
  getLodBudget,
  loadArtBible,
  lodFilePath,
} from "./lib/art-bible.ts";
import { injectSpawns, synthesizeCollider } from "./lib/collider-synthesis.ts";
import {
  computeVisualBounds,
  inspectDocument,
  isColliderNode,
  isSpawnNode,
} from "./lib/gltf-geometry.ts";

export interface NormalizeOptions {
  readonly inputPath: string;
  readonly outputPath: string;
  readonly role: AssetRole;
  readonly metadata?: AssetSidecarMetadata;
  readonly artBible?: ArtBible;
}

export interface NormalizeResult {
  readonly outputPath: string;
  readonly lodPaths: readonly string[];
  readonly visualTriangles: number;
  readonly colliderTriangles: number;
}

async function createIo(): Promise<NodeIO> {
  await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready]);
  return new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
    "meshopt.decoder": MeshoptDecoder,
    "meshopt.encoder": MeshoptEncoder,
  });
}

function computeUniformScale(
  size: { readonly x: number; readonly y: number; readonly z: number },
  metadata?: AssetSidecarMetadata,
): number {
  const candidates: readonly [number | undefined, number][] = [
    [metadata?.targetHeightMeters, size.y],
    [metadata?.targetWidthMeters, size.x],
    [metadata?.targetDepthMeters, size.z],
  ];
  for (const [target, actual] of candidates) {
    if (target !== undefined && actual > 1e-6) return target / actual;
  }
  return 1;
}

function normalizeSceneTransform(doc: Document, metadata?: AssetSidecarMetadata): void {
  const initialBounds = computeVisualBounds(doc);
  const scene = doc.getRoot().getDefaultScene() ?? doc.getRoot().listScenes()[0];
  if (initialBounds === null || !scene) return;

  const scale = computeUniformScale(initialBounds.size, metadata);
  const wrapper = doc.createNode("normalized_root");
  wrapper.setTranslation([
    -initialBounds.center.x * scale,
    -initialBounds.min.y * scale,
    -initialBounds.center.z * scale,
  ]);
  wrapper.setScale([scale, scale, scale]);

  for (const child of scene.listChildren()) {
    scene.removeChild(child);
    wrapper.addChild(child);
  }
  scene.addChild(wrapper);
}

async function decimateIfNeeded(doc: Document, maxTriangles: number): Promise<void> {
  const metrics = inspectDocument(doc);
  if (metrics.visualTriangles <= maxTriangles || metrics.visualTriangles === 0) return;
  const ratio = Math.max(0.05, Math.min(1, maxTriangles / metrics.visualTriangles));
  await doc.transform(weld(), simplify({ simplifier: MeshoptSimplifier, ratio, error: 0.02 }));
}

async function buildLodVariant(
  io: NodeIO,
  lod0Path: string,
  role: AssetRole,
  lod: "lod1" | "lod2",
  bible: ArtBible,
): Promise<string> {
  const lodDoc = await io.read(lod0Path);
  for (const node of lodDoc.getRoot().listNodes()) {
    if (isColliderNode(node) || isSpawnNode(node)) node.dispose();
  }
  const lodBudget = getLodBudget(bible, role, lod);
  await lodDoc.transform(flatten(), join());
  await decimateIfNeeded(lodDoc, lodBudget.maxTriangles);
  await lodDoc.transform(dedup(), prune());
  const outLod = lodFilePath(lod0Path, lod);
  await io.write(outLod, lodDoc);
  return outLod;
}

export async function normalizeGlbFile(options: NormalizeOptions): Promise<NormalizeResult> {
  const bible = options.artBible ?? (await loadArtBible());
  const io = await createIo();
  const doc = await io.read(options.inputPath);

  normalizeSceneTransform(doc, options.metadata);
  await decimateIfNeeded(doc, getLodBudget(bible, options.role, "lod0").maxTriangles);

  const colliderMode = options.metadata?.colliderMode ?? defaultColliderModeForRole(options.role);
  await synthesizeCollider(doc, colliderMode, bible.budgets[options.role].maxColliderTriangles, io);
  await doc.transform(dedup(), prune({ keepLeaves: true }));
  injectSpawns(doc, options.metadata);

  await mkdir(path.dirname(options.outputPath), { recursive: true });
  await io.write(options.outputPath, doc);
  const lod0Metrics = inspectDocument(doc);

  const lodPaths = await Promise.all(
    (options.metadata?.lods ?? []).map((lod) =>
      buildLodVariant(io, options.outputPath, options.role, lod, bible),
    ),
  );

  return {
    outputPath: options.outputPath,
    lodPaths,
    visualTriangles: lod0Metrics.visualTriangles,
    colliderTriangles: lod0Metrics.colliderTriangles,
  };
}

function readFlagValue(argv: readonly string[], flag: string): string | undefined {
  const index = argv.indexOf(flag);
  return index >= 0 ? argv[index + 1] : undefined;
}

function parseColliderArg(val: string | undefined): ColliderMode | undefined {
  return val === "box" || val === "trimesh" || val === "preserve" || val === "none"
    ? val
    : undefined;
}

function parseLodsArg(val: string | undefined): readonly ("lod1" | "lod2")[] | undefined {
  const lods = val
    ?.split(",")
    .filter((item): item is "lod1" | "lod2" => item === "lod1" || item === "lod2");
  return lods && lods.length > 0 ? lods : undefined;
}

function parseCliArgs(argv: readonly string[]): NormalizeOptions {
  const input = argv[0];
  if (!input) {
    throw new Error(
      "Usage: assets:normalize <input.glb> --out <output.glb> [--role prop|level] [--height N] [--collider box|trimesh|preserve|none] [--lods lod1,lod2]",
    );
  }
  const outputPath = readFlagValue(argv, "--out") ?? input;
  const role: AssetRole = readFlagValue(argv, "--role") === "level" ? "level" : "prop";
  const heightArg = readFlagValue(argv, "--height");
  const colliderMode = parseColliderArg(readFlagValue(argv, "--collider"));
  const lods = parseLodsArg(readFlagValue(argv, "--lods"));
  const metadata: AssetSidecarMetadata = {
    ...(heightArg !== undefined ? { targetHeightMeters: Number(heightArg) } : {}),
    ...(colliderMode ? { colliderMode } : {}),
    ...(lods ? { lods } : {}),
  };
  return { inputPath: path.resolve(input), outputPath: path.resolve(outputPath), role, metadata };
}

const isEntrypoint =
  process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isEntrypoint) {
  const options = parseCliArgs(process.argv.slice(2));
  const result = await normalizeGlbFile(options);
  process.stdout.write(
    `assets:normalize: ${path.relative(process.cwd(), result.outputPath)} (visualTris=${result.visualTriangles}, colliderTris=${result.colliderTriangles}, lods=${result.lodPaths.length})\n`,
  );
}
