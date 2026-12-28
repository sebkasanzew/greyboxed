import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { validateBytes } from "gltf-validator";
import { MeshoptDecoder } from "meshoptimizer";
import { sha256Hex } from "./assets-preview.ts";
import { type ArtBible, getLodBudget, loadArtBible, parseAssetPathInfo } from "./lib/art-bible.ts";
import { findGlbFiles } from "./lib/find-glb.ts";
import { inspectDocument } from "./lib/gltf-geometry.ts";
import { isRecord, parseJsonUnknown, readRecord, readString } from "./lib/json-guards.ts";

const ASSETS_DIR = path.resolve("packages/app/public/assets");
const RAW_DIR = path.resolve("assets/raw");

interface ManifestLookup {
  readonly levelUrls: ReadonlySet<string>;
  readonly propIdsWithCollider: ReadonlySet<string>;
}

async function readOptionalJson(filePath: string): Promise<unknown> {
  if (!existsSync(filePath)) return undefined;
  return parseJsonUnknown(await readFile(filePath, "utf8"));
}

function extractLevelUrls(levelManifest: unknown): ReadonlySet<string> {
  const urls = new Set<string>();
  if (!isRecord(levelManifest) || !Array.isArray(levelManifest["staticObjects"])) return urls;
  for (const obj of levelManifest["staticObjects"]) {
    const visual = isRecord(obj) ? readRecord(obj, "visual") : undefined;
    const url = visual ? readString(visual, "url") : undefined;
    if (url) urls.add(url);
  }
  return urls;
}

function extractPropColliderIds(propManifest: unknown): ReadonlySet<string> {
  const ids = new Set<string>();
  const propsRec = isRecord(propManifest) ? readRecord(propManifest, "props") : undefined;
  for (const [id, entry] of Object.entries(propsRec ?? {})) {
    if (isRecord(entry) && entry["collider"] !== undefined) ids.add(id);
  }
  return ids;
}

async function loadManifestLookup(assetsDir: string): Promise<ManifestLookup> {
  const [levelManifest, propManifest] = await Promise.all([
    readOptionalJson(path.join(assetsDir, "colliders.manifest.json")),
    readOptionalJson(path.join(assetsDir, "props.manifest.json")),
  ]);
  return {
    levelUrls: extractLevelUrls(levelManifest),
    propIdsWithCollider: extractPropColliderIds(propManifest),
  };
}

function checkColliderManifestPresence(
  info: ReturnType<typeof parseAssetPathInfo>,
  bible: ArtBible,
  manifests: ManifestLookup,
): string | undefined {
  if (!info.isLod0 || !bible.requireCollider) return undefined;
  const assetUrl = `/assets/${info.relativePosix}`;
  const hasCollider =
    info.role === "level"
      ? manifests.levelUrls.has(assetUrl)
      : manifests.propIdsWithCollider.has(info.assetId);
  return hasCollider
    ? undefined
    : `[collider:missing] No extracted collider entry found in manifest for ${info.relativePosix}`;
}

function checkArtBibleBudgets(
  doc: Awaited<ReturnType<NodeIO["readBinary"]>>,
  relativePath: string,
  bible: ArtBible,
  manifests: ManifestLookup,
): string[] {
  const errors: string[] = [];
  const info = parseAssetPathInfo(relativePath);
  const metrics = inspectDocument(doc);
  const roleBudget = bible.budgets[info.role];
  const lodBudget = getLodBudget(bible, info.role, info.lod);

  if (metrics.visualTriangles > lodBudget.maxTriangles) {
    errors.push(
      `[budget:triangles] ${metrics.visualTriangles} exceeds ${info.role}.${info.lod} max ${lodBudget.maxTriangles}`,
    );
  }
  if (metrics.visualDrawCalls > lodBudget.maxDrawCalls) {
    errors.push(
      `[budget:drawCalls] ${metrics.visualDrawCalls} exceeds ${info.role}.${info.lod} max ${lodBudget.maxDrawCalls}`,
    );
  }
  if (metrics.maxTextureSize > roleBudget.maxTextureSize) {
    errors.push(
      `[budget:textureSize] ${metrics.maxTextureSize}px exceeds ${info.role} max ${roleBudget.maxTextureSize}px`,
    );
  }
  if (metrics.colliderNodes.length > 0) {
    errors.push(
      `[published:colliderNotStripped] Published asset still contains collider node(s): ${metrics.colliderNodes.join(", ")}`,
    );
  }
  if (metrics.bounds !== null && Math.abs(metrics.bounds.min.y) > bible.pivotMinYToleranceMeters) {
    errors.push(
      `[pivot:minY] minY=${metrics.bounds.min.y.toFixed(4)}m exceeds tolerance ±${bible.pivotMinYToleranceMeters}m`,
    );
  }
  const missingCollider = checkColliderManifestPresence(info, bible, manifests);
  if (missingCollider) errors.push(missingCollider);
  return errors;
}

async function validateSingleAsset(
  filePath: string,
  assetsDir: string,
  io: NodeIO,
  bible: ArtBible,
  manifests: ManifestLookup,
): Promise<readonly string[]> {
  const bytes = new Uint8Array(await readFile(filePath));
  const report = await validateBytes(bytes);
  const errors: string[] = [];
  if (report.issues.numErrors > 0 || report.issues.numWarnings > 0) {
    for (const msg of report.issues.messages.filter((item) => item.severity <= 1)) {
      errors.push(`[gltf-validator:${msg.code}] ${msg.message} (${msg.pointer ?? "/"})`);
    }
  }
  const doc = await io.readBinary(bytes);
  errors.push(...checkArtBibleBudgets(doc, path.relative(assetsDir, filePath), bible, manifests));
  return errors;
}

async function validateRawPreviews(rawDir: string): Promise<readonly string[]> {
  const rawFiles = await findGlbFiles(rawDir);
  const lod0Files = rawFiles.filter(
    (file) => parseAssetPathInfo(path.relative(rawDir, file)).isLod0,
  );
  const checks = await Promise.all(
    lod0Files.map(async (glbPath): Promise<string[]> => {
      const rel = path.relative(rawDir, glbPath);
      const dir = path.dirname(glbPath);
      const pngPath = path.join(dir, "preview.png");
      const receiptPath = path.join(dir, "preview.receipt.json");
      const errs: string[] = [];
      if (!existsSync(pngPath)) {
        errs.push(
          `[preview:missing] ${rel}: missing sibling preview.png (run pnpm assets:preview assets/raw/${rel})`,
        );
      }
      const receipt = await readOptionalJson(receiptPath);
      if (!isRecord(receipt)) {
        errs.push(`[preview:missingReceipt] ${rel}: missing sibling preview.receipt.json`);
        return errs;
      }
      const actualHash = sha256Hex(await readFile(glbPath));
      if (readString(receipt, "sourceSha256") !== actualHash) {
        errs.push(
          `[preview:stale] ${rel}: preview.receipt.json hash out of sync (re-run pnpm assets:preview assets/raw/${rel})`,
        );
      }
      return errs;
    }),
  );
  return checks.flat();
}

export async function validatePublishedAssets(
  assetsDir = ASSETS_DIR,
  artBible?: ArtBible,
  rawDir?: string,
): Promise<boolean> {
  const files = await findGlbFiles(assetsDir);
  if (files.length === 0) {
    process.stdout.write("assets:validate: 0 .glb files in packages/app/public/assets/ (ok)\n");
    return true;
  }

  await MeshoptDecoder.ready;
  const io = new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ "meshopt.decoder": MeshoptDecoder });
  const bible = artBible ?? (await loadArtBible());
  const manifests = await loadManifestLookup(assetsDir);

  const [results, previewErrors] = await Promise.all([
    Promise.all(
      files.map(async (filePath) => ({
        filePath,
        errors: await validateSingleAsset(filePath, assetsDir, io, bible, manifests),
      })),
    ),
    rawDir !== undefined ? validateRawPreviews(rawDir) : Promise.resolve([]),
  ]);

  let allOk = true;
  for (const { filePath, errors } of results) {
    if (errors.length > 0) {
      allOk = false;
      process.stderr.write(`assets:validate: FAIL ${path.relative(assetsDir, filePath)}\n`);
      for (const err of errors) process.stderr.write(`  ${err}\n`);
    }
  }
  if (previewErrors.length > 0) {
    allOk = false;
    for (const err of previewErrors) process.stderr.write(`assets:validate: FAIL ${err}\n`);
  }

  if (allOk) process.stdout.write(`assets:validate: validated ${files.length} file(s) (ok)\n`);
  return allOk;
}

const isEntrypoint =
  process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isEntrypoint) {
  const ok = await validatePublishedAssets(ASSETS_DIR, undefined, RAW_DIR);
  if (!ok) process.exitCode = 1;
}
