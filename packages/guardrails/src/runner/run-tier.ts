import { existsSync } from "node:fs";
import path from "node:path";
import {
  defineGuardrailsConfig,
  type GuardrailOverride,
  type GuardrailsConfig,
} from "../config.js";
import type { CheckReport, GuardrailDiagnostic, GuardrailTier } from "../diagnostics.js";
import {
  type CheckContext,
  runAstGrep,
  runFallow,
  runFormat,
  runLint,
  runTests,
  runTypecheck,
} from "./checks.js";
import { resolveToolBinary } from "./exec.js";
import { runBundleBudget, runOptionalCommand } from "./extra-checks.js";

export interface RunGuardrailTierOptions {
  readonly tier: GuardrailTier;
  readonly cwd: string;
  readonly config?: GuardrailsConfig;
  readonly binDir?: string;
}

export interface TierReport {
  readonly ok: boolean;
  readonly tier: GuardrailTier;
  readonly cwd: string;
  readonly durationMs: number;
  readonly overrides: readonly GuardrailOverride[];
  readonly checks: readonly CheckReport[];
  readonly diagnostics: readonly GuardrailDiagnostic[];
}

/** Runs the requested guardrail tier (`fast`, `full`, or `deep`) and returns an aggregate {@link TierReport}. */
export async function runGuardrailTier(options: RunGuardrailTierOptions): Promise<TierReport> {
  const startedAt = performance.now();
  const config = options.config ?? defineGuardrailsConfig({});
  const ctx: CheckContext = {
    cwd: options.cwd,
    config,
    ...(options.binDir !== undefined ? { binDir: options.binDir } : {}),
  };

  const checks: CheckReport[] = [
    await runTypecheck(ctx),
    await runLint(ctx),
    await runFormat(ctx),
    await runTests(ctx),
  ];

  if (options.tier === "full" || options.tier === "deep") {
    checks.push(await runFallow(ctx));
    checks.push(await runAstGrep(ctx));
    checks.push(
      await runOptionalCommand(
        "determinism",
        config.determinismCommand,
        "scripts/check-determinism.ts",
        ctx,
      ),
    );
    checks.push(
      await runOptionalCommand(
        "assets:validate",
        config.assetsValidateCommand,
        "scripts/assets-validate.ts",
        ctx,
      ),
    );
    checks.push(await runBundleBudget(ctx));
  }

  if (options.tier === "deep") {
    const hasStryker = existsSync(path.join(ctx.cwd, "stryker.config.mjs"));
    const strykerCmd = hasStryker
      ? [resolveToolBinary("stryker", ctx.cwd, ctx.binDir), "run"]
      : undefined;
    checks.push(await runOptionalCommand("mutation", strykerCmd, "scripts/nonexistent.ts", ctx));

    const hasPlaywright = existsSync(path.join(ctx.cwd, "playwright.config.ts"));
    const e2eCmd = hasPlaywright
      ? [resolveToolBinary("playwright", ctx.cwd, ctx.binDir), "test"]
      : undefined;
    checks.push(await runOptionalCommand("e2e", e2eCmd, "scripts/nonexistent.ts", ctx));
  }

  const diagnostics = checks.flatMap((check) => check.diagnostics);
  const ok = checks.every((check) => check.status !== "fail");

  return {
    ok,
    tier: options.tier,
    cwd: options.cwd,
    durationMs: Math.round(performance.now() - startedAt),
    overrides: config.overrides,
    checks,
    diagnostics,
  };
}
