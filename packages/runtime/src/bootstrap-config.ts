import {
  DEFAULT_LEVEL_CONFIG,
  parseClientEnv,
  type RenderBackendPreference,
  type Seed,
  type SimRuntimePreference,
} from "@greyboxed/contracts";
import type { LevelCatalogEntry } from "./dev-host-types";

const DEFAULT_MANIFEST_URL = "/assets/colliders.manifest.json";

const DEFAULT_LEVEL_ENTRIES: readonly LevelCatalogEntry[] = [
  {
    id: DEFAULT_LEVEL_CONFIG.id,
    label: DEFAULT_LEVEL_CONFIG.id,
    detail: "Default sandbox",
    level: DEFAULT_LEVEL_CONFIG,
  },
];

export interface BootstrapConfigInput {
  readonly levels?: readonly LevelCatalogEntry[];
  readonly seed?: Seed;
  readonly runtime?: SimRuntimePreference;
  readonly backend?: RenderBackendPreference;
  readonly debug?: boolean;
  readonly manifestUrl?: string;
}

export function resolveBootstrapConfig(options: BootstrapConfigInput) {
  const env = parseClientEnv(import.meta.env);
  const levelEntries = options.levels ?? DEFAULT_LEVEL_ENTRIES;
  return {
    seed: options.seed ?? env.VITE_DEFAULT_SEED,
    runtime: options.runtime ?? env.VITE_SIM_RUNTIME,
    backend: options.backend ?? env.VITE_RENDER_BACKEND,
    debug: options.debug ?? env.VITE_GAME_DEBUG,
    manifestUrl: options.manifestUrl ?? DEFAULT_MANIFEST_URL,
    levelEntries,
    levels: levelEntries.map((entry) => entry.level),
  };
}
