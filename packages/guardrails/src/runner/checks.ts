import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { GuardrailsConfig } from "../config.js";
import {
  type CheckReport,
  type GuardrailDiagnostic,
  parseAstGrepDiagnostics,
  parseBiomeDiagnostics,
  parseFallowDiagnostics,
  parseOxlintDiagnostics,
  parseTscDiagnostics,
} from "../diagnostics.js";
import { resolvePackagedPresetPaths } from "../paths.js";
import { execTool, resolveToolBinary } from "./exec.js";

export interface CheckContext {
  readonly cwd: string;
  readonly config: GuardrailsConfig;
  readonly binDir?: string;
}

export function skipCheck(name: string, summary: string): CheckReport {
  return {
    name,
    status: "skip",
    exitCode: 0,
    durationMs: 0,
    diagnosticCount: 0,
    summary,
    diagnostics: [],
  };
}

export function buildReport(
  name: string,
  exitCode: number,
  durationMs: number,
  diagnostics: readonly GuardrailDiagnostic[],
  okSummary: string,
  failSummary: string,
  fallbackError?: string,
): CheckReport {
  const passed = exitCode === 0 && diagnostics.every((d) => d.severity !== "error");
  const finalDiagnostics =
    !passed && diagnostics.length === 0 && fallbackError !== undefined && fallbackError.length > 0
      ? [
          {
            tool: name,
            rule: "tool-error",
            file: "",
            line: 1,
            severity: "error" as const,
            message: fallbackError.slice(0, 500),
          },
        ]
      : diagnostics;
  return {
    name,
    status: passed ? "pass" : "fail",
    exitCode,
    durationMs,
    diagnosticCount: finalDiagnostics.length,
    summary: passed ? okSummary : failSummary,
    diagnostics: finalDiagnostics,
  };
}

export async function runTypecheck(ctx: CheckContext): Promise<CheckReport> {
  if (!existsSync(path.join(ctx.cwd, "tsconfig.json"))) {
    return skipCheck("typecheck", "No tsconfig.json found");
  }
  const bin = resolveToolBinary("tsc", ctx.cwd, ctx.binDir);
  const res = await execTool(
    bin,
    ["-p", "tsconfig.json", "--noEmit", "--pretty", "false"],
    ctx.cwd,
  );
  const diagnostics = parseTscDiagnostics(`${res.stdout}\n${res.stderr}`);
  return buildReport(
    "typecheck",
    res.exitCode,
    res.durationMs,
    diagnostics,
    "ok",
    `${diagnostics.length} error(s)`,
  );
}

export async function runLint(ctx: CheckContext): Promise<CheckReport> {
  const bin = resolveToolBinary("oxlint", ctx.cwd, ctx.binDir);
  const localConfig = path.join(ctx.cwd, ".oxlintrc.json");
  const configPath = existsSync(localConfig)
    ? localConfig
    : resolvePackagedPresetPaths().oxlintPreset;
  const res = await execTool(
    bin,
    ["--type-aware", "--deny-warnings", "-f", "json", "-c", configPath],
    ctx.cwd,
  );
  const diagnostics = parseOxlintDiagnostics(res.stdout);
  return buildReport(
    "lint",
    res.exitCode,
    res.durationMs,
    diagnostics,
    "ok",
    `${diagnostics.length} issue(s)`,
  );
}

export async function runFormat(ctx: CheckContext): Promise<CheckReport> {
  const bin = resolveToolBinary("biome", ctx.cwd, ctx.binDir);
  const localConfig = path.join(ctx.cwd, "biome.json");
  const configPath = existsSync(localConfig)
    ? localConfig
    : resolvePackagedPresetPaths().biomePreset;
  const res = await execTool(
    bin,
    ["check", `--config-path=${configPath}`, "--reporter=json", "."],
    ctx.cwd,
  );
  const diagnostics = parseBiomeDiagnostics(res.stdout);
  return buildReport(
    "format",
    res.exitCode,
    res.durationMs,
    diagnostics,
    "ok",
    `${diagnostics.length} issue(s)`,
    res.stderr.trim() || res.stdout.trim(),
  );
}

export async function runTests(ctx: CheckContext): Promise<CheckReport> {
  const hasTests =
    existsSync(path.join(ctx.cwd, "tests")) ||
    existsSync(path.join(ctx.cwd, "vitest.config.ts")) ||
    existsSync(path.join(ctx.cwd, "packages"));
  if (!hasTests) return skipCheck("test", "No tests directory found");
  const bin = resolveToolBinary("vitest", ctx.cwd, ctx.binDir);
  const res = await execTool(bin, ["run", "--passWithNoTests", "--reporter=dot"], ctx.cwd);
  return buildReport(
    "test",
    res.exitCode,
    res.durationMs,
    [],
    "ok",
    res.stderr.trim() || "tests failed",
  );
}

export async function runFallow(ctx: CheckContext): Promise<CheckReport> {
  const bin = resolveToolBinary("fallow", ctx.cwd, ctx.binDir);
  const hasLocalConfig = [
    "fallow.config.ts",
    "fallow.config.mts",
    "fallow.config.js",
    "fallow.config.mjs",
    ".fallowrc.json",
    ".fallowrc.jsonc",
    "fallow.toml",
    ".fallow.toml",
  ].some((name) => existsSync(path.join(ctx.cwd, name)));
  const configArgs = hasLocalConfig
    ? ["--code-config", "allow"]
    : ["-c", resolvePackagedPresetPaths().fallowPreset];
  const res = await execTool(
    bin,
    [...configArgs, "-f", "json", "--quiet", "--fail-on-findings"],
    ctx.cwd,
  );
  const diagnostics = parseFallowDiagnostics(res.stdout);
  return buildReport(
    "fallow",
    res.exitCode,
    res.durationMs,
    diagnostics,
    "ok",
    `${diagnostics.length} finding(s)`,
  );
}

export async function runAstGrep(ctx: CheckContext): Promise<CheckReport> {
  const bin = resolveToolBinary("ast-grep", ctx.cwd, ctx.binDir);
  const { rulesDir, sgConfig } = resolvePackagedPresetPaths();
  let tempDir: string | undefined;
  let configPath = sgConfig;

  if (ctx.config.extraRuleDirs.length > 0) {
    tempDir = mkdtempSync(path.join(tmpdir(), "gb-sg-merged-"));
    const mergedDirs = [
      rulesDir,
      ...ctx.config.extraRuleDirs.map((dir) => path.resolve(ctx.cwd, dir)),
    ];
    configPath = path.join(tempDir, "sgconfig.yml");
    writeFileSync(
      configPath,
      `ruleDirs:\n${mergedDirs.map((d) => `  - ${JSON.stringify(d)}`).join("\n")}\n`,
      "utf8",
    );
  }

  try {
    const res = await execTool(bin, ["scan", "-c", configPath, "--json=compact"], ctx.cwd);
    const disabled = new Set(ctx.config.disabledRules);
    const rawDiagnostics = parseAstGrepDiagnostics(res.stdout);
    const diagnostics = rawDiagnostics.filter((d) => !disabled.has(d.rule));
    const allFiltered = rawDiagnostics.length > 0 && diagnostics.length === 0;
    const exitCode = allFiltered
      ? 0
      : diagnostics.length > 0 && res.exitCode === 0
        ? 1
        : res.exitCode;
    const fallbackError = res.stderr.trim() || res.stdout.trim();
    return buildReport(
      "ast-grep",
      exitCode,
      res.durationMs,
      diagnostics,
      "ok",
      diagnostics.length > 0
        ? `${diagnostics.length} match(es)`
        : fallbackError || `exit ${exitCode}`,
      fallbackError,
    );
  } finally {
    if (tempDir !== undefined) rmSync(tempDir, { recursive: true, force: true });
  }
}
