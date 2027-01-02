import { existsSync } from "node:fs";
import path from "node:path";

export interface PackagedPresetPaths {
  readonly packageRoot: string;
  readonly oxlintPreset: string;
  readonly biomePreset: string;
  readonly tsconfigPreset: string;
  readonly fallowPreset: string;
  readonly sgConfig: string;
  readonly rulesDir: string;
}

function findPackageRoot(startDir: string): string {
  let current = startDir;
  for (let depth = 0; depth < 4; depth += 1) {
    if (existsSync(path.join(current, "presets", "oxlint.preset.json"))) {
      return current;
    }
    const parent = path.dirname(current);
    if (parent === current) break;
    current = parent;
  }
  return path.resolve(startDir, "..");
}

/** Resolves filesystem paths to the packaged guardrails presets and ast-grep rules. */
export function resolvePackagedPresetPaths(): PackagedPresetPaths {
  const packageRoot = findPackageRoot(import.meta.dirname);
  return {
    packageRoot,
    oxlintPreset: path.join(packageRoot, "presets", "oxlint.preset.json"),
    biomePreset: path.join(packageRoot, "presets", "biome.preset.json"),
    tsconfigPreset: path.join(packageRoot, "presets", "tsconfig.preset.json"),
    fallowPreset: path.join(packageRoot, "presets", "fallow.preset.json"),
    sgConfig: path.join(packageRoot, "sgconfig.yml"),
    rulesDir: path.join(packageRoot, "rules"),
  };
}
