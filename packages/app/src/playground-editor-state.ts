import { type LevelConfig, type LevelConfigInput, LevelConfigSchema } from "@greyboxed/contracts";
import { LEVEL_CATALOG } from "./level-catalog";
import { formatNodeName } from "./level-gltf/convention";
import { COURTYARD_SAMPLE_LEVEL } from "./level-gltf/courtyard-sample";
import { lintLevelSpatialHealth, type SpatialLintFinding } from "./level-spatial-lint";

export const SPAWN_NODE_ID = "SPAWN_PLAYER";

export type InspectedEntityKind = "spawn" | "static" | "trigger" | "platform" | "prop";

interface OutlinerEntry {
  readonly id: string;
  readonly kind: InspectedEntityKind;
  readonly badge: string;
  readonly gltfName: string;
}

interface BuiltinLevelEntry {
  readonly id: string;
  readonly label: string;
  readonly detail: string;
  readonly level: LevelConfig;
}

const LEVEL_DETAILS: Readonly<Record<string, string>> = {
  "greybox-level": "Default sandbox",
  "stepping-stones": "Jump course",
  "courtyard-pillars": "Pillars & sightlines",
};

export const BUILTIN_LEVELS: readonly BuiltinLevelEntry[] = [
  {
    id: COURTYARD_SAMPLE_LEVEL.id,
    label: "Courtyard",
    detail: "5S · 3T · 1P · 2D",
    level: COURTYARD_SAMPLE_LEVEL,
  },
  ...LEVEL_CATALOG.map((level) => ({
    id: level.id,
    label: level.id,
    detail: LEVEL_DETAILS[level.id] ?? "Built-in level",
    level,
  })),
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

export function createInitialEditorState(): EditorDocumentState {
  return evaluateDraft(
    levelToDraft(COURTYARD_SAMPLE_LEVEL),
    null,
    `builtin:${COURTYARD_SAMPLE_LEVEL.id}`,
  );
}

export function loadBuiltinLevel(state: EditorDocumentState, levelId: string): EditorDocumentState {
  const match = BUILTIN_LEVELS.find((entry) => entry.id === levelId);
  if (match === undefined) {
    return state;
  }
  return evaluateDraft(levelToDraft(match.level), null, `builtin:${match.id}`);
}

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

export function selectEntity(state: EditorDocumentState, id: string | null): EditorDocumentState {
  const allIds = collectAllEntityIds(state.draft);
  const safeId = id !== null && allIds.has(id) ? id : null;
  return { ...state, selectedId: safeId };
}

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
