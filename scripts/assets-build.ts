import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { normalizeGlbFile } from "./assets-normalize.ts";
import { type PreviewReceipt, previewGlbAsset, previewGlbAssets } from "./assets-preview.ts";
import {
  type AssetRole,
  type AssetSidecarMetadata,
  loadArtBible,
  parseSidecarMetadata,
} from "./lib/art-bible.ts";
import { findFilesByExtension } from "./lib/find-glb.ts";

const SRC_DIR = path.resolve("assets/src");
const RAW_DIR = path.resolve("assets/raw");

function runSculta(scultaPath: string, outPath: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const bin = path.resolve("node_modules/.bin/sculta-3d");
    const child = spawn(
      bin,
      ["eval", "--strict", "--scene", "--pivot", "base", "--out", outPath, scultaPath],
      { stdio: ["ignore", "pipe", "pipe"] },
    );
    let stderr = "";
    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString("utf8");
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`sculta-3d failed on ${scultaPath} (exit ${code}):\n${stderr}`));
      }
    });
  });
}

async function readOptionalSidecar(scultaPath: string): Promise<AssetSidecarMetadata | undefined> {
  const folderMeta = path.join(path.dirname(scultaPath), "meta.json");
  const namedMeta = scultaPath.replace(/\.sculta$/i, ".meta.json");
  const target = existsSync(folderMeta)
    ? folderMeta
    : existsSync(namedMeta)
      ? namedMeta
      : undefined;
  if (!target) return undefined;
  return parseSidecarMetadata(await readFile(target, "utf8"));
}

function resolveRawOutput(posixRel: string): { readonly role: AssetRole; readonly outRel: string } {
  const role: AssetRole = posixRel.startsWith("levels/") ? "level" : "prop";
  const segments = posixRel.split("/");
  if (segments.length >= 3) {
    return { role, outRel: posixRel.replace(/\.sculta$/i, ".glb") };
  }
  const stem = path.basename(posixRel, ".sculta");
  const roleFolder = role === "level" ? "levels" : "props";
  return { role, outRel: `${roleFolder}/${stem}/${stem}.glb` };
}

function logPreviewReceipt(receipt: PreviewReceipt): void {
  process.stdout.write(
    `assets:preview: ${receipt.previewPng} (coverage=${(receipt.nonBlankPixelCoverage * 100).toFixed(1)}%)\n`,
  );
}

async function renderAndLogPreview(outputPath: string): Promise<void> {
  logPreviewReceipt(await previewGlbAsset(outputPath));
}

async function previewAndLogBatch(outputPaths: readonly string[]): Promise<void> {
  const receipts = await previewGlbAssets(outputPaths);
  for (const receipt of receipts) {
    logPreviewReceipt(receipt);
  }
}

export async function buildScultaAsset(scultaPath: string, skipPreview = false): Promise<string> {
  const posixRel = path.relative(SRC_DIR, scultaPath).split(path.sep).join("/");
  const { role, outRel } = resolveRawOutput(posixRel);
  const outputPath = path.join(RAW_DIR, outRel);

  const tmpDir = await mkdtemp(path.join(os.tmpdir(), "greyboxed-sculta-"));
  const tmpGlb = path.join(tmpDir, "raw.glb");
  try {
    await runSculta(scultaPath, tmpGlb);
    const metadata = await readOptionalSidecar(scultaPath);
    const artBible = await loadArtBible();
    const result = await normalizeGlbFile({
      inputPath: tmpGlb,
      outputPath,
      role,
      ...(metadata !== undefined ? { metadata } : {}),
      artBible,
    });
    process.stdout.write(
      `assets:build: ${posixRel} -> assets/raw/${outRel} (visualTris=${result.visualTriangles}, colliderTris=${result.colliderTriangles}, lods=${result.lodPaths.length})\n`,
    );
    if (!skipPreview) {
      await renderAndLogPreview(outputPath);
    }
    return outputPath;
  } finally {
    await rm(tmpDir, { recursive: true, force: true });
  }
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const skipPreview = args.includes("--no-preview");
  const filterArg = args.find((arg) => !arg.startsWith("-"));
  const allSources = await findFilesByExtension(SRC_DIR, ".sculta");
  const targets = filterArg ? allSources.filter((file) => file.includes(filterArg)) : allSources;

  if (targets.length === 0) {
    process.stdout.write("assets:build: 0 .sculta files matched in assets/src/ (skipped)\n");
    return;
  }

  const outputPaths = await Promise.all(
    targets.map((scultaPath) => buildScultaAsset(scultaPath, true)),
  );
  if (!skipPreview) {
    await previewAndLogBatch(outputPaths);
  }
}

const isEntrypoint =
  process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isEntrypoint) {
  await main();
}
