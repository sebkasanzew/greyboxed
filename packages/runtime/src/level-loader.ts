import {
  LevelColliderManifestSchema,
  type LevelConfig,
  type LevelConfigInput,
  LevelConfigSchema,
  mergeColliderManifestIntoLevel,
} from "@greyboxed/contracts";

export interface LoadRuntimeLevelOptions {
  readonly manifestUrl?: string;
  readonly manifestOptional?: boolean;
  readonly fetchFn?: typeof fetch;
}

/** Parses a base level and optionally merges an external collider manifest JSON over HTTP. */
export async function loadRuntimeLevel(
  baseLevel: LevelConfigInput,
  options: LoadRuntimeLevelOptions = {},
): Promise<LevelConfig> {
  const parsedBase = LevelConfigSchema.parse(baseLevel);
  if (options.manifestUrl === undefined) {
    return parsedBase;
  }

  const fetchImpl = options.fetchFn ?? globalThis.fetch;
  const manifestOptional = options.manifestOptional ?? true;
  const response = await fetchImpl(options.manifestUrl);

  if (response.status === 404 && manifestOptional) {
    return parsedBase;
  }
  if (!response.ok) {
    throw new Error(
      `Failed to fetch level collider manifest ${options.manifestUrl}: HTTP ${String(response.status)}`,
    );
  }

  const rawManifest: unknown = await response.json();
  const manifest = LevelColliderManifestSchema.parse(rawManifest);
  return mergeColliderManifestIntoLevel(parsedBase, manifest);
}
