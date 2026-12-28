import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { normalizeGlbFile } from "./assets-normalize.ts";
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
      {
        stdio: ["ignore", "pipe", "pipe"],
      },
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
  const metaPath = scultaPath.replace(/\.sculta$/i, ".meta.json");
  if (!existsSync(metaPath)) return undefined;
  return parseSidecarMetadata(await readFile(metaPath, "utf8"));
}

function inferRole(relativePosix: string): AssetRole {
  return relativePosix.startsWith("levels/") ? "level" : "prop";
}

export async function buildScultaAsset(scultaPath: string): Promise<void> {
  const relative = path.relative(SRC_DIR, scultaPath);
  const posixRel = relative.split(path.sep).join("/");
  const role = inferRole(posixRel);
  const outRel = posixRel.replace(/\.sculta$/i, ".glb");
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
  } finally {
    await rm(tmpDir, { recursive: true, force: true });
  }
}

async function main(): Promise<void> {
  const filterArg = process.argv[2];
  const allSources = await findFilesByExtension(SRC_DIR, ".sculta");
  const targets = filterArg ? allSources.filter((file) => file.includes(filterArg)) : allSources;

  if (targets.length === 0) {
    process.stdout.write("assets:build: 0 .sculta files matched in assets/src/ (skipped)\n");
    return;
  }

  await Promise.all(targets.map((scultaPath) => buildScultaAsset(scultaPath)));
}

const isEntrypoint =
  process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isEntrypoint) {
  await main();
}
