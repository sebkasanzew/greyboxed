import { existsSync } from "node:fs";
import { readdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { createInterface } from "node:readline/promises";
import { fileURLToPath } from "node:url";
import { stripExamplesFromFallowConfig } from "./lib/fallow-config-cleaner.ts";

export { stripExamplesFromFallowConfig };

const USAGE = "Usage: pnpm template:init [--name <slug>] [--dry-run] [--yes]";
const PACKAGE_NAME_RE =
  /^(?:@[a-z0-9](?:[a-z0-9._-]*[a-z0-9])?\/)?[a-z0-9](?:[a-z0-9._-]*[a-z0-9])?$/;
const PLAYGROUND_SPEC_RE = /^playground-.+\.spec\.ts$/;

export interface TemplateInitArgs {
  readonly name?: string;
  readonly dryRun: boolean;
  readonly yes: boolean;
}

export interface TemplateInitOptions {
  readonly rootDir: string;
  readonly name?: string;
  readonly dryRun: boolean;
}

export interface TemplateInitReport {
  readonly dryRun: boolean;
  readonly removedPaths: readonly string[];
  readonly removedFallowEntries: readonly string[];
  readonly updatedPackageName: string | null;
}

export function parseTemplateInitArgs(argv: readonly string[]): TemplateInitArgs {
  let name: string | undefined;
  let dryRun = false;
  let yes = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--dry-run") {
      dryRun = true;
    } else if (arg === "--yes" || arg === "-y") {
      yes = true;
    } else if (arg === "--name") {
      const value = argv[i + 1];
      if (value === undefined || value.startsWith("--")) {
        throw new Error(`Missing value for --name\n${USAGE}`);
      }
      if (!PACKAGE_NAME_RE.test(value)) {
        throw new Error(
          `Invalid package name "${value}". Use lowercase slug characters.\n${USAGE}`,
        );
      }
      name = value;
      i += 1;
    } else {
      throw new Error(`Unexpected argument: ${String(arg)}\n${USAGE}`);
    }
  }
  return name === undefined ? { dryRun, yes } : { name, dryRun, yes };
}

function assertRepoRoot(rootDir: string): void {
  const hasAppDir = existsSync(path.join(rootDir, "packages/app"));
  const hasRootMarker =
    existsSync(path.join(rootDir, "fallow.config.ts")) ||
    existsSync(path.join(rootDir, "package.json"));
  if (!hasAppDir || !hasRootMarker) {
    throw new Error(
      `Refusing to run template:init: "${rootDir}" does not look like a greyboxed repo root (expected packages/app and fallow.config.ts or package.json).`,
    );
  }
}

async function listRemovalTargets(rootDir: string): Promise<readonly string[]> {
  const targets: string[] = [];
  if (existsSync(path.join(rootDir, "packages/app/examples"))) {
    targets.push("packages/app/examples");
  }
  const e2eDir = path.join(rootDir, "packages/app/e2e");
  if (existsSync(e2eDir)) {
    const specs = (await readdir(e2eDir))
      .filter((entry) => PLAYGROUND_SPEC_RE.test(entry))
      .toSorted();
    targets.push(...specs.map((fileName) => `packages/app/e2e/${fileName}`));
  }
  return targets;
}

function updatePackageJsonName(
  source: string,
  nextName: string,
): {
  readonly content: string;
  readonly changed: boolean;
} {
  const parsed: unknown = JSON.parse(source);
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new Error("Root package.json must be a JSON object");
  }
  if (Reflect.get(parsed, "name") === nextName) return { content: source, changed: false };
  const updated: Record<string, unknown> = {
    ...Object.fromEntries(Object.entries(parsed)),
    name: nextName,
  };
  return { content: `${JSON.stringify(updated, null, 2)}\n`, changed: true };
}

export async function runTemplateInit(options: TemplateInitOptions): Promise<TemplateInitReport> {
  assertRepoRoot(options.rootDir);

  const fallowPath = path.join(options.rootDir, "fallow.config.ts");
  const fallow = existsSync(fallowPath)
    ? { filePath: fallowPath, ...stripExamplesFromFallowConfig(await readFile(fallowPath, "utf8")) }
    : null;
  const pkgPath = path.join(options.rootDir, "package.json");
  if (options.name !== undefined && !existsSync(pkgPath)) {
    throw new Error(
      `Cannot rename package to "${options.name}": root package.json is missing at ${pkgPath}`,
    );
  }
  const pkg =
    options.name !== undefined
      ? {
          filePath: pkgPath,
          ...updatePackageJsonName(await readFile(pkgPath, "utf8"), options.name),
        }
      : null;
  const removedPaths = await listRemovalTargets(options.rootDir);

  if (!options.dryRun) {
    if (fallow !== null && fallow.removedLines.length > 0) {
      await writeFile(fallow.filePath, fallow.content, "utf8");
    }
    if (pkg !== null && pkg.changed) await writeFile(pkg.filePath, pkg.content, "utf8");
    await Promise.all(
      removedPaths.map((rel) =>
        rm(path.join(options.rootDir, rel), { recursive: true, force: true }),
      ),
    );
  }

  return {
    dryRun: options.dryRun,
    removedPaths,
    removedFallowEntries: fallow?.removedLines ?? [],
    updatedPackageName: pkg?.changed === true ? (options.name ?? null) : null,
  };
}

function formatReport(report: TemplateInitReport): string {
  const lines = [
    report.dryRun ? "template:init (dry run):" : "template:init: done",
    ...(report.removedPaths.length === 0
      ? ["  - no example paths to remove"]
      : report.removedPaths.map((relPath) => `  - remove ${relPath}`)),
    ...(report.removedFallowEntries.length === 0
      ? ["  - no fallow.config.ts example entries to remove"]
      : report.removedFallowEntries.map((entry) => `  - fallow.config.ts: remove ${entry}`)),
    ...(report.updatedPackageName === null
      ? []
      : [`  - package.json: set name to "${report.updatedPackageName}"`]),
  ];
  return `${lines.join("\n")}\n`;
}

async function confirmInteractive(preview: TemplateInitReport): Promise<boolean> {
  if (!process.stdin.isTTY) {
    throw new Error("Refusing destructive cleanup without confirmation. Pass --yes or --dry-run.");
  }
  process.stdout.write(formatReport({ ...preview, dryRun: true }));
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const answer = (await rl.question("Proceed with removing these files? [y/N] "))
      .trim()
      .toLowerCase();
    return answer === "y" || answer === "yes";
  } finally {
    rl.close();
  }
}

async function main(): Promise<void> {
  const args = parseTemplateInitArgs(process.argv.slice(2));
  const base =
    args.name === undefined
      ? { rootDir: process.cwd() }
      : { rootDir: process.cwd(), name: args.name };
  if (args.dryRun) {
    process.stdout.write(formatReport(await runTemplateInit({ ...base, dryRun: true })));
    return;
  }
  if (!args.yes) {
    const preview = await runTemplateInit({ ...base, dryRun: true });
    if (!(await confirmInteractive(preview))) {
      process.stdout.write("template:init: aborted\n");
      return;
    }
  }
  process.stdout.write(formatReport(await runTemplateInit({ ...base, dryRun: false })));
}

if (
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  await main();
}
