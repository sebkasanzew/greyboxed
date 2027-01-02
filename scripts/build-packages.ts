import { mkdir, rm } from "node:fs/promises";
import path from "node:path";
import { packCreateGreyboxed, packFrameworkPrototype } from "./pack-framework-prototype.ts";

const repoRoot = path.resolve(import.meta.dirname, "..");
const jsonMode = process.argv.includes("--json");
const outDir = path.join(repoRoot, "dist-pack");

await rm(outDir, { recursive: true, force: true });
await mkdir(outDir, { recursive: true });

try {
  const startedAt = performance.now();
  const framework = await packFrameworkPrototype(outDir);
  const create = await packCreateGreyboxed(outDir);
  const totalMs = Math.round(performance.now() - startedAt);
  const summary = {
    ok: true,
    totalMs,
    packages: [
      {
        name: "@sebkas/greyboxed",
        tarballKb: Number((framework.tarballBytes / 1024).toFixed(1)),
        unpackedKb: Number((framework.unpackedBytes / 1024).toFixed(1)),
        fileCount: framework.fileCount,
        rewrittenDtsFiles: framework.rewrittenDtsFiles,
      },
      {
        name: "@sebkas/create-greyboxed",
        tarballKb: Number((create.tarballBytes / 1024).toFixed(1)),
        unpackedKb: Number((create.unpackedBytes / 1024).toFixed(1)),
        fileCount: create.fileCount,
        rewrittenDtsFiles: create.rewrittenDtsFiles,
      },
    ],
  };

  if (jsonMode) {
    process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
  } else {
    process.stdout.write(`packages:build: 2 packages built in ${totalMs}ms\n`);
    for (const pkg of summary.packages) {
      process.stdout.write(
        `  ${pkg.name}  tarball=${pkg.tarballKb} KB  unpacked=${pkg.unpackedKb} KB  ${pkg.fileCount} files\n`,
      );
    }
  }
} finally {
  await rm(outDir, { recursive: true, force: true });
}
