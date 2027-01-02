import {
  DEFAULT_LEVEL_CONFIG,
  type LevelConfig,
  type LevelConfigInput,
  LevelConfigSchema,
} from "@greyboxed/contracts";
import type { LevelCatalogEntry } from "@greyboxed/runtime";
import { formatNodeName } from "./level-gltf/convention";
import { lintLevelSpatialHealth, type SpatialLintFinding } from "./level-spatial-lint";

export const SPAWN_NODE_ID = "SPAWN_PLAYER";

export type InspectedEntityKind = "spawn" | "static" | "trigger" | "platform" | "prop";

export interface OutlinerEntry {
  readonly id: string;
  readonly kind: InspectedEntityKind;
  readonly badge: string;
  readonly gltfName: string;
}

export const DEFAULT_BUILTIN_LEVELS: readonly LevelCatalogEntry[] = [
  {
    id: DEFAULT_LEVEL_CONFIG.id,
    label: DEFAULT_LEVEL_CONFIG.id,
    detail: "Default sandbox",
    level: DEFAULT_LEVEL_CONFIG,
  },
];

export interface EditorDocumentState {
  readonly draft: LevelConfigInput;
  readonly parsed: LevelConfig | null;
  readonly schemaValid: boolean;
  readonly schemaError: string | null;
  readonly lintFindings: readonly SpatialLintFinding[];
  readonly selectedId: string | null;
  readonly sourceLabel: string;
  readonly exportedJson: string;
}

/** Clones a parsed {@link LevelConfig} into a mutable {@link LevelConfigInput} editor draft. */
export function levelToDraft(level: LevelConfig): LevelConfigInput {
  return {
    id: level.id,
    groundHalfExtent: level.groundHalfExtent,
    gravityY: level.gravityY,
    playerSpawn: { ...level.playerSpawn },
    staticObjects: structuredClone([...level.staticObjects]),
    props: structuredClone([...level.props]),
    triggerVolumes: structuredClone([...level.triggerVolumes]),
    kinematicPlatforms: structuredClone([...level.kinematicPlatforms]),
  };
}

function collectAllEntityIds(draft: LevelConfigInput): Set<string> {
  return new Set([
    SPAWN_NODE_ID,
    ...draft.staticObjects.map((obj) => obj.id),
    ...(draft.triggerVolumes ?? []).map((tr) => tr.id),
    ...(draft.kinematicPlatforms ?? []).map((pl) => pl.id),
    ...draft.props.map((prop) => prop.id),
  ]);
}

/** Validates a level draft, computes spatial lint findings, and serializes exported JSON. */
export function evaluateDraft(
  draft: LevelConfigInput,
  selectedId: string | null,
  sourceLabel: string,
): EditorDocumentState {
  const result = LevelConfigSchema.safeParse(draft);
  const parsed = result.success ? result.data : null;
  const lintFindings = parsed !== null ? lintLevelSpatialHealth(parsed) : [];
  const allIds = collectAllEntityIds(draft);
  const safeSelected = selectedId !== null && allIds.has(selectedId) ? selectedId : null;
  const schemaError = result.success
    ? null
    : result.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("; ");
  return {
    draft,
    parsed,
    schemaValid: result.success,
    schemaError,
    lintFindings,
    selectedId: safeSelected,
    sourceLabel,
    exportedJson: JSON.stringify(draft, null, 2),
  };
}

/** Creates the initial {@link EditorDocumentState} selecting a preferred built-in level. */
export function createInitialEditorState(
  levels: readonly LevelCatalogEntry[] = DEFAULT_BUILTIN_LEVELS,
): EditorDocumentState {
  const initial =
    levels.find((entry) => entry.id === "courtyard") ??
    levels[1] ??
    levels[0] ??
    DEFAULT_BUILTIN_LEVELS[0];
  if (initial === undefined) {
    return evaluateDraft(
      levelToDraft(DEFAULT_LEVEL_CONFIG),
      null,
      `builtin:${DEFAULT_LEVEL_CONFIG.id}`,
    );
  }
  return evaluateDraft(levelToDraft(initial.level), null, `builtin:${initial.id}`);
}

/** Loads a built-in level by ID into a fresh {@link EditorDocumentState}. */
export function loadBuiltinLevel(
  state: EditorDocumentState,
  levelId: string,
  levels: readonly LevelCatalogEntry[] = DEFAULT_BUILTIN_LEVELS,
): EditorDocumentState {
  const match = levels.find((entry) => entry.id === levelId);
  if (match === undefined) {
    return state;
  }
  return evaluateDraft(levelToDraft(match.level), null, `builtin:${match.id}`);
}

/** Collects ordered outliner entries for spawn, static objects, triggers, platforms, and props. */
export function collectOutlinerEntries(state: EditorDocumentState): readonly OutlinerEntry[] {
  const { staticObjects, triggerVolumes = [], kinematicPlatforms = [], props } = state.draft;
  return [
    { id: SPAWN_NODE_ID, kind: "spawn", badge: "SP", gltfName: SPAWN_NODE_ID },
    ...staticObjects.map(
      (obj): OutlinerEntry => ({
        id: obj.id,
        kind: "static",
        badge: "COL",
        gltfName: formatNodeName("static", obj.id),
      }),
    ),
    ...triggerVolumes.map(
      (tr): OutlinerEntry => ({
        id: tr.id,
        kind: "trigger",
        badge: `TR:${tr.kind[0]?.toUpperCase() ?? "T"}`,
        gltfName: formatNodeName("trigger", tr.id, tr.kind),
      }),
    ),
    ...kinematicPlatforms.map(
      (pl): OutlinerEntry => ({
        id: pl.id,
        kind: "platform",
        badge: "PLAT",
        gltfName: formatNodeName("platform", pl.id),
      }),
    ),
    ...props.map(
      (pr): OutlinerEntry => ({
        id: pr.id,
        kind: "prop",
        badge: pr.visual.shape === "glb" ? "GLB" : "PROP",
        gltfName: formatNodeName("prop", pr.id),
      }),
    ),
  ];
}

/** Returns a copy of `state` with `selectedId` updated if the entity exists in the draft. */
export function selectEntity(state: EditorDocumentState, id: string | null): EditorDocumentState {
  const allIds = collectAllEntityIds(state.draft);
  const safeId = id !== null && allIds.has(id) ? id : null;
  return { ...state, selectedId: safeId };
}

/** Parses and schema-validates an uploaded level JSON string into an {@link EditorDocumentState}. */
export function parseUploadedLevelJson(
  rawText: string,
  filename: string,
): { readonly state: EditorDocumentState | null; readonly error: string | null } {
  let rawJson: unknown;
  try {
    rawJson = JSON.parse(rawText);
  } catch (error: unknown) {
    return {
      state: null,
      error: `Invalid JSON in ${filename}: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
  const result = LevelConfigSchema.safeParse(rawJson);
  if (!result.success) {
    const details = result.error.issues
      .slice(0, 3)
      .map((issue) => `${issue.path.join(".") || "root"}: ${issue.message}`)
      .join("; ");
    return { state: null, error: `Schema error in ${filename}: ${details}` };
  }
  return {
    state: evaluateDraft(levelToDraft(result.data), null, `json:${filename}`),
    error: null,
  };
}
