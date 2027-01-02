import path from "node:path";

export interface PackagedPresetPaths {
  readonly packageRoot: string;
  readonly oxlintPreset: string;
  readonly biomePreset: string;
  readonly tsconfigPreset: string;
  readonly sgConfig: string;
  readonly rulesDir: string;
}

export function resolvePackagedPresetPaths(): PackagedPresetPaths {
  const packageRoot = path.resolve(import.meta.dirname, "..");
  return {
    packageRoot,
    oxlintPreset: path.join(packageRoot, "presets", "oxlint.preset.json"),
    biomePreset: path.join(packageRoot, "presets", "biome.preset.json"),
    tsconfigPreset: path.join(packageRoot, "presets", "tsconfig.preset.json"),
    sgConfig: path.join(packageRoot, "sgconfig.yml"),
    rulesDir: path.join(packageRoot, "rules"),
  };
}
