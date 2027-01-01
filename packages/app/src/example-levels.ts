// fallow-ignore-file boundary-violation
// Optional template discovery: only this file globs ../examples/levels/*.ts so core app files stay isolated.
import type { LevelConfig } from "@greyboxed/contracts";

export interface ExampleLevelDefinition {
  readonly level: LevelConfig;
  readonly label: string;
  readonly detail: string;
  readonly features?: readonly string[];
}

interface ExampleLevelModule {
  readonly exampleLevel?: ExampleLevelDefinition;
}

export function collectExampleLevels(
  modules: Readonly<Record<string, ExampleLevelModule>>,
): readonly ExampleLevelDefinition[] {
  return Object.values(modules)
    .flatMap((mod) => (mod.exampleLevel !== undefined ? [mod.exampleLevel] : []))
    .toSorted((a, b) => a.level.id.localeCompare(b.level.id));
}

const exampleLevelModules = import.meta.glob<ExampleLevelModule>("../examples/levels/*.ts", {
  eager: true,
});

export const EXAMPLE_LEVEL_DEFINITIONS: readonly ExampleLevelDefinition[] =
  collectExampleLevels(exampleLevelModules);

export const EXAMPLE_LEVELS: readonly LevelConfig[] = EXAMPLE_LEVEL_DEFINITIONS.map(
  (entry) => entry.level,
);
