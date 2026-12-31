import { type LevelConfigInput, LevelConfigSchema } from "@greyboxed/contracts";
import {
  type EditorDocumentState,
  evaluateDraft,
  levelToDraft,
  snapValue,
} from "./playground-editor-state";

type StaticItem = LevelConfigInput["staticObjects"][number];
type PropItem = LevelConfigInput["props"][number];
type EditableItem = StaticItem | PropItem;

function mapSelected(
  state: EditorDocumentState,
  updater: <T extends EditableItem>(item: T) => T,
): EditorDocumentState {
  const targetId = state.selectedId;
  if (targetId === null) {
    return state;
  }
  return evaluateDraft(
    {
      ...state.draft,
      staticObjects: state.draft.staticObjects.map((obj) =>
        obj.id === targetId ? updater(obj) : obj,
      ),
      props: state.draft.props.map((prop) => (prop.id === targetId ? updater(prop) : prop)),
    },
    targetId,
    state.gridSnap,
  );
}

export function findSelectedItem(state: EditorDocumentState): EditableItem | null {
  if (state.selectedId === null) {
    return null;
  }
  return (
    state.draft.staticObjects.find((obj) => obj.id === state.selectedId) ??
    state.draft.props.find((prop) => prop.id === state.selectedId) ??
    null
  );
}

export function setSelectedPositionAxis(
  state: EditorDocumentState,
  axis: "x" | "y" | "z",
  value: number,
): EditorDocumentState {
  if (!Number.isFinite(value)) {
    return state;
  }
  return mapSelected(state, (item) => ({ ...item, position: { ...item.position, [axis]: value } }));
}

export function setSelectedBoxHalfExtent(
  state: EditorDocumentState,
  axis: "x" | "y" | "z",
  value: number,
): EditorDocumentState {
  if (!Number.isFinite(value) || value <= 0) {
    return state;
  }
  return mapSelected(state, (item) => {
    if (item.collider.shape !== "box" || item.visual.shape !== "box") {
      return item;
    }
    const nextHalf = { ...item.collider.halfExtents, [axis]: value };
    return {
      ...item,
      collider: { ...item.collider, halfExtents: nextHalf },
      visual: { ...item.visual, halfExtents: nextHalf },
    };
  });
}

export function setSelectedRadius(state: EditorDocumentState, value: number): EditorDocumentState {
  if (!Number.isFinite(value) || value <= 0) {
    return state;
  }
  return mapSelected(state, (item) => {
    if (item.collider.shape !== "sphere" || item.visual.shape !== "sphere") {
      return item;
    }
    return {
      ...item,
      collider: { ...item.collider, radius: value },
      visual: { ...item.visual, radius: value },
    };
  });
}

export function setSelectedColorHex(
  state: EditorDocumentState,
  hexString: string,
): EditorDocumentState {
  const cleaned = hexString.replace(/^#/, "");
  const parsed = Number.parseInt(cleaned, 16);
  if (!Number.isInteger(parsed) || parsed < 0 || parsed > 0xff_ff_ff) {
    return state;
  }
  return mapSelected(state, (item) => {
    if (item.visual.shape === "glb") {
      return item;
    }
    return { ...item, visual: { ...item.visual, colorHex: parsed } };
  });
}

export function nudgePlayerSpawnAxis(
  state: EditorDocumentState,
  axis: "x" | "y" | "z",
  delta: number,
): EditorDocumentState {
  const current = state.draft.playerSpawn ?? { x: 0, y: 1.5, z: 0 };
  const nextVal = snapValue(current[axis] + delta, state.gridSnap);
  return evaluateDraft(
    { ...state.draft, playerSpawn: { ...current, [axis]: nextVal } },
    state.selectedId,
    state.gridSnap,
  );
}

export function importJsonIntoState(
  state: EditorDocumentState,
  rawJson: string,
): { readonly state: EditorDocumentState; readonly error: string | null } {
  let decoded: unknown;
  try {
    decoded = JSON.parse(rawJson);
  } catch (error: unknown) {
    return { state, error: error instanceof Error ? error.message : String(error) };
  }
  const parsed = LevelConfigSchema.safeParse(decoded);
  if (!parsed.success) {
    return { state, error: parsed.error.issues.map((i) => i.message).join("; ") };
  }
  return { state: evaluateDraft(levelToDraft(parsed.data), null, state.gridSnap), error: null };
}
