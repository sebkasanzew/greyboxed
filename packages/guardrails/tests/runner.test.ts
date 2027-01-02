import { execFileSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  createFallowPreset,
  defineGuardrailsConfig,
  resolvePackagedPresetPaths,
  runGuardrailTier,
} from "../src/index.js";
import { runAstGrep } from "../src/runner/checks.js";

const REPO_ROOT = resolve(import.meta.dirname, "../../..");
const BIN_DIR = join(REPO_ROOT, "node_modules/.bin");

function writeFiles(root: string, files: Record<string, string>): void {
  for (const [relPath, contents] of Object.entries(files)) {
    const fullPath = join(root, relPath);
    mkdirSync(dirname(fullPath), { recursive: true });
    writeFileSync(fullPath, contents, "utf8");
  }
}

function createBaseConsumer(
  files: Record<string, string>,
  extraFallowEntries: string[] = [],
): string {
  const dir = mkdtempSync(join(tmpdir(), "gb-guardrails-runner-"));
  const paths = resolvePackagedPresetPaths();
  const fallowConfig = createFallowPreset({
    entry: ["src/main.ts", ...extraFallowEntries],
  });
  writeFiles(dir, {
    ".gitignore": "dist/\nnode_modules/\n",
    "package.json": `${JSON.stringify({ name: "thin-game", type: "module", devDependencies: { vitest: "5.1.2" } }, null, 2)}\n`,
    "tsconfig.json": `${JSON.stringify({ extends: paths.tsconfigPreset, include: ["src/**/*.ts"] }, null, 2)}\n`,
    ".oxlintrc.json": `${JSON.stringify({ extends: [paths.oxlintPreset] }, null, 2)}\n`,
    "biome.json": `${JSON.stringify({ extends: [paths.biomePreset] }, null, 2)}\n`,
    ".fallowrc.json": `${JSON.stringify(fallowConfig, null, 2)}\n`,
    "sgconfig.yml": `ruleDirs:\n  - ${paths.rulesDir}\n`,
    ...files,
  });
  return dir;
}

describe("runGuardrailTier", () => {
  const dirs: string[] = [];

  afterEach(() => {
    while (dirs.length > 0) {
      const dir = dirs.pop();
      if (dir !== undefined) rmSync(dir, { recursive: true, force: true });
    }
  });

  it("passes all applicable full-tier checks on a clean thin consumer", async () => {
    const cwd = createBaseConsumer({
      "src/sim/step.ts": "export function step(value: number): number {\n  return value + 1;\n}\n",
      "src/main.ts": 'import { step } from "./sim/step.js";\n\nexport const result = step(1);\n',
      "index.html": "<!doctype html>\n<html><body><ui-select></ui-select></body></html>\n",
      "dist/assets/index-abc.js": "export const ok = true;\n",
      "vitest.config.ts": 'export default { test: { include: ["tests/**/*.test.ts"] } };\n',
      "tests/step.test.ts": [
        'import { describe, expect, it } from "vitest";',
        'import { step } from "../src/sim/step.js";',
        "",
        'describe("step", () => {',
        '  it("increments", () => {',
        "    expect(step(2)).toBe(3);",
        "  });",
        "});",
        "",
      ].join("\n"),
    });
    dirs.push(cwd);
    execFileSync(join(BIN_DIR, "biome"), ["check", "--write", "."], { cwd, stdio: "ignore" });

    const report = await runGuardrailTier({
      tier: "full",
      cwd,
      binDir: BIN_DIR,
      config: defineGuardrailsConfig({
        bundleBudgets: [{ name: "app", match: "\\.js$", maxKb: 100 }],
      }),
    });

    const failed = report.checks.filter((check) => check.status === "fail");
    expect(failed, JSON.stringify(failed, null, 2)).toEqual([]);
    expect(report.ok).toBe(true);
    expect(report.tier).toBe("full");
    expect(report.diagnostics).toEqual([]);
    expect(report.checks.find((c) => c.name === "bundle-budget")?.status).toBe("pass");
    expect(report.checks.find((c) => c.name === "ast-grep")?.status).toBe("pass");
    expect(report.checks.find((c) => c.name === "fallow")?.status).toBe("pass");
  }, 30_000);

  it("catches all injected violations and emits structured diagnostics", async () => {
    const longFile = Array.from({ length: 260 }, (_, idx) => `export const v${idx} = ${idx};`).join(
      "\n",
    );
    const cwd = createBaseConsumer(
      {
        "src/sim/world.ts": "export const rand = Math.random();\n",
        "src/main.ts": [
          'console.log("debug");',
          "export const bad: any = 1;",
          "export const casted = bad as unknown as string;",
          "export const ctx = new AudioContext();",
          'export const selectEl = document.createElement("select");',
          "",
        ].join("\n"),
        "src/long.ts": `${longFile}\n`,
        "index.html": '<select id="difficulty"><option value="1">1</option></select>\n',
      },
      ["src/long.ts"],
    );
    dirs.push(cwd);

    const report = await runGuardrailTier({
      tier: "full",
      cwd,
      binDir: BIN_DIR,
      config: defineGuardrailsConfig({}),
    });

    expect(report.ok).toBe(false);
    const astRules = new Set(
      report.diagnostics.filter((d) => d.tool === "ast-grep").map((d) => d.rule),
    );
    for (const expectedRule of [
      "no-math-random-in-sim",
      "no-console-log-in-src",
      "no-native-select-html",
      "no-native-select-ts",
      "no-raw-audio-context",
      "no-explicit-any",
      "no-double-cast",
    ]) {
      expect(astRules.has(expectedRule), `expected ast-grep rule ${expectedRule}`).toBe(true);
    }

    const fallowHit = report.diagnostics.some(
      (d) => d.tool === "fallow" && d.rule === "long-file" && d.file.includes("long.ts"),
    );
    expect(fallowHit, "expected fallow long-file diagnostic").toBe(true);

    const sample = report.diagnostics.find((d) => d.tool === "ast-grep");
    expect(sample?.line).toBeGreaterThanOrEqual(1);
    expect(sample?.severity).toBe("error");
  }, 30_000);

  it("enforces consumer-added custom ast-grep rules without ejecting", async () => {
    const cwd = createBaseConsumer({
      "src/main.ts": 'export const greeting = "FORBIDDEN_TOKEN";\n',
      "custom-rules/no-forbidden-token.yml": [
        "id: no-forbidden-token",
        "language: typescript",
        "severity: error",
        "message: FORBIDDEN_TOKEN is banned by project rule.",
        "files:",
        "  - src/**/*.ts",
        "rule:",
        "  pattern: '\"FORBIDDEN_TOKEN\"'",
        "",
      ].join("\n"),
    });
    dirs.push(cwd);

    const report = await runGuardrailTier({
      tier: "full",
      cwd,
      binDir: BIN_DIR,
      config: defineGuardrailsConfig({
        extraRuleDirs: ["custom-rules"],
      }),
    });

    expect(report.ok).toBe(false);
    expect(
      report.diagnostics.some((d) => d.tool === "ast-grep" && d.rule === "no-forbidden-token"),
    ).toBe(true);
  }, 30_000);

  it("fails closed when ast-grep exits non-zero with empty stdout", async () => {
    const cwd = createBaseConsumer({ "src/main.ts": "export const ok = true;\n" });
    const fakeBinDir = mkdtempSync(join(tmpdir(), "gb-fake-ast-grep-"));
    dirs.push(cwd, fakeBinDir);
    const fakeBin = join(fakeBinDir, "ast-grep");
    writeFileSync(fakeBin, '#!/bin/sh\necho "sgconfig parse error" >&2\nexit 2\n', "utf8");
    chmodSync(fakeBin, 0o755);

    const report = await runAstGrep({
      cwd,
      binDir: fakeBinDir,
      config: defineGuardrailsConfig({}),
    });

    expect(report.status).toBe("fail");
    expect(report.exitCode).toBe(2);
    expect(report.diagnosticCount).toBe(1);
    expect(report.diagnostics[0]).toMatchObject({
      tool: "ast-grep",
      rule: "tool-error",
      severity: "error",
    });
    expect(report.diagnostics[0]?.message).toContain("sgconfig parse error");
  });
});
