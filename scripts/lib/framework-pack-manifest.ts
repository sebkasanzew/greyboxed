import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const FRAMEWORK_SUBPATHS = [
  "index",
  "contracts",
  "sim",
  "render-three",
  "workbench",
  "testing",
  "vite",
] as const;

export interface PublishPackageVersions {
  readonly version: string;
  readonly zod: string;
  readonly rapier: string;
  readonly statsGl: string;
  readonly three: string;
  readonly typesThree: string;
  readonly viteRange: string;
}

export function buildPublishPackageJson(versions: PublishPackageVersions): Record<string, unknown> {
  const exportsMap: Record<string, Record<string, string>> = {};
  for (const name of FRAMEWORK_SUBPATHS) {
    const key = name === "index" ? "." : `./${name}`;
    exportsMap[key] = {
      types: `./types/greyboxed/src/${name}.d.ts`,
      default: `./dist/${name}.js`,
    };
  }

  return {
    name: "greyboxed",
    version: versions.version,
    description:
      "Upgradable deterministic Web 3D framework with strict contracts, Rapier3D physics, Three.js WebGPU/WebGL2 rendering, and lazy Dev Workbench.",
    license: "MIT",
    type: "module",
    sideEffects: ["**/*.css"],
    files: ["dist", "types"],
    engines: {
      node: ">=24",
    },
    exports: exportsMap,
    dependencies: {
      "@dimforge/rapier3d-deterministic-compat": versions.rapier,
      "stats-gl": versions.statsGl,
      zod: versions.zod,
    },
    peerDependencies: {
      "@types/three": versions.typesThree,
      three: versions.three,
      vite: versions.viteRange,
    },
    peerDependenciesMeta: {
      "@types/three": { optional: true },
      vite: { optional: true },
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
  ];

  let next = source;
  for (const [pattern, target] of replacements) {
    next = next.replace(pattern, (_match, quote: string) => {
      return `${quote}${toPosixRelative(filePath, target)}${quote}`;
    });
  }
  return next;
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
      const updated = rewriteWorkspaceSpecifiers(source, fullPath, typesRoot);
      if (updated === source) {
        return 0;
      }
      await writeFile(fullPath, updated, "utf8");
      return 1;
    }),
  );
  return counts.reduce((sum, count) => sum + count, 0);
}
