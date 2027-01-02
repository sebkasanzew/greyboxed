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
            preview: "vite preview",
            typecheck: "tsc --noEmit",
          },
          dependencies: {
            "@greyboxed/contracts": "0.1.0",
            "@greyboxed/render-three": "0.1.0",
            "@greyboxed/sim": "0.1.0",
          },
          devDependencies: {
            typescript: "7.1.2",
            vite: "8.4.6",
          },
        },
        null,
        2,
      )}\n`,
    },
    {
      relativePath: "tsconfig.json",
      content: `${JSON.stringify(
        {
          compilerOptions: {
            target: "ES2023",
            module: "ESNext",
            moduleResolution: "Bundler",
            strict: true,
            noEmit: true,
            skipLibCheck: true,
            verbatimModuleSyntax: true,
            erasableSyntaxOnly: true,
          },
          include: ["src/**/*.ts"],
        },
        null,
        2,
      )}\n`,
    },
    {
      relativePath: "vite.config.ts",
      content: `import { defineConfig } from "vite";\n\nexport default defineConfig({\n  build: { target: "es2023" },\n  worker: { format: "es" },\n});\n`,
    },
    {
      relativePath: "index.html",
      content: `<!doctype html>\n<html lang="en">\n  <head>\n    <meta charset="UTF-8" />\n    <meta name="viewport" content="width=device-width, initial-scale=1.0" />\n    <title>${appName}</title>\n    <link rel="stylesheet" href="/src/styles.css" />\n  </head>\n  <body>\n    <main id="app"></main>\n    <script type="module" src="/src/main.ts"></script>\n  </body>\n</html>\n`,
    },
    {
      relativePath: "src/main.ts",
      content: `import { bootGame } from "./game.ts";\n\nconst root = document.getElementById("app");\nif (!root) {\n  throw new Error("Missing #app mount element");\n}\nbootGame(root);\n`,
    },
    {
      relativePath: "src/game.ts",
      content: `export interface BootHandle {\n  readonly title: string;\n  readonly dispose: () => void;\n}\n\nexport function bootGame(root: HTMLElement): BootHandle {\n  const title = "${appName}";\n  const status = document.createElement("p");\n  status.textContent = \`\${title} ready — wire @greyboxed/sim and @greyboxed/render-three here.\`;\n  root.replaceChildren(status);\n  return {\n    title,\n    dispose: () => {\n      root.replaceChildren();\n    },\n  };\n}\n`,
    },
    {
      relativePath: "src/styles.css",
      content: `:root {\n  color-scheme: dark;\n  font-family: ui-sans-serif, system-ui, sans-serif;\n}\n\nbody {\n  margin: 0;\n  display: grid;\n  min-height: 100vh;\n  place-items: center;\n  background: #0d1117;\n  color: #e6edf3;\n}\n`,
    },
    {
      relativePath: ".gitignore",
      content: "node_modules\ndist\n.env\n.env.*\n",
    },
    {
      relativePath: "README.md",
      content: `# ${appName}\n\nScaffolded by \`create-greyboxed\`.\n\n\`\`\`sh\npnpm install\npnpm dev\n\`\`\`\n`,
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
