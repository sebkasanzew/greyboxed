import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { MANAGED_AGENT_RULES_BLOCK } from "./agent-rules.ts";
import type { PackageManager } from "./package-manager.ts";

export interface ScaffoldInput {
  readonly appName: string;
  readonly targetDir: string;
  readonly pm?: PackageManager;
  readonly withExamples: boolean;
  readonly dryRun: boolean;
}

export interface ScaffoldFile {
  readonly relativePath: string;
  readonly content: string;
}

export interface ScaffoldReport {
  readonly dryRun: boolean;
  readonly targetDir: string;
  readonly pm: PackageManager;
  readonly withExamples: boolean;
  readonly files: readonly string[];
  readonly writtenCount: number;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function buildPackageJson(appName: string): string {
  return `${JSON.stringify(
    {
      name: appName,
      version: "0.1.0",
      private: true,
      type: "module",
      scripts: {
        dev: "greyboxed dev",
        build: "greyboxed build",
        check: "greyboxed check --fast",
        "check:full": "greyboxed check --full",
        typecheck: "tsc --noEmit",
        "skills:sync": "greyboxed skills sync",
      },
      dependencies: {
        "@sebkas/greyboxed": "0.1.0",
        three: "0.188.0",
        zod: "4.6.7",
      },
      devDependencies: {
        "@ast-grep/cli": "0.51.4",
        "@biomejs/biome": "2.6.12",
        "@types/node": "26.6.12",
        "@types/three": "0.188.0",
        fallow: "4.1.0",
        oxlint: "1.100.0",
        "oxlint-tsgolint": "7.1.2000",
        typescript: "7.1.2",
        vite: "8.4.6",
        vitest: "5.1.2",
      },
    },
    null,
    2,
  )}\n`;
}

function buildMainTs(): string {
  return [
    'import { bootstrapGreyboxedApp } from "@sebkas/greyboxed/runtime";',
    'import { rollInitialState } from "./sim/rules.ts";',
    "",
    'void import("@sebkas/greyboxed/runtime/touch-controls.css");',
    "",
    'const mount = document.getElementById("app");',
    "if (!mount) {",
    '  throw new Error("Missing #app mount element");',
    "}",
    "",
    "const initial = rollInitialState();",
    "await bootstrapGreyboxedApp(mount, {",
    "  seed: initial.seed,",
    "  loadWorkbench: (host) =>",
    '    import("@sebkas/greyboxed/workbench").then((mod) => mod.mountDevWorkbench(host)),',
    "});",
    "",
  ].join("\n");
}

function buildSimRulesTs(): string {
  return [
    'import { DEFAULT_SEED, type Seed, seed } from "@sebkas/greyboxed/contracts";',
    'import { SeededPrng } from "@sebkas/greyboxed/sim";',
    "",
    "interface InitialRoll {",
    "  readonly seed: Seed;",
    "  readonly value: number;",
    "}",
    "",
    "export function rollInitialState(inputSeed: number = DEFAULT_SEED): InitialRoll {",
    "  const typedSeed = seed(inputSeed);",
    "  const prng = new SeededPrng(typedSeed);",
    "  return {",
    "    seed: typedSeed,",
    "    value: prng.nextFloat(),",
    "  };",
    "}",
    "",
  ].join("\n");
}

function buildBaseFiles(appName: string, pm: PackageManager): ScaffoldFile[] {
  const files: ScaffoldFile[] = [
    { relativePath: "package.json", content: buildPackageJson(appName) },
  ];

  if (pm === "pnpm") {
    files.push({
      relativePath: "pnpm-workspace.yaml",
      content: [
        "allowBuilds:",
        '  "@ast-grep/cli": true',
        "permissions:",
        '  "@sebkas/greyboxed":',
        "    skills: true",
        "",
      ].join("\n"),
    });
  }

  files.push(
    {
      relativePath: "greyboxed.config.ts",
      content: [
        'import { defineConfig } from "@sebkas/greyboxed";',
        "",
        "export default defineConfig({",
        `  id: ${JSON.stringify(appName)},`,
        `  appName: ${JSON.stringify(appName)},`,
        "  agentRules: true,",
        '  levels: [{ id: "main", path: "./src/main.ts" }],',
        "});",
        "",
      ].join("\n"),
    },
    {
      relativePath: "tsconfig.json",
      content: `${[
        "{",
        '  "extends": "@sebkas/greyboxed/guardrails/tsconfig",',
        '  "compilerOptions": {',
        '    "lib": ["ES2023", "ES2026.TypedArrays", "DOM", "DOM.Iterable"],',
        '    "types": ["node", "vite/client"],',
        '    "allowImportingTsExtensions": true',
        "  },",
        '  "include": ["src/**/*.ts", "greyboxed.config.ts"]',
        "}",
      ].join("\n")}\n`,
    },
    {
      relativePath: "biome.json",
      content: `${[
        "{",
        '  "$schema": "https://biomejs.dev/schemas/2.6.12/schema.json",',
        '  "extends": ["@sebkas/greyboxed/guardrails/biome"]',
        "}",
      ].join("\n")}\n`,
    },
    { relativePath: ".gitignore", content: "node_modules\ndist\n.env\n.env.*\n" },
    { relativePath: "AGENTS.md", content: `${MANAGED_AGENT_RULES_BLOCK}\n` },
    {
      relativePath: "index.html",
      content: [
        "<!doctype html>",
        '<html lang="en">',
        "  <head>",
        '    <meta charset="UTF-8" />',
        '    <meta name="viewport" content="width=device-width, initial-scale=1.0" />',
        `    <title>${escapeHtml(appName)}</title>`,
        "  </head>",
        "  <body>",
        '    <main id="app"></main>',
        '    <script type="module" src="/src/main.ts"></script>',
        "  </body>",
        "</html>",
        "",
      ].join("\n"),
    },
    { relativePath: "src/main.ts", content: buildMainTs() },
    { relativePath: "src/sim/rules.ts", content: buildSimRulesTs() },
  );

  return files;
}

function buildFiles(
  appName: string,
  pm: PackageManager,
  withExamples: boolean,
): readonly ScaffoldFile[] {
  const files = buildBaseFiles(appName, pm);
  if (!withExamples) return files;
  files.push(
    {
      relativePath: "src/examples/courtyard.ts",
      content: `export interface LevelBox {\n  readonly id: string;\n  readonly size: readonly [number, number, number];\n}\n\nexport const COURTYARD_EXAMPLE: readonly LevelBox[] = [\n  { id: "floor", size: [24, 1, 24] },\n  { id: "pillar-north", size: [2, 4, 2] },\n];\n`,
    },
    {
      relativePath: "src/examples/hud.ts",
      content: `export function createHudLabel(text: string): HTMLElement {\n  const badge = document.createElement("span");\n  badge.className = "hud-badge";\n  badge.textContent = text;\n  return badge;\n}\n`,
    },
  );
  return files;
}

export async function scaffoldApp(input: ScaffoldInput): Promise<ScaffoldReport> {
  const pm: PackageManager = input.pm ?? "pnpm";
  const files = buildFiles(input.appName, pm, input.withExamples);
  if (!input.dryRun) {
    await Promise.all(
      files.map(async (file) => {
        const destination = path.join(input.targetDir, file.relativePath);
        await mkdir(path.dirname(destination), { recursive: true });
        await writeFile(destination, file.content, "utf8");
      }),
    );
  }
  return {
    dryRun: input.dryRun,
    targetDir: input.targetDir,
    pm,
    withExamples: input.withExamples,
    files: files.map((file) => file.relativePath),
    writtenCount: input.dryRun ? 0 : files.length,
  };
}
