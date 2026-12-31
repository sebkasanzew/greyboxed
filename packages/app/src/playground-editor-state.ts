import {
  DEFAULT_LEVEL_CONFIG,
  type LevelConfig,
  type LevelConfigInput,
  LevelConfigSchema,
} from "@greyboxed/contracts";
import {
  CRATE_ASSET_URL,
  CRATE_COLLIDER_HALF_EXTENTS,
  generateProceduralLevel,
  lintLevelSpatialHealth,
  type ProceduralLevelPreset,
  type SpatialLintFinding,
} from "./level-procedural-gen";

export type AddObjectKind = "platform" | "pillar" | "box" | "sphere" | "crate";

export interface EditorDocumentState {
  readonly draft: LevelConfigInput;
  readonly parsed: LevelConfig | null;
  readonly schemaValid: boolean;
  readonly schemaError: string | null;
  readonly lintFindings: readonly SpatialLintFinding[];
  readonly selectedId: string | null;
  readonly gridSnap: 0.5 | 1.0;
  readonly exportedJson: string;
}

export function levelToDraft(level: LevelConfig): LevelConfigInput {
  return {
    id: level.id,
    groundHalfExtent: level.groundHalfExtent,
    gravityY: level.gravityY,
    playerSpawn: { ...level.playerSpawn },
    staticObjects: level.staticObjects.map((obj) => ({
      id: obj.id,
      position: { ...obj.position },
      rotation: { ...obj.rotation },
      collider: structuredClone(obj.collider),
      visual: structuredClone(obj.visual),
    })),
    props: level.props.map((prop) => ({
      id: prop.id,
      position: { ...prop.position },
      ...(prop.randomXz !== undefined ? { randomXz: { ...prop.randomXz } } : {}),
      collider: structuredClone(prop.collider),
      visual: structuredClone(prop.visual),
    })),
  };
}

export function evaluateDraft(
  draft: LevelConfigInput,
  selectedId: string | null,
  gridSnap: 0.5 | 1.0,
): EditorDocumentState {
  const result = LevelConfigSchema.safeParse(draft);
  const parsed = result.success ? result.data : null;
  const lintFindings = parsed !== null ? lintLevelSpatialHealth(parsed) : [];
  const allIds = new Set([
    ...draft.staticObjects.map((obj) => obj.id),
    ...draft.props.map((prop) => prop.id),
  ]);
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
    gridSnap,
    exportedJson: JSON.stringify(draft, null, 2),
  };
}

export function createInitialEditorState(): EditorDocumentState {
  return evaluateDraft(levelToDraft(DEFAULT_LEVEL_CONFIG), null, 0.5);
}

export function applyPreset(
  state: EditorDocumentState,
  preset: ProceduralLevelPreset,
  seedNumber: number,
): EditorDocumentState {
  const level = generateProceduralLevel(preset, seedNumber);
  return evaluateDraft(levelToDraft(level), null, state.gridSnap);
}

function nextUniqueId(draft: LevelConfigInput, prefix: string): string {
  const taken = new Set([
    ...draft.staticObjects.map((obj) => obj.id),
    ...draft.props.map((prop) => prop.id),
  ]);
  let index = 1;
  while (taken.has(`${prefix}-${index}`)) {
    index += 1;
  }
  return `${prefix}-${index}`;
}

export function snapValue(value: number, step: number): number {
  return Math.round(value / step) * step;
}

export function addObjectToState(
  state: EditorDocumentState,
  kind: AddObjectKind,
): EditorDocumentState {
  const id = nextUniqueId(state.draft, kind);
  if (kind === "platform" || kind === "pillar") {
    const isPillar = kind === "pillar";
    const halfExtents = isPillar ? { x: 0.6, y: 1.0, z: 0.6 } : { x: 1.5, y: 0.25, z: 1.5 };
    const pos = isPillar ? { x: 3, y: 1.0, z: 0 } : { x: 0, y: 1.0, z: -3 };
    const colorHex = isPillar ? 0x64748b : 0x3b82f6;
    const obj = {
      id,
      position: pos,
      collider: { shape: "box" as const, halfExtents },
      visual: { shape: "box" as const, halfExtents, colorHex },
    };
    return evaluateDraft(
      { ...state.draft, staticObjects: [...state.draft.staticObjects, obj] },
      id,
      state.gridSnap,
    );
  }
  const propMap: Record<"box" | "sphere" | "crate", LevelConfigInput["props"][number]> = {
    crate: {
      id,
      position: { x: 0, y: CRATE_COLLIDER_HALF_EXTENTS.y, z: 0 },
      collider: { shape: "box", halfExtents: { ...CRATE_COLLIDER_HALF_EXTENTS } },
      visual: { shape: "glb", url: CRATE_ASSET_URL, scale: { x: 1, y: 1, z: 1 } },
    },
    sphere: {
      id,
      position: { x: 1, y: 0.5, z: 0 },
      collider: { shape: "sphere", radius: 0.5 },
      visual: { shape: "sphere", radius: 0.5, colorHex: 0xec4899 },
    },
    box: {
      id,
      position: { x: -1, y: 0.55, z: 0 },
      collider: { shape: "box", halfExtents: { x: 0.55, y: 0.55, z: 0.55 } },
      visual: { shape: "box", halfExtents: { x: 0.55, y: 0.55, z: 0.55 }, colorHex: 0xf59e0b },
    },
  };
  return evaluateDraft(
    { ...state.draft, props: [...state.draft.props, propMap[kind]] },
    id,
    state.gridSnap,
  );
}

export function deleteSelected(state: EditorDocumentState): EditorDocumentState {
  if (state.selectedId === null) {
    return state;
  }
  const nextDraft: LevelConfigInput = {
    ...state.draft,
    staticObjects: state.draft.staticObjects.filter((obj) => obj.id !== state.selectedId),
    props: state.draft.props.filter((prop) => prop.id !== state.selectedId),
  };
  return evaluateDraft(nextDraft, null, state.gridSnap);
}

export function duplicateSelected(state: EditorDocumentState): EditorDocumentState {
  const targetId = state.selectedId;
  if (targetId === null) {
    return state;
  }
  const staticMatch = state.draft.staticObjects.find((obj) => obj.id === targetId);
  if (staticMatch !== undefined) {
    const id = nextUniqueId(state.draft, `${staticMatch.id}-copy`);
    const copy = {
      ...structuredClone(staticMatch),
      id,
      position: {
        ...staticMatch.position,
        x: snapValue(staticMatch.position.x + 2, state.gridSnap),
      },
    };
    return evaluateDraft(
      { ...state.draft, staticObjects: [...state.draft.staticObjects, copy] },
      id,
      state.gridSnap,
    );
  }
  const propMatch = state.draft.props.find((prop) => prop.id === targetId);
  if (propMatch !== undefined) {
    const id = nextUniqueId(state.draft, `${propMatch.id}-copy`);
    const copy = {
      ...structuredClone(propMatch),
      id,
      position: { ...propMatch.position, x: snapValue(propMatch.position.x + 1.5, state.gridSnap) },
    };
    return evaluateDraft(
      { ...state.draft, props: [...state.draft.props, copy] },
      id,
      state.gridSnap,
    );
  }
  return state;
}

export function nudgeSelectedPosition(
  state: EditorDocumentState,
  axis: "x" | "y" | "z",
  delta: number,
): EditorDocumentState {
  const targetId = state.selectedId;
  if (targetId === null) {
    return state;
  }
  const updatePos = <
    T extends { readonly id: string; readonly position: { x: number; y: number; z: number } },
  >(
    item: T,
  ): T => {
    if (item.id !== targetId) {
      return item;
    }
    const nextVal = snapValue(item.position[axis] + delta, state.gridSnap);
    return { ...item, position: { ...item.position, [axis]: nextVal } };
  };
  return evaluateDraft(
    {
      ...state.draft,
      staticObjects: state.draft.staticObjects.map(updatePos),
      props: state.draft.props.map(updatePos),
    },
    targetId,
    state.gridSnap,
  );
}
