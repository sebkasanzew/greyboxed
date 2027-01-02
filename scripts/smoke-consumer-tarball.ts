import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { isRecord, parseJsonUnknown } from "./lib/json-guards.ts";
import { formatKb, packPackageTarball, runExec } from "./lib/package-runner.ts";
import { findWorkspaceProtocolRefs, resolvePublishablePackages } from "./lib/packages.ts";

interface SmokePackageMetric {
  readonly name: string;
  readonly version: string;
  readonly tarballKb: number;
  readonly unpackedKb: number;
}

function readInstalledVersion(pkgJsonPath: string): string {
  const parsed = parseJsonUnknown(readFileSync(pkgJsonPath, "utf8"));
  if (!isRecord(parsed) || typeof parsed["version"] !== "string") {
    throw new Error(`Missing version in ${pkgJsonPath}`);
  }
  return parsed["version"];
}

function writeConsumerFixtures(
  consumerDir: string,
  tarballs: Readonly<Record<string, string>>,
  versions: { readonly typescript: string; readonly vite: string; readonly vitest: string },
): void {
  const dependencies: Record<string, string> = {};
  const overrides: Record<string, string> = {};
  for (const [name, tarballPath] of Object.entries(tarballs)) {
    const fileSpec = `file:${tarballPath}`;
    dependencies[name] = fileSpec;
    overrides[name] = fileSpec;
  }

  writeFileSync(
    path.join(consumerDir, "package.json"),
    JSON.stringify(
      {
        name: "greyboxed-consumer-smoke",
        private: true,
        type: "module",
        dependencies,
        overrides,
        devDependencies: {
          typescript: versions.typescript,
          vite: versions.vite,
          vitest: versions.vitest,
        },
      },
      null,
      2,
    ),
  );

  writeFileSync(
    path.join(consumerDir, "tsconfig.json"),
    JSON.stringify(
      {
        compilerOptions: {
          target: "ES2023",
          module: "ESNext",
          moduleResolution: "Bundler",
          lib: ["ES2023", "ES2026.TypedArrays", "DOM", "DOM.Iterable"],
          strict: true,
          noUncheckedIndexedAccess: true,
          exactOptionalPropertyTypes: true,
          noEmit: true,
          skipLibCheck: true,
          verbatimModuleSyntax: true,
          erasableSyntaxOnly: true,
        },
        include: ["src/**/*.ts"],
      },
      null,
      2,
    ),
  );

  mkdirSync(path.join(consumerDir, "src"), { recursive: true });
  writeFileSync(
    path.join(consumerDir, "index.html"),
    '<!doctype html><html><body><script type="module" src="/src/browser-entry.ts"></script></body></html>\n',
  );

  writeFileSync(
    path.join(consumerDir, "src/sim-check.mjs"),
    [
      'import { DEFAULT_LEVEL_CONFIG, DEFAULT_TICK_RATE, seed, tick } from "@greyboxed/contracts";',
      'import { ReplayRecorder, SimulationWorld, createInputFrame, hashSnapshot, runReplay } from "@greyboxed/sim";',
      "const world = await SimulationWorld.create({ seed: seed(42) });",
      "const recorder = new ReplayRecorder({",
      "  seed: seed(42),",
      "  levelId: DEFAULT_LEVEL_CONFIG.id,",
      "  tickRate: DEFAULT_TICK_RATE,",
      "  physicsRuntime: world.physicsRuntime,",
      "});",
      'let expected = "";',
      "try {",
      "  for (let i = 0; i < 60; i += 1) {",
      "    const frame = createInputFrame(tick(i), {",
      "      moveX: i % 20 < 10 ? 0.5 : -0.5,",
      "      moveZ: -1,",
      "      lookYaw: 0,",
      "      lookPitch: 0,",
      "      jump: i === 10,",
      "      reset: false,",
      "    });",
      "    recorder.record(frame);",
      "    world.step(frame);",
      "  }",
      "  expected = hashSnapshot(world.getSnapshot());",
      "} finally {",
      "  world.dispose();",
      "}",
      "const replayed = await runReplay(recorder.build());",
      "const actual = hashSnapshot(replayed);",
      "if (expected !== actual) {",
      "  throw new Error(`Replay hash mismatch: ${expected} !== ${actual}`);",
      "}",
      "process.stdout.write(`sim-smoke: 60 ticks ok hash=${actual}\\n`);",
    ].join("\n"),
  );

  writeFileSync(
    path.join(consumerDir, "src/browser-entry.ts"),
    [
      'import { DEFAULT_GAME_CONFIG, DEFAULT_LEVEL_CONFIG, seed } from "@greyboxed/contracts";',
      'import { NullRenderView } from "@greyboxed/contracts/testing";',
      'import { SimulationWorld } from "@greyboxed/sim";',
      'import { ThreeSceneView, createThreeView } from "@greyboxed/render-three";',
      "export const smokeExports = {",
      "  DEFAULT_GAME_CONFIG,",
      "  DEFAULT_LEVEL_CONFIG,",
      "  NullRenderView,",
      "  SimulationWorld,",
      "  ThreeSceneView,",
      "  createThreeView,",
      "  seed: seed(1),",
      "};",
    ].join("\n"),
  );
}

const repoRoot = path.resolve(import.meta.dirname, "..");
const jsonMode = process.argv.includes("--json");
const totalStart = performance.now();
const packages = resolvePublishablePackages(repoRoot);
const tempRoot = mkdtempSync(path.join(os.tmpdir(), "greyboxed-ws4-smoke-"));
const tarballDir = path.join(tempRoot, "tarballs");
const consumerDir = path.join(tempRoot, "consumer");
mkdirSync(tarballDir, { recursive: true });
mkdirSync(consumerDir, { recursive: true });

try {
  const packedList = await Promise.all(
    packages.map((pkg) => packPackageTarball(repoRoot, pkg, tarballDir)),
  );
  const tarballs: Record<string, string> = {};
  const metrics: SmokePackageMetric[] = packedList.map((packed) => {
    tarballs[packed.pkg.name] = packed.tarballPath;
    return {
      name: packed.pkg.name,
      version: packed.pkg.version,
      tarballKb: Number((packed.tarballBytes / 1024).toFixed(2)),
      unpackedKb: Number((packed.unpackedBytes / 1024).toFixed(2)),
    };
  });

  const versions = {
    typescript: readInstalledVersion(path.join(repoRoot, "node_modules/typescript/package.json")),
    vite: readInstalledVersion(path.join(repoRoot, "packages/app/node_modules/vite/package.json")),
    vitest: readInstalledVersion(path.join(repoRoot, "node_modules/vitest/package.json")),
  };
  writeConsumerFixtures(consumerDir, tarballs, versions);

  const installRes = await runExec("npm", ["install", "--no-audit", "--no-fund"], {
    cwd: consumerDir,
  });
  if (installRes.code !== 0) {
    throw new Error(`Consumer npm install failed:\n${installRes.stdout}\n${installRes.stderr}`);
  }

  for (const pkg of packages) {
    const installedManifestPath = path.join(consumerDir, "node_modules", pkg.name, "package.json");
    const parsed = parseJsonUnknown(readFileSync(installedManifestPath, "utf8"));
    if (!isRecord(parsed)) {
      throw new Error(`Invalid installed manifest at ${installedManifestPath}`);
    }
    const workspaceRefs = findWorkspaceProtocolRefs(parsed);
    if (workspaceRefs.length > 0) {
      throw new Error(
        `Installed ${pkg.name} still has workspace refs: ${workspaceRefs.join(", ")}`,
      );
    }
  }

  const tscRes = await runExec(path.join(consumerDir, "node_modules/.bin/tsc"), ["--noEmit"], {
    cwd: consumerDir,
  });
  if (tscRes.code !== 0) {
    throw new Error(`Consumer tsc --noEmit failed:\n${tscRes.stdout}\n${tscRes.stderr}`);
  }

  const simRes = await runExec(process.execPath, ["src/sim-check.mjs"], { cwd: consumerDir });
  if (simRes.code !== 0) {
    throw new Error(`Consumer sim runtime check failed:\n${simRes.stdout}\n${simRes.stderr}`);
  }

  const viteRes = await runExec(path.join(consumerDir, "node_modules/.bin/vite"), ["build"], {
    cwd: consumerDir,
  });
  if (viteRes.code !== 0) {
    throw new Error(`Consumer vite build failed:\n${viteRes.stdout}\n${viteRes.stderr}`);
  }

  const elapsedMs = Math.round(performance.now() - totalStart);
  if (jsonMode) {
    process.stdout.write(
      `${JSON.stringify({ ok: true, elapsedMs, simOutput: simRes.stdout.trim(), packages: metrics }, null, 2)}\n`,
    );
  } else {
    process.stdout.write(`packages:smoke: PASS in ${elapsedMs}ms (${simRes.stdout.trim()})\n`);
    for (const metric of metrics) {
      process.stdout.write(
        `  ${metric.name}@${metric.version}  tarball=${formatKb(metric.tarballKb * 1024)}  unpacked=${formatKb(metric.unpackedKb * 1024)}\n`,
      );
    }
  }
} finally {
  rmSync(tempRoot, { recursive: true, force: true });
}
