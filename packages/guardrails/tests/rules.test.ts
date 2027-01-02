import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { resolvePackagedPresetPaths } from "../src/index.js";

const REPO_ROOT = resolve(import.meta.dirname, "../../..");
const AST_GREP_BIN = join(REPO_ROOT, "node_modules/.bin/ast-grep");

const ALL_EXPECTED_RULES = [
  "no-browser-globals-in-sim",
  "no-console-log-in-src",
  "no-double-cast",
  "no-explicit-any",
  "no-math-random-in-sim",
  "no-native-select-html",
  "no-native-select-ts",
  "no-raw-audio-context",
] as const;

function scan(cwd: string, configPath: string): readonly string[] {
  let raw = "[]";
  try {
    raw = execFileSync(AST_GREP_BIN, ["scan", "-c", configPath, "--json=compact"], {
      cwd,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
  } catch (error: unknown) {
    if (error instanceof Error && "stdout" in error) {
      const stdout = error.stdout;
      raw =
        typeof stdout === "string"
          ? stdout
          : stdout instanceof Uint8Array
            ? Buffer.from(stdout).toString("utf8")
            : "[]";
    } else {
      throw error;
    }
  }
  const parsed = z
    .array(z.object({ ruleId: z.string().optional() }))
    .parse(JSON.parse(raw || "[]"));
  return parsed.map((entry) => entry.ruleId ?? "");
}

describe("packaged ast-grep rules", () => {
  const dirs: string[] = [];

  function makeTempRepo(files: Record<string, string>): string {
    const dir = mkdtempSync(join(tmpdir(), "gb-guardrails-rules-"));
    dirs.push(dir);
    for (const [relPath, contents] of Object.entries(files)) {
      const fullPath = join(dir, relPath);
      mkdirSync(dirname(fullPath), { recursive: true });
      writeFileSync(fullPath, contents, "utf8");
    }
    return dir;
  }

  afterEach(() => {
    while (dirs.length > 0) {
      const dir = dirs.pop();
      if (dir !== undefined) rmSync(dir, { recursive: true, force: true });
    }
  });

  it("ships all 8 canonical rule YAML files with zero duplication", () => {
    const { rulesDir } = resolvePackagedPresetPaths();
    const yamlFiles = readdirSync(rulesDir)
      .filter((name) => name.endsWith(".yml"))
      .map((name) => name.replace(/\.yml$/, ""))
      .toSorted();
    expect(yamlFiles).toEqual([...ALL_EXPECTED_RULES]);
  });

  it("catches all 8 rule violations in a thin consumer layout (src/*)", () => {
    const { sgConfig } = resolvePackagedPresetPaths();
    const cwd = makeTempRepo({
      "src/sim/world.ts": [
        "export const n = Math.random();",
        "export const t = performance.now();",
      ].join("\n"),
      "src/main.ts": [
        'console.log("hello");',
        "export const a: any = 1;",
        "export const b = a as unknown as string;",
        "export const ctx = new AudioContext();",
        'export const el = document.createElement("select");',
      ].join("\n"),
      "index.html": '<select id="mode"><option value="a">a</option></select>\n',
    });

    const hitRules = new Set(scan(cwd, sgConfig));
    for (const ruleId of ALL_EXPECTED_RULES) {
      expect(hitRules.has(ruleId), `expected rule ${ruleId} to fire on thin consumer`).toBe(true);
    }
  });

  it("catches all 8 rule violations in a monorepo layout (packages/*)", () => {
    const { sgConfig } = resolvePackagedPresetPaths();
    const cwd = makeTempRepo({
      "packages/sim/src/world.ts": [
        "export const n = Math.random();",
        "export const t = window.innerWidth;",
      ].join("\n"),
      "packages/app/src/main.ts": [
        'console.log("hello");',
        "export const a: any = 1;",
        "export const b = a as unknown as string;",
        "export const ctx = new AudioContext();",
        'export const el = document.createElement("select");',
      ].join("\n"),
      "packages/app/index.html": '<select id="mode"><option value="a">a</option></select>\n',
    });

    const hitRules = new Set(scan(cwd, sgConfig));
    for (const ruleId of ALL_EXPECTED_RULES) {
      expect(hitRules.has(ruleId), `expected rule ${ruleId} to fire on monorepo`).toBe(true);
    }
  });

  it("allows audio wrapper in both layouts while passing clean files", () => {
    const { sgConfig } = resolvePackagedPresetPaths();
    const cwd = makeTempRepo({
      "src/audio/audio-context-like.ts": "export const create = () => new AudioContext();\n",
      "packages/runtime/src/audio/audio-context-like.ts":
        "export const create = () => new AudioContext();\n",
      "src/sim/step.ts": "export const step = (x: number): number => x + 1;\n",
      "index.html": "<ui-select></ui-select>\n",
    });

    expect(scan(cwd, sgConfig)).toEqual([]);
  });
});
