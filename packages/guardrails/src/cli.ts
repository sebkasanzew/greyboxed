#!/usr/bin/env node
import { realpathSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineGuardrailsConfig } from "./config.js";
import type { GuardrailTier } from "./diagnostics.js";
import { runGuardrailTier, type TierReport } from "./runner/run-tier.js";

export function parseTier(argv: readonly string[]): GuardrailTier {
  const idx = argv.indexOf("--tier");
  const value = idx >= 0 ? argv[idx + 1] : "full";
  if (value === "fast" || value === "full" || value === "deep") return value;
  throw new Error(`Invalid --tier value "${String(value)}". Expected fast, full, or deep.`);
}

export function formatTierOutput(report: TierReport, asJson: boolean): string {
  if (asJson) return `${JSON.stringify(report)}\n`;
  const lines = report.checks.map((check) => {
    const icon = check.status === "pass" ? "OK" : check.status === "skip" ? "SKIP" : "FAIL";
    return `[guardrails] ${icon.padEnd(4)} ${check.name.padEnd(16)} ${check.durationMs}ms ${check.summary}`;
  });
  if (report.overrides.length > 0) {
    lines.push(`[guardrails] WARNING: ${report.overrides.length} active override(s) detected`);
  }
  return `${lines.join("\n")}\n`;
}

async function main(argv: readonly string[]): Promise<void> {
  const asJson = argv.includes("--json");
  const tier = parseTier(argv);
  const report = await runGuardrailTier({
    tier,
    cwd: process.cwd(),
    config: defineGuardrailsConfig({}),
  });
  process.stdout.write(formatTierOutput(report, asJson));
  if (!report.ok) process.exitCode = 1;
}

const entryArg = process.argv[1];
let shouldRun = false;
if (entryArg !== undefined) {
  try {
    shouldRun =
      realpathSync(path.resolve(entryArg)) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    shouldRun = false;
  }
}
if (shouldRun) {
  await main(process.argv.slice(2));
}
