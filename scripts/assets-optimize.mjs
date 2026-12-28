import { mkdir } from "node:fs/promises";
import path from "node:path";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { dedup, meshopt, prune, textureCompress, weld } from "@gltf-transform/functions";
import { MeshoptEncoder } from "meshoptimizer";
import sharp from "sharp";
import { findGlbFiles } from "./lib/find-glb.mjs";

const RAW_DIR = path.resolve("assets/raw");
const OUT_DIR = path.resolve("packages/app/public/assets");

async function optimizeFile(io, inputPath) {
  const relativePath = path.relative(RAW_DIR, inputPath);
  const outputPath = path.join(OUT_DIR, relativePath);
  await mkdir(path.dirname(outputPath), { recursive: true });

  const doc = await io.read(inputPath);
  await doc.transform(
    dedup(),
    prune(),
    weld(),
    meshopt({ encoder: MeshoptEncoder, level: "medium" }),
    textureCompress({ encoder: sharp, targetFormat: "webp" }),
  );
  await io.write(outputPath, doc);
  process.stdout.write(`assets:optimize: ${relativePath}\n`);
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

  await Promise.all(files.map((inputPath) => optimizeFile(io, inputPath)));
  process.stdout.write(`assets:optimize: optimized ${files.length} file(s)\n`);
}

await main();
