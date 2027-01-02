import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { runWithConcurrency } from "./lib/concurrency.ts";
import {
  buildWorkspaceImportMap,
  JSR_PUBLIC_PACKAGES,
  type JsrDocError,
  type JsrDocReport,
  type JsrPublicPackage,
  type PackageJsrDocReport,
  parseDenoDocLintOutput,
  stripAnsi,
} from "./lib/jsr-docs.ts";
import {
  type AnalyzedDocJson,
  analyzeDenoDocJson,
  buildMissingDenoReport,
  computeCoveragePercent,
  formatJsrDocReport,
} from "./lib/jsr-docs-format.ts";

const execFileAsync = promisify(execFile);
const DEFAULT_CONCURRENCY = 4;
const MAX_BUFFER_BYTES = 50 * 1024 * 1024;
const EMPTY_STATS = {
  exportedTotal: 0,
  exportedDocumented: 0,
  topLevelFnClassTotal: 0,
  topLevelFnClassDocumented: 0,
};

interface ExecResult {
  readonly stdout: string;
  readonly stderr: string;
  readonly exitCode: number;
}

interface RawPackageRun {
  readonly pkg: JsrPublicPackage;
  readonly lintOutput: string;
  readonly analyzed: AnalyzedDocJson | null;
  readonly jsonError: JsrDocError | null;
}

function readExecString(err: object, key: "stdout" | "stderr"): string {
  const value: unknown = Reflect.get(err, key);
  return typeof value === "string" ? value : "";
}

function readExitCode(err: object): number {
  const code: unknown = Reflect.get(err, "code");
  return typeof code === "number" ? code : 1;
}

function isExecFailure(err: unknown): err is object {
  return typeof err === "object" && err !== null && "stdout" in err && "stderr" in err;
}

function toExecResult(err: unknown): ExecResult | null {
  if (!isExecFailure(err)) return null;
  return {
    stdout: readExecString(err, "stdout"),
    stderr: readExecString(err, "stderr"),
    exitCode: readExitCode(err),
  };
}

async function runDeno(args: readonly string[], cwd: string): Promise<ExecResult> {
  const env = { ...process.env, NO_COLOR: "1" };
  try {
    const res = await execFileAsync("deno", [...args], {
      cwd,
      encoding: "utf8",
      maxBuffer: MAX_BUFFER_BYTES,
      env,
    });
    return { stdout: res.stdout, stderr: res.stderr, exitCode: 0 };
  } catch (err: unknown) {
    const parsed = toExecResult(err);
    if (parsed !== null) return parsed;
    throw err;
  }
}

function parseDenoVersionLine(stdout: string): string {
  const match = stripAnsi(stdout).match(/deno\s+([^\s]+)/i);
  return match?.[1] ?? "unknown";
}

async function detectDenoVersion(cwd: string): Promise<string | null> {
  try {
    const env = { ...process.env, NO_COLOR: "1" };
    const res = await execFileAsync("deno", ["--version"], { cwd, encoding: "utf8", env });
    return parseDenoVersionLine(res.stdout);
  } catch {
    return null;
  }
}

async function runPackageDenoDocs(
  pkg: JsrPublicPackage,
  repoRoot: string,
  importMapPath: string,
): Promise<RawPackageRun> {
  const shared = ["--sloppy-imports", "--no-config", "--no-npm", "--import-map", importMapPath];
  const [lintRes, jsonRes] = await Promise.all([
    runDeno(["doc", "--lint", ...shared, pkg.entrypoint], repoRoot),
    runDeno(["doc", "--json", ...shared, pkg.entrypoint], repoRoot),
  ]);
  const lintOutput = `${lintRes.stdout}\n${lintRes.stderr}`;
  if (jsonRes.exitCode !== 0) {
    const detail = stripAnsi(jsonRes.stderr).trim().slice(0, 300);
    return {
      pkg,
      lintOutput,
      analyzed: null,
      jsonError: {
        packageName: pkg.name,
        code: "deno-exec-error",
        file: pkg.entrypoint,
        line: 0,
        symbol: "",
        message: `deno doc --json failed (exit ${jsonRes.exitCode}): ${detail}`,
      },
    };
  }
  return {
    pkg,
    lintOutput,
    analyzed: analyzeDenoDocJson(jsonRes.stdout, repoRoot, pkg.name),
    jsonError: null,
  };
}

function collectSiblingSymbols(
  runs: readonly RawPackageRun[],
  currentName: string,
): ReadonlySet<string> {
  return new Set(
    runs
      .filter((run) => run.pkg.name !== currentName)
      .flatMap((run) => run.analyzed?.exportedSymbolNames ?? []),
  );
}

function sumMetric(
  packages: readonly PackageJsrDocReport[],
  key: keyof PackageJsrDocReport,
): number {
  return packages.reduce((sum, pkg) => sum + (typeof pkg[key] === "number" ? pkg[key] : 0), 0);
}

function evaluatePackageRun(
  run: RawPackageRun,
  allRuns: readonly RawPackageRun[],
  repoRoot: string,
): {
  readonly report: PackageJsrDocReport;
  readonly errors: readonly JsrDocError[];
  readonly warnings: readonly string[];
} {
  const siblingExportedSymbols = collectSiblingSymbols(allRuns, run.pkg.name);
  const parsed = parseDenoDocLintOutput(run.lintOutput, repoRoot, run.pkg.name, {
    packageSrcPrefix: run.pkg.srcPrefix,
    siblingExportedSymbols,
  });
  const errors: JsrDocError[] = [...parsed.errors];
  if (run.jsonError !== null) errors.push(run.jsonError);
  if (run.analyzed !== null) errors.push(...run.analyzed.errors);
  const stats = run.analyzed ?? EMPTY_STATS;
  return {
    report: {
      name: run.pkg.name,
      entrypoint: run.pkg.entrypoint,
      ok: errors.length === 0,
      errorCount: errors.length,
      warningCount: parsed.warnings.length,
      exportedTotal: stats.exportedTotal,
      exportedDocumented: stats.exportedDocumented,
      docCoveragePercent: computeCoveragePercent(stats.exportedDocumented, stats.exportedTotal),
      topLevelFnClassTotal: stats.topLevelFnClassTotal,
      topLevelFnClassDocumented: stats.topLevelFnClassDocumented,
      allowlistedBrandCount: parsed.allowlistedBrandCount,
      allowlistedSchemaCount: parsed.allowlistedSchemaCount,
      lintMissingJsdocCount: parsed.lintMissingJsdocCount,
    },
    errors,
    warnings: parsed.warnings,
  };
}

export async function verifyJsrDocs(repoRoot: string): Promise<JsrDocReport> {
  const startedAt = performance.now();
  const denoVersion = await detectDenoVersion(repoRoot);
  if (denoVersion === null) {
    return buildMissingDenoReport(Math.round(performance.now() - startedAt));
  }
  const tmpDir = await mkdtemp(path.join(os.tmpdir(), "greyboxed-jsr-docs-"));
  const importMapPath = path.join(tmpDir, "import_map.json");
  try {
    await writeFile(importMapPath, JSON.stringify(buildWorkspaceImportMap(repoRoot), null, 2));
    const runs = await runWithConcurrency(JSR_PUBLIC_PACKAGES, DEFAULT_CONCURRENCY, (pkg) =>
      runPackageDenoDocs(pkg, repoRoot, importMapPath),
    );
    const evaluated = runs.map((run) => evaluatePackageRun(run, runs, repoRoot));
    const packages = evaluated.map((item) => item.report);
    const exportedTotal = sumMetric(packages, "exportedTotal");
    const exportedDocumented = sumMetric(packages, "exportedDocumented");
    return {
      ok: evaluated.every((item) => item.errors.length === 0),
      denoVersion,
      packages,
      errors: evaluated.flatMap((item) => item.errors),
      warnings: [...new Set(evaluated.flatMap((item) => item.warnings))].toSorted(),
      topLevelFnClassTotal: sumMetric(packages, "topLevelFnClassTotal"),
      topLevelFnClassDocumented: sumMetric(packages, "topLevelFnClassDocumented"),
      overallDocCoveragePercent: computeCoveragePercent(exportedDocumented, exportedTotal),
      elapsedMs: Math.round(performance.now() - startedAt),
    };
  } finally {
    await rm(tmpDir, { recursive: true, force: true });
  }
}

async function runCli(argv: readonly string[]): Promise<void> {
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const report = await verifyJsrDocs(repoRoot);
  const out = argv.includes("--json") ? `${JSON.stringify(report)}\n` : formatJsrDocReport(report);
  process.stdout.write(out);
  if (!report.ok) process.exitCode = 1;
}

if (
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  await runCli(process.argv.slice(2));
}
