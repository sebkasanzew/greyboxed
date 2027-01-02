import { readdirSync, statSync } from "node:fs";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { build } from "tsdown";
import { formatKb } from "./lib/package-runner.ts";
import { resolvePublishablePackages } from "./lib/packages.ts";

interface BuildSummary {
  readonly name: string;
  readonly version: string;
  readonly buildMs: number;
  readonly files: number;
  readonly totalBytes: number;
}

function measureDist(distDir: string): { files: number; totalBytes: number } {
  let files = 0;
  let totalBytes = 0;
  for (const entry of readdirSync(distDir, { withFileTypes: true })) {
    const fullPath = path.join(distDir, entry.name);
    if (entry.isFile()) {
      files += 1;
      totalBytes += statSync(fullPath).size;
    } else if (entry.isDirectory()) {
      const nested = measureDist(fullPath);
      files += nested.files;
      totalBytes += nested.totalBytes;
    }
  }
  return { files, totalBytes };
}

function escapeRegExp(value: string): string {
  return value.replaceAll(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`);
}

const repoRoot = path.resolve(import.meta.dirname, "..");
const jsonMode = process.argv.includes("--json");
const packages = resolvePublishablePackages(repoRoot);

const summaries: readonly BuildSummary[] = await Promise.all(
  packages.map(async (pkg) => {
    const startMs = performance.now();
    const externalPatterns = pkg.externalDeps.map(
      (dep) => new RegExp(`^${escapeRegExp(dep)}(/|$)`),
    );

    await build({
      cwd: pkg.dirPath,
      entry: { ...pkg.entries },
      format: "esm",
      dts: true,
      clean: true,
      fixedExtension: false,
      outDir: "dist",
      tsconfig: pkg.tsconfigPath,
      platform: "neutral",
      deps: {
        neverBundle: externalPatterns,
      },
      logLevel: jsonMode ? "silent" : "info",
      failOnWarn: true,
    });

    const buildMs = Math.round(performance.now() - startMs);
    const { files, totalBytes } = measureDist(path.join(pkg.dirPath, "dist"));
    return {
      name: pkg.name,
      version: pkg.version,
      buildMs,
      files,
      totalBytes,
    };
  }),
);

if (jsonMode) {
  process.stdout.write(`${JSON.stringify({ ok: true, packages: summaries }, null, 2)}\n`);
} else {
  const totalMs = summaries.reduce((sum, item) => sum + item.buildMs, 0);
  process.stdout.write(`packages:build: ${summaries.length} packages built in ${totalMs}ms\n`);
  for (const item of summaries) {
    process.stdout.write(
      `  ${item.name}@${item.version}  ${item.buildMs}ms  ${item.files} files  ${formatKb(item.totalBytes)}\n`,
    );
  }
}
