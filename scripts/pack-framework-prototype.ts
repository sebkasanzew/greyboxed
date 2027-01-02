import { spawn } from "node:child_process";
import { cp, mkdir, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildPublishPackageJson,
  type PublishPackageVersions,
  rewriteDeclarationTree,
} from "./lib/framework-pack-manifest.ts";

import { isRecord } from "./lib/json-guards.ts";

interface PackReport {
  readonly tarballPath: string;
  readonly tarballBytes: number;
  readonly unpackedBytes: number;
  readonly fileCount: number;
  readonly rewrittenDtsFiles: number;
}

function runCommand(command: string, args: readonly string[], cwd: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk: Buffer) => {
      stdout += chunk.toString("utf8");
    });
    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString("utf8");
    });
    child.on("close", (code) => {
      if (code === 0) {
        resolve(stdout);
      } else {
        reject(
          new Error(`${command} ${args.join(" ")} failed (${String(code)}):\n${stderr}${stdout}`),
        );
      }
    });
  });
}

async function readJsonRecord(filePath: string): Promise<Record<string, unknown>> {
  const parsed: unknown = JSON.parse(await readFile(filePath, "utf8"));
  if (!isRecord(parsed)) {
    throw new Error(`Expected JSON object in ${filePath}`);
  }
  return parsed;
}

function readDepVersion(pkg: Record<string, unknown>, section: string, name: string): string {
  const rawSection = pkg[section];
  const value = isRecord(rawSection) ? rawSection[name] : undefined;
  if (typeof value !== "string" || value.length === 0) {
    throw new Error(`Missing "${name}" in "${section}"`);
  }
  return value;
}

async function resolveVersions(repoRoot: string): Promise<PublishPackageVersions> {
  const [frameworkPkg, contractsPkg, simPkg, renderPkg] = await Promise.all([
    readJsonRecord(path.join(repoRoot, "packages/greyboxed/package.json")),
    readJsonRecord(path.join(repoRoot, "packages/contracts/package.json")),
    readJsonRecord(path.join(repoRoot, "packages/sim/package.json")),
    readJsonRecord(path.join(repoRoot, "packages/render-three/package.json")),
  ]);
  const version = frameworkPkg["version"];
  if (typeof version !== "string") {
    throw new Error("Missing version in packages/greyboxed/package.json");
  }
  return {
    version,
    zod: readDepVersion(contractsPkg, "dependencies", "zod"),
    rapier: readDepVersion(simPkg, "dependencies", "@dimforge/rapier3d-deterministic-compat"),
    statsGl: readDepVersion(renderPkg, "dependencies", "stats-gl"),
    three: readDepVersion(renderPkg, "dependencies", "three"),
    typesThree: readDepVersion(renderPkg, "devDependencies", "@types/three"),
    viteRange: ">=6.0.0",
  };
}

async function measureDirectory(dir: string): Promise<{ bytes: number; files: number }> {
  const entries = await readdir(dir, { withFileTypes: true });
  const results = await Promise.all(
    entries.map(async (entry) => {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        return measureDirectory(fullPath);
      }
      return { bytes: (await stat(fullPath)).size, files: 1 };
    }),
  );
  return results.reduce(
    (acc, item) => ({ bytes: acc.bytes + item.bytes, files: acc.files + item.files }),
    { bytes: 0, files: 0 },
  );
}

async function verifyBuiltIsolation(distDir: string): Promise<void> {
  const contractsJs = await readFile(path.join(distDir, "contracts.js"), "utf8");
  if (/from\s+["']three/.test(contractsJs) || /rapier3d-deterministic/.test(contractsJs)) {
    throw new Error("Boundary violation: dist/contracts.js imports three or Rapier.");
  }
  const simJs = await readFile(path.join(distDir, "sim.js"), "utf8");
  if (/from\s+["']three/.test(simJs)) {
    throw new Error("Boundary violation: dist/sim.js imports three.");
  }
}

async function emitDeclarations(repoRoot: string, stageDir: string): Promise<number> {
  const typesDir = path.join(stageDir, "types");
  const tsconfigPath = path.join(stageDir, "tsconfig.emit.json");
  const tsconfig = {
    extends: path.join(repoRoot, "tsconfig.base.json"),
    compilerOptions: {
      lib: ["ES2023", "ES2026.TypedArrays", "DOM", "DOM.Iterable"],
      types: [],
      rootDir: path.join(repoRoot, "packages"),
      outDir: typesDir,
      noEmit: false,
      declaration: true,
      emitDeclarationOnly: true,
    },
    include: [
      path.join(repoRoot, "packages/contracts/src/**/*.ts"),
      path.join(repoRoot, "packages/contracts/testing/**/*.ts"),
      path.join(repoRoot, "packages/sim/src/**/*.ts"),
      path.join(repoRoot, "packages/render-three/src/**/*.ts"),
      path.join(repoRoot, "packages/greyboxed/src/**/*.ts"),
    ],
  };
  await writeFile(tsconfigPath, JSON.stringify(tsconfig, null, 2), "utf8");
  await runCommand("pnpm", ["exec", "tsc", "-p", tsconfigPath], repoRoot);
  await rm(tsconfigPath, { force: true });
  return rewriteDeclarationTree(typesDir, typesDir);
}

export async function packFrameworkPrototype(outDir: string): Promise<PackReport> {
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const absOutDir = path.resolve(outDir);
  const stageDir = path.join(absOutDir, "stage");

  await rm(stageDir, { recursive: true, force: true });
  await mkdir(stageDir, { recursive: true });

  await runCommand("pnpm", ["--filter", "@greyboxed/framework", "exec", "vite", "build"], repoRoot);
  const builtDist = path.join(repoRoot, "packages/greyboxed/dist");
  await cp(builtDist, path.join(stageDir, "dist"), { recursive: true });
  await verifyBuiltIsolation(path.join(stageDir, "dist"));

  const rewrittenDtsFiles = await emitDeclarations(repoRoot, stageDir);
  const versions = await resolveVersions(repoRoot);
  const publishPkg = buildPublishPackageJson(versions);
  const pkgJsonText = `${JSON.stringify(publishPkg, null, 2)}\n`;
  if (pkgJsonText.includes("workspace:")) {
    throw new Error("Packed package.json must not contain workspace: references.");
  }
  await writeFile(path.join(stageDir, "package.json"), pkgJsonText, "utf8");

  const { bytes: unpackedBytes, files: fileCount } = await measureDirectory(stageDir);
  await runCommand("pnpm", ["pack", "--pack-destination", absOutDir], stageDir);
  const tarballPath = path.join(absOutDir, `greyboxed-${versions.version}.tgz`);
  const tarballBytes = (await stat(tarballPath)).size;

  await rm(stageDir, { recursive: true, force: true });
  return { tarballPath, tarballBytes, unpackedBytes, fileCount, rewrittenDtsFiles };
}

function parseOutDir(argv: readonly string[]): string {
  const idx = argv.indexOf("--out");
  if (idx !== -1 && argv[idx + 1] !== undefined) {
    return argv[idx + 1] ?? "dist-pack";
  }
  return "/tmp/greyboxed-ws1-pack";
}

if (
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const report = await packFrameworkPrototype(parseOutDir(process.argv.slice(2)));
  process.stdout.write(
    `${JSON.stringify(
      {
        tarballPath: report.tarballPath,
        tarballKb: Number((report.tarballBytes / 1024).toFixed(1)),
        unpackedKb: Number((report.unpackedBytes / 1024).toFixed(1)),
        fileCount: report.fileCount,
        rewrittenDtsFiles: report.rewrittenDtsFiles,
      },
      null,
      2,
    )}\n`,
  );
}
