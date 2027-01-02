import { existsSync } from "node:fs";
import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const FRAMEWORK_SUBPATHS = [
  "index",
  "contracts",
  "sim",
  "render-three",
  "runtime",
  "ui",
  "workbench",
  "testing",
  "vite",
] as const;

export const UMBRELLA_PACKAGE_NAME = "@sebkas/greyboxed";
export const CREATE_PACKAGE_NAME = "@sebkas/create-greyboxed";
export const REPOSITORY_URL = "git+https://github.com/sebkasanzew/greyboxed.git";

export interface PublishPackageVersions {
  readonly version: string;
  readonly zod: string;
  readonly rapier: string;
  readonly statsGl: string;
  readonly uiSdkCore: string;
  readonly uiSdkWeb: string;
  readonly gltfTransformCore: string;
  readonly three: string;
  readonly typesThree: string;
  readonly vite: string;
  readonly ink: string;
  readonly react: string;
}

export function buildPublishPackageJson(versions: PublishPackageVersions): Record<string, unknown> {
  const exportsMap: Record<string, Record<string, string> | string> = {};
  for (const name of FRAMEWORK_SUBPATHS) {
    const key = name === "index" ? "." : `./${name}`;
    exportsMap[key] = {
      types: `./dist/types/greyboxed/src/${name}.d.ts`,
      default: `./dist/${name}.js`,
    };
  }

  exportsMap["./ui/select-control.css"] = "./dist/css/select-control.css";
  exportsMap["./runtime/touch-controls.css"] = "./dist/css/touch-controls.css";
  exportsMap["./workbench/tokens.css"] = "./dist/css/tokens.css";
  exportsMap["./workbench/workbench.css"] = "./dist/css/workbench.css";
  exportsMap["./guardrails"] = {
    types: "./dist/guardrails/index.d.ts",
    default: "./dist/guardrails/index.js",
  };
  exportsMap["./guardrails/fallow"] = {
    types: "./dist/guardrails/presets/fallow.d.ts",
    default: "./dist/guardrails/presets/fallow.js",
  };
  exportsMap["./guardrails/vitest"] = {
    types: "./dist/guardrails/presets/vitest.d.ts",
    default: "./dist/guardrails/presets/vitest.js",
  };
  exportsMap["./guardrails/oxlint"] = "./presets/oxlint.preset.json";
  exportsMap["./guardrails/biome"] = "./presets/biome.preset.json";
  exportsMap["./guardrails/tsconfig"] = "./presets/tsconfig.preset.json";
  exportsMap["./guardrails/rules"] = "./sgconfig.yml";
  exportsMap["./guardrails/rules/*"] = "./rules/*";

  return {
    name: UMBRELLA_PACKAGE_NAME,
    version: versions.version,
    description:
      "Upgradable deterministic Web 3D framework with strict contracts, Rapier3D physics, Three.js WebGPU/WebGL2 rendering, runtime, UI, lazy Dev Workbench, CLI, guardrails, docs, and agent skills.",
    license: "MIT",
    repository: {
      type: "git",
      url: REPOSITORY_URL,
    },
    homepage: "https://github.com/sebkasanzew/greyboxed#readme",
    bugs: {
      url: "https://github.com/sebkasanzew/greyboxed/issues",
    },
    publishConfig: {
      access: "public",
    },
    type: "module",
    sideEffects: ["**/*.css"],
    bin: {
      greyboxed: "./dist/bin/greyboxed.js",
      gb: "./dist/bin/greyboxed.js",
    },
    files: ["dist", "presets", "rules", "sgconfig.yml", "skills", "docs"],
    engines: {
      node: ">=24",
    },
    exports: exportsMap,
    dependencies: {
      "@dimforge/rapier3d-deterministic-compat": versions.rapier,
      "@gltf-transform/core": versions.gltfTransformCore,
      "@ui-sdk/core": versions.uiSdkCore,
      "@ui-sdk/web": versions.uiSdkWeb,
      ink: versions.ink,
      react: versions.react,
      "stats-gl": versions.statsGl,
      zod: versions.zod,
    },
    peerDependencies: {
      three: versions.three,
      "@types/three": versions.typesThree,
      vite: versions.vite,
    },
    peerDependenciesMeta: {
      three: { optional: true },
      "@types/three": { optional: true },
      vite: { optional: true },
    },
  };
}

export function buildCreatePackageJson(versions: {
  readonly version: string;
  readonly ink: string;
  readonly react: string;
}): Record<string, unknown> {
  return {
    name: CREATE_PACKAGE_NAME,
    version: versions.version,
    description: "Scaffold a minimal thin consumer @sebkas/greyboxed Web 3D application.",
    license: "MIT",
    repository: {
      type: "git",
      url: REPOSITORY_URL,
      directory: "packages/create-greyboxed",
    },
    homepage: "https://github.com/sebkasanzew/greyboxed#readme",
    bugs: {
      url: "https://github.com/sebkasanzew/greyboxed/issues",
    },
    publishConfig: {
      access: "public",
    },
    type: "module",
    bin: {
      "create-greyboxed": "./dist/index.js",
    },
    exports: {
      ".": {
        types: "./dist/index.d.ts",
        default: "./dist/index.js",
      },
    },
    files: ["dist"],
    engines: {
      node: ">=24",
    },
    dependencies: {
      ink: versions.ink,
      react: versions.react,
    },
  };
}

function toPosixRelative(fromFile: string, targetFile: string): string {
  const rel = path.posix.relative(
    path.posix.dirname(fromFile.split(path.sep).join("/")),
    targetFile.split(path.sep).join("/"),
  );
  return rel.startsWith(".") ? rel : `./${rel}`;
}

function rewriteWorkspaceSpecifiers(source: string, filePath: string, typesRoot: string): string {
  const replacements: readonly (readonly [RegExp, string])[] = [
    [/(["'])@greyboxed\/contracts\/testing\1/g, path.join(typesRoot, "contracts/testing/index.js")],
    [/(["'])@greyboxed\/contracts\1/g, path.join(typesRoot, "contracts/src/index.js")],
    [/(["'])@greyboxed\/sim\1/g, path.join(typesRoot, "sim/src/index.js")],
    [/(["'])@greyboxed\/render-three\1/g, path.join(typesRoot, "render-three/src/index.js")],
    [/(["'])@greyboxed\/runtime\1/g, path.join(typesRoot, "runtime/src/index.js")],
    [/(["'])@greyboxed\/ui\1/g, path.join(typesRoot, "ui/src/index.js")],
    [/(["'])@greyboxed\/workbench\1/g, path.join(typesRoot, "workbench/src/index.js")],
  ];

  let next = source;
  for (const [pattern, target] of replacements) {
    next = next.replace(pattern, (_match, quote: string) => {
      return `${quote}${toPosixRelative(filePath, target)}${quote}`;
    });
  }
  return next;
}

function rewriteRelativeExtensionlessImports(source: string, filePath: string): string {
  const dir = path.dirname(filePath);
  return source.replace(
    /((?:from|import\s*\(?)\s*["'])(\.\.?\/[^"']+)(["'])/g,
    (full, prefix: string, specifier: string, suffix: string) => {
      if (/\.(?:[cm]?js|[cm]?ts|json|css)$/.test(specifier)) {
        return full;
      }
      const targetFile = path.resolve(dir, specifier);
      if (existsSync(`${targetFile}.d.ts`)) {
        return `${prefix}${specifier}.js${suffix}`;
      }
      if (existsSync(path.join(targetFile, "index.d.ts"))) {
        return `${prefix}${specifier}/index.js${suffix}`;
      }
      return full;
    },
  );
}

export async function rewriteDeclarationTree(dir: string, typesRoot: string): Promise<number> {
  const entries = await readdir(dir, { withFileTypes: true });
  const counts = await Promise.all(
    entries.map(async (entry) => {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        return rewriteDeclarationTree(fullPath, typesRoot);
      }
      if (!entry.name.endsWith(".d.ts")) {
        return 0;
      }
      const source = await readFile(fullPath, "utf8");
      const withWorkspaces = rewriteWorkspaceSpecifiers(source, fullPath, typesRoot);
      const updated = rewriteRelativeExtensionlessImports(withWorkspaces, fullPath);
      if (updated === source) {
        return 0;
      }
      await writeFile(fullPath, updated, "utf8");
      return 1;
    }),
  );
  return counts.reduce((sum, count) => sum + count, 0);
}
