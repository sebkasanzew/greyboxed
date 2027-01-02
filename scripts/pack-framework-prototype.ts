import { cp, mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildCreatePackageJson,
  buildPublishPackageJson,
  rewriteDeclarationTree,
} from "./lib/framework-pack-manifest.ts";
import {
  ensureExecutableShebang,
  measureDirectory,
  type PackReport,
  resolveFrameworkVersions,
  runPackCommand,
  stagePackageManifest,
} from "./lib/pack-helpers.ts";
import { stageCssExports, stageDocsAndSkills } from "./lib/pack-stage.ts";

export type { PackReport };

const CLI_RUNTIME_DIRS = ["bin", "commands", "core", "tui"] as const;

async function assertAbsent(filePath: string, pattern: RegExp, message: string): Promise<void> {
  if (pattern.test(await readFile(filePath, "utf8"))) {
    throw new Error(message);
  }
}

async function verifyBuiltIsolation(distDir: string): Promise<void> {
  await Promise.all([
    assertAbsent(
      path.join(distDir, "contracts.js"),
      /from\s+["']three|rapier3d-deterministic/,
      "Boundary violation: dist/contracts.js imports three or Rapier.",
    ),
    assertAbsent(
      path.join(distDir, "sim.js"),
      /from\s+["']three/,
      "Boundary violation: dist/sim.js imports three.",
    ),
    assertAbsent(
      path.join(distDir, "runtime.js"),
      /@ui-sdk\//,
      "Boundary violation: dist/runtime.js imports @ui-sdk/*.",
    ),
  ]);
}

async function emitDeclarations(repoRoot: string, stageDir: string): Promise<number> {
  const typesDir = path.join(stageDir, "dist", "types");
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
      path.join(repoRoot, "packages/greyboxed/node_modules/vite/client.d.ts"),
      path.join(repoRoot, "packages/contracts/src/**/*.ts"),
      path.join(repoRoot, "packages/contracts/testing/**/*.ts"),
      path.join(repoRoot, "packages/sim/src/**/*.ts"),
      path.join(repoRoot, "packages/render-three/src/**/*.ts"),
      path.join(repoRoot, "packages/runtime/src/**/*.ts"),
      path.join(repoRoot, "packages/ui/src/**/*.ts"),
      path.join(repoRoot, "packages/workbench/src/**/*.ts"),
      path.join(repoRoot, "packages/greyboxed/src/**/*.ts"),
    ],
  };
  await writeFile(tsconfigPath, JSON.stringify(tsconfig, null, 2), "utf8");
  await runPackCommand("pnpm", ["exec", "tsc", "-p", tsconfigPath], repoRoot);
  await rm(tsconfigPath, { force: true });
  return rewriteDeclarationTree(typesDir, typesDir);
}

export async function packFrameworkPrototype(outDir: string): Promise<PackReport> {
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const absOutDir = path.resolve(outDir);
  const stageDir = path.join(absOutDir, "stage-sebkas-greyboxed");

  await rm(stageDir, { recursive: true, force: true });
  await mkdir(stageDir, { recursive: true });

  await runPackCommand("pnpm", ["--filter", "@greyboxed/guardrails", "build"], repoRoot);
  await runPackCommand("pnpm", ["--filter", "@greyboxed/cli", "build"], repoRoot);
  await runPackCommand(
    "pnpm",
    ["--filter", "@sebkas/greyboxed", "exec", "vite", "build"],
    repoRoot,
  );

  await cp(path.join(repoRoot, "packages/greyboxed/dist"), path.join(stageDir, "dist"), {
    recursive: true,
  });
  await stageCssExports(repoRoot, stageDir);
  await verifyBuiltIsolation(path.join(stageDir, "dist"));

  const guardrailsRoot = path.join(repoRoot, "packages/guardrails");
  await cp(path.join(guardrailsRoot, "dist"), path.join(stageDir, "dist/guardrails"), {
    recursive: true,
  });
  await cp(path.join(guardrailsRoot, "presets"), path.join(stageDir, "presets"), {
    recursive: true,
  });
  await cp(path.join(guardrailsRoot, "rules"), path.join(stageDir, "rules"), { recursive: true });
  await cp(path.join(guardrailsRoot, "sgconfig.yml"), path.join(stageDir, "sgconfig.yml"));

  await Promise.all(
    CLI_RUNTIME_DIRS.map((dirName) =>
      cp(path.join(repoRoot, "packages/cli/dist", dirName), path.join(stageDir, "dist", dirName), {
        recursive: true,
      }),
    ),
  );
  await ensureExecutableShebang(path.join(stageDir, "dist/bin/greyboxed.js"));

  const versions = await resolveFrameworkVersions(repoRoot);
  await stageDocsAndSkills(repoRoot, stageDir, versions.version);
  const rewrittenDtsFiles = await emitDeclarations(repoRoot, stageDir);
  await stagePackageManifest(stageDir, buildPublishPackageJson(versions));

  const { bytes: unpackedBytes, files: fileCount } = await measureDirectory(stageDir);
  await runPackCommand("pnpm", ["pack", "--pack-destination", absOutDir], stageDir);
  const tarballPath = path.join(absOutDir, `sebkas-greyboxed-${versions.version}.tgz`);
  const tarballBytes = (await stat(tarballPath)).size;

  await rm(stageDir, { recursive: true, force: true });
  return { tarballPath, tarballBytes, unpackedBytes, fileCount, rewrittenDtsFiles };
}

export async function packCreateGreyboxed(outDir: string): Promise<PackReport> {
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const absOutDir = path.resolve(outDir);
  const stageDir = path.join(absOutDir, "stage-sebkas-create-greyboxed");

  await rm(stageDir, { recursive: true, force: true });
  await mkdir(path.join(stageDir, "dist"), { recursive: true });

  await runPackCommand("pnpm", ["--filter", "@sebkas/create-greyboxed", "build"], repoRoot);
  await cp(path.join(repoRoot, "packages/create-greyboxed/dist"), path.join(stageDir, "dist"), {
    recursive: true,
  });
  await ensureExecutableShebang(path.join(stageDir, "dist/index.js"));
  await writeFile(
    path.join(stageDir, "dist/index.d.ts"),
    [
      "export interface RunCreateOptions {",
      "  readonly stdout: { write(chunk: string): boolean | void };",
      "  readonly stderr: { write(chunk: string): boolean | void };",
      "  readonly env: Readonly<Record<string, string | undefined>>;",
      "  readonly cwd: string;",
      "  readonly isTTY: boolean;",
      "}",
      "export declare function runCreateCli(",
      "  argv: readonly string[],",
      "  deps: RunCreateOptions,",
      "): Promise<0 | 1 | 2>;",
      "",
    ].join("\n"),
    "utf8",
  );

  const versions = await resolveFrameworkVersions(repoRoot);
  await stagePackageManifest(
    stageDir,
    buildCreatePackageJson({ version: versions.version, ink: versions.ink, react: versions.react }),
  );

  const { bytes: unpackedBytes, files: fileCount } = await measureDirectory(stageDir);
  await runPackCommand("pnpm", ["pack", "--pack-destination", absOutDir], stageDir);
  const tarballPath = path.join(absOutDir, `sebkas-create-greyboxed-${versions.version}.tgz`);
  const tarballBytes = (await stat(tarballPath)).size;

  await rm(stageDir, { recursive: true, force: true });
  return { tarballPath, tarballBytes, unpackedBytes, fileCount, rewrittenDtsFiles: 0 };
}

function summarizeReport(report: PackReport) {
  return {
    tarballPath: report.tarballPath,
    tarballKb: Number((report.tarballBytes / 1024).toFixed(1)),
    unpackedKb: Number((report.unpackedBytes / 1024).toFixed(1)),
    fileCount: report.fileCount,
    rewrittenDtsFiles: report.rewrittenDtsFiles,
  };
}

if (
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const args = process.argv.slice(2);
  const idx = args.indexOf("--out");
  const outDir =
    idx !== -1 && args[idx + 1] !== undefined
      ? (args[idx + 1] ?? "dist-pack")
      : "/tmp/greyboxed-e2e-pack";
  const framework = await packFrameworkPrototype(outDir);
  const create = await packCreateGreyboxed(outDir);
  process.stdout.write(
    `${JSON.stringify({ framework: summarizeReport(framework), create: summarizeReport(create) }, null, 2)}\n`,
  );
}
