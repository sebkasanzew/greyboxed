import { DEFAULT_LEVEL_CONFIG, type LevelConfig } from "@greyboxed/contracts";
import { EXAMPLE_LEVEL_DEFINITIONS, EXAMPLE_LEVELS } from "./example-levels";

interface LevelCatalogEntry {
  readonly id: string;
  readonly label: string;
  readonly detail: string;
  readonly level: LevelConfig;
}

export const LEVEL_CATALOG: readonly [LevelConfig, ...LevelConfig[]] = [
  DEFAULT_LEVEL_CONFIG,
  ...EXAMPLE_LEVELS,
];

export const LEVEL_CATALOG_ENTRIES: readonly [LevelCatalogEntry, ...LevelCatalogEntry[]] = [
  {
    id: DEFAULT_LEVEL_CONFIG.id,
    label: DEFAULT_LEVEL_CONFIG.id,
    detail: "Default sandbox",
    level: DEFAULT_LEVEL_CONFIG,
  },
  ...EXAMPLE_LEVEL_DEFINITIONS.map((entry) => ({
    id: entry.level.id,
    label: entry.label,
    detail: entry.detail,
    level: entry.level,
  })),
];
