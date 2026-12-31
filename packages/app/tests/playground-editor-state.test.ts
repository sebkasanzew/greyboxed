import { describe, expect, it } from "vitest";
import {
  findSelectedItem,
  importJsonIntoState,
  nudgePlayerSpawnAxis,
  setSelectedBoxHalfExtent,
  setSelectedColorHex,
  setSelectedPositionAxis,
  setSelectedRadius,
} from "../src/playground-editor-mutations";
import {
  addObjectToState,
  applyPreset,
  createInitialEditorState,
  deleteSelected,
  duplicateSelected,
  nudgeSelectedPosition,
} from "../src/playground-editor-state";

describe("playground editor state & mutations", () => {
  it("adds, duplicates, nudges, resizes, recolors, deletes, and imports/exports JSON", () => {
    let state = createInitialEditorState();
    expect(state.schemaValid).toBe(true);

    state = applyPreset(state, "crate-courtyard", 42);
    expect(state.draft.props.length).toBe(6);

    state = addObjectToState(state, "platform");
    expect(state.selectedId).toBe("platform-1");
    state = nudgeSelectedPosition(state, "x", 0.5);
    expect(findSelectedItem(state)?.position.x).toBe(0.5);

    state = setSelectedPositionAxis(state, "z", -2);
    state = setSelectedBoxHalfExtent(state, "x", 2.0);
    state = setSelectedColorHex(state, "#10b981");
    const plat = findSelectedItem(state);
    expect(plat?.position.z).toBe(-2);
    expect(plat?.visual.shape).toBe("box");

    state = duplicateSelected(state);
    expect(state.selectedId).toBe("platform-1-copy-1");
    state = deleteSelected(state);
    expect(state.selectedId).toBeNull();

    state = addObjectToState(state, "sphere");
    state = setSelectedRadius(state, 0.8);
    expect(findSelectedItem(state)?.visual.shape).toBe("sphere");

    state = addObjectToState(state, "crate");
    expect(findSelectedItem(state)?.visual.shape).toBe("glb");

    state = nudgePlayerSpawnAxis(state, "y", 0.5);
    expect(state.draft.playerSpawn?.y).toBe(2.0);

    const bad = importJsonIntoState(state, "{not valid json");
    expect(bad.error).not.toBeNull();

    const good = importJsonIntoState(state, state.exportedJson);
    expect(good.error).toBeNull();
    expect(good.state.schemaValid).toBe(true);
  });
});
