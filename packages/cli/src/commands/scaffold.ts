import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

export interface ScaffoldInput {
  readonly appName: string;
  readonly targetDir: string;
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
  readonly withExamples: boolean;
  readonly files: readonly string[];
  readonly writtenCount: number;
}

function buildFiles(appName: string, withExamples: boolean): readonly ScaffoldFile[] {
  const files: ScaffoldFile[] = [
    {
      relativePath: "package.json",
      content: `${JSON.stringify(
        {
          name: appName,
          version: "0.1.0",
          private: true,
          type: "module",
          scripts: {
            dev: "vite",
            build: "vite build",
            check: "greyboxed check --fast",
            "check:full": "greyboxed check --full",
            typecheck: "tsc --noEmit",
          },
          dependencies: {
            greyboxed: "0.1.0",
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
      )}\n`,
    },
    {
      relativePath: "greyboxed.config.ts",
      content: `import { defineConfig } from "greyboxed";\n\nexport default defineConfig({\n  id: "${appName}",\n  appName: "${appName}",\n  levels: [{ id: "main", path: "./src/main.ts" }],\n});\n`,
    },
    {
      relativePath: "vite.config.ts",
      content: `import { greyboxedVitePlugin } from "greyboxed/vite";\nimport { defineConfig } from "vite";\nimport config from "./greyboxed.config.ts";\n\nexport default defineConfig({\n  plugins: [greyboxedVitePlugin({ config })],\n});\n`,
    },
    {
      relativePath: "tsconfig.json",
      content: `${[
        "{",
        '  "extends": "greyboxed/guardrails/tsconfig",',
        '  "compilerOptions": {',
        '    "lib": ["ES2023", "ES2026.TypedArrays", "DOM", "DOM.Iterable"],',
        '    "types": ["node"],',
        '    "allowImportingTsExtensions": true',
        "  },",
        '  "include": ["src/**/*.ts", "greyboxed.config.ts", "vite.config.ts", "fallow.config.ts"]',
        "}",
      ].join("\n")}\n`,
    },
    {
      relativePath: "biome.json",
      content: `${[
        "{",
        '  "$schema": "https://biomejs.dev/schemas/2.6.12/schema.json",',
        '  "extends": ["greyboxed/guardrails/biome"]',
        "}",
      ].join("\n")}\n`,
    },
    {
      relativePath: "fallow.config.ts",
      content: `import { defineConfig } from "fallow/config";\nimport { createFallowPreset } from "greyboxed/guardrails/fallow";\n\nconst preset = createFallowPreset({\n  entry: ["src/main.ts"],\n  supportEntry: ["vite.config.ts", "greyboxed.config.ts"],\n});\n\nexport default defineConfig({\n  entry: [...preset.entry],\n  supportEntry: [...preset.supportEntry],\n  ignorePatterns: [...preset.ignorePatterns],\n  ignoreDependencies: ["zod"],\n  duplication: preset.duplication,\n  health: preset.health,\n  boundaries: preset.boundaries,\n});\n`,
    },
    {
      relativePath: "index.html",
      content: `<!doctype html>\n<html lang="en">\n  <head>\n    <meta charset="UTF-8" />\n    <meta name="viewport" content="width=device-width, initial-scale=1.0" />\n    <title>${appName}</title>\n  </head>\n  <body>\n    <main id="app"></main>\n    <script type="module" src="/src/main.ts"></script>\n  </body>\n</html>\n`,
    },
    {
      relativePath: ".gitignore",
      content: "node_modules\ndist\n.env\n.env.*\n",
    },
    {
      relativePath: "src/sim/rules.ts",
      content: `import { DEFAULT_SEED, type Seed, seed } from "greyboxed/contracts";\nimport { SeededPrng } from "greyboxed/sim";\n\ninterface InitialRoll {\n  readonly seed: Seed;\n  readonly value: number;\n}\n\nexport function rollInitialState(inputSeed: number = DEFAULT_SEED): InitialRoll {\n  const typedSeed = seed(inputSeed);\n  const prng = new SeededPrng(typedSeed);\n  return {\n    seed: typedSeed,\n    value: prng.nextFloat(),\n  };\n}\n`,
    },
    {
      relativePath: "src/main.ts",
      content: `import { DEFAULT_LEVEL_CONFIG, FIXED_TIMESTEP_SECONDS, seconds } from "greyboxed/contracts";\nimport { createThreeView } from "greyboxed/render-three";\nimport { createInputFrame, EMPTY_INTENT, SimulationWorld } from "greyboxed/sim";\nimport { rollInitialState } from "./sim/rules.ts";\n\nasync function boot(): Promise<void> {\n  const root = document.getElementById("app");\n  if (!root) {\n    throw new Error("Missing #app mount element");\n  }\n\n  const canvas = document.createElement("canvas");\n  canvas.style.width = "100vw";\n  canvas.style.height = "100vh";\n  canvas.style.display = "block";\n  root.replaceChildren(canvas);\n\n  const initial = rollInitialState();\n  const world = await SimulationWorld.create({ seed: initial.seed });\n  const view = await createThreeView({\n    canvas,\n    level: DEFAULT_LEVEL_CONFIG,\n    backend: "auto",\n  });\n\n  const output = world.step(createInputFrame(world.getSnapshot().tick, EMPTY_INTENT));\n  view.resize(window.innerWidth, window.innerHeight);\n  view.applyFrame({\n    tick: output.snapshot.tick,\n    alpha: 1,\n    dtSeconds: seconds(FIXED_TIMESTEP_SECONDS),\n    entities: output.snapshot.entities,\n    events: output.events,\n  });\n}\n\nvoid boot();\n`,
    },
  ];

  if (withExamples) {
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
  }

  return files;
}

export async function scaffoldApp(input: ScaffoldInput): Promise<ScaffoldReport> {
  const files = buildFiles(input.appName, input.withExamples);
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
    withExamples: input.withExamples,
    files: files.map((file) => file.relativePath),
    writtenCount: input.dryRun ? 0 : files.length,
  };
}
