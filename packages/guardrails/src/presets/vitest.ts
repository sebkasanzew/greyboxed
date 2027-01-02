export interface VitestPresetOptions {
  readonly environment?: "node" | "jsdom" | "happy-dom";
  readonly include?: readonly string[];
  readonly exclude?: readonly string[];
  readonly setupFiles?: readonly string[];
}

export interface VitestPresetConfig {
  readonly test: {
    readonly environment: "node" | "jsdom" | "happy-dom";
    readonly include: readonly string[];
    readonly exclude?: readonly string[];
    readonly setupFiles?: readonly string[];
  };
}

const DEFAULT_INCLUDE: readonly string[] = ["tests/**/*.test.ts", "src/**/*.test.ts"];

/** Builds a Vitest configuration preset with sensible defaults for greyboxed consumers. */
export function createVitestPreset(options: VitestPresetOptions = {}): VitestPresetConfig {
  return {
    test: {
      environment: options.environment ?? "node",
      include: [...(options.include ?? DEFAULT_INCLUDE)],
      ...(options.exclude !== undefined ? { exclude: [...options.exclude] } : {}),
      ...(options.setupFiles !== undefined ? { setupFiles: [...options.setupFiles] } : {}),
    },
  };
}
