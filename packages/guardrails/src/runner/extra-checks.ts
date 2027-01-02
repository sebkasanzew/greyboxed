import { existsSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import type { CheckReport, GuardrailDiagnostic } from "../diagnostics.js";
import { buildReport, type CheckContext, skipCheck } from "./checks.js";
import { execTool } from "./exec.js";

export async function runBundleBudget(ctx: CheckContext): Promise<CheckReport> {
  const budgets = ctx.config.bundleBudgets;
  const assetsDir = path.resolve(ctx.cwd, ctx.config.distAssetsDir);
  if (budgets.length === 0) return skipCheck("bundle-budget", "No bundleBudgets configured");
  if (!existsSync(assetsDir)) {
    return skipCheck("bundle-budget", `Assets directory missing: ${ctx.config.distAssetsDir}`);
  }

  const startedAt = performance.now();
  const diagnostics: GuardrailDiagnostic[] = [];
  const files = readdirSync(assetsDir)
    .filter((name) => name.endsWith(".js"))
    .toSorted();
  for (const filename of files) {
    const sizeKb = statSync(path.join(assetsDir, filename)).size / 1024;
    const budget = budgets.find((entry) => new RegExp(entry.match).test(filename));
    if (budget !== undefined && sizeKb > budget.maxKb) {
      diagnostics.push({
        tool: "bundle-budget",
        rule: budget.name,
        file: path.join(ctx.config.distAssetsDir, filename),
        line: 1,
        severity: "error",
        message: `${filename} is ${sizeKb.toFixed(1)} kB (limit ${budget.maxKb} kB)`,
      });
    }
  }
  const durationMs = Math.round(performance.now() - startedAt);
  const exitCode = diagnostics.length === 0 ? 0 : 1;
  return buildReport(
    "bundle-budget",
    exitCode,
    durationMs,
    diagnostics,
    `${files.length} JS chunks ok`,
    `${diagnostics.length} over budget`,
  );
}

export async function runOptionalCommand(
  name: string,
  configured: readonly string[] | undefined,
  defaultScript: string,
  ctx: CheckContext,
): Promise<CheckReport> {
  const fallbackPath = path.join(ctx.cwd, defaultScript);
  const cmd = configured ?? (existsSync(fallbackPath) ? ["node", defaultScript] : undefined);
  if (cmd === undefined || cmd[0] === undefined) {
    return skipCheck(name, `No ${name} command configured`);
  }
  const res = await execTool(cmd[0], cmd.slice(1), ctx.cwd);
  return buildReport(
    name,
    res.exitCode,
    res.durationMs,
    [],
    "ok",
    res.stderr.trim() || `${name} failed`,
  );
}
