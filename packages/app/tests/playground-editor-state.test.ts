import { describe, expect, it } from "vitest";
import { resolveInspectedEntity } from "../src/playground-editor-inspect";
import {
  BUILTIN_LEVELS,
  collectOutlinerEntries,
  createInitialEditorState,
  evaluateDraft,
  loadBuiltinLevel,
  parseUploadedLevelJson,
  SPAWN_NODE_ID,
  selectEntity,
} from "../src/playground-editor-state";

describe("read-only playground editor state & inspector", () => {
  it("loads courtyard by default and switches across all built-in catalog levels", () => {
    let state = createInitialEditorState();
    expect(state.schemaValid).toBe(true);
    expect(state.draft.id).toBe("courtyard");
    expect(state.draft.staticObjects.length).toBe(5);
    expect(state.draft.triggerVolumes).toHaveLength(3);
    expect(state.draft.kinematicPlatforms).toHaveLength(1);
    expect(state.draft.props.length).toBe(2);

    expect(BUILTIN_LEVELS.length).toBeGreaterThanOrEqual(4);
    for (const entry of BUILTIN_LEVELS) {
      state = loadBuiltinLevel(state, entry.id);
      expect(state.schemaValid).toBe(true);
      expect(state.draft.id).toBe(entry.id);
      expect(state.sourceLabel).toBe(`builtin:${entry.id}`);
    }
  });

  it("lists all 5 glTF entity kinds in the outliner and rejects unknown selection", () => {
    const base = createInitialEditorState();
    const names = collectOutlinerEntries(base).map((entry) => entry.gltfName);
    expect(names).toContain("SPAWN_PLAYER");
    expect(names).toContain("COL_wall-north");
    expect(names).toContain("TRIG_goal_goal-summit");
    expect(names).toContain("PLAT_elevator-center");
    expect(names).toContain("PROP_crate-hero");
    expect(selectEntity(base, "does-not-exist").selectedId).toBeNull();
  });

  it("exposes exact gb_* custom properties for every entity kind", () => {
    const base = createInitialEditorState();
    const cases: readonly (readonly [string, string, readonly [string, string]])[] = [
      [SPAWN_NODE_ID, "SPAWN_PLAYER", ["gb_kind", "spawn"]],
      ["wall-north", "COL_wall-north", ["gb_kind", "static"]],
      ["goal-summit", "TRIG_goal_goal-summit", ["gb_trigger_kind", "goal"]],
      ["elevator-center", "PLAT_elevator-center", ["gb_platform_axis", "y"]],
      ["crate-hero", "PROP_crate-hero", ["gb_prop_url", "/assets/props/crate/crate.glb"]],
    ];
    for (const [id, gltfName, expectedProp] of cases) {
      const inspected = resolveInspectedEntity(selectEntity(base, id));
      expect(inspected).not.toBeNull();
      expect(inspected?.gltfName).toBe(gltfName);
      expect(inspected?.customProperties).toContainEqual(expectedProp);
    }
  });

  it("validates uploaded .level.json files and reports spatial lint findings", () => {
    const initial = createInitialEditorState();
    const badJson = parseUploadedLevelJson("{broken", "bad.level.json");
    expect(badJson.state).toBeNull();
    expect(badJson.error).toMatch(/Invalid JSON/);

    const badSchema = parseUploadedLevelJson('{"id":"x"}', "incomplete.level.json");
    expect(badSchema.state).toBeNull();
    expect(badSchema.error).toMatch(/Schema error/);

    const good = parseUploadedLevelJson(initial.exportedJson, "courtyard.level.json");
    expect(good.error).toBeNull();
    expect(good.state).not.toBeNull();
    expect(good.state?.sourceLabel).toBe("json:courtyard.level.json");

    const linted = evaluateDraft(
      { ...initial.draft, playerSpawn: { x: 99, y: -2, z: 0 } },
      null,
      "test:lint",
    );
    expect(linted.schemaValid).toBe(true);
    expect(linted.lintFindings.some((f) => f.code === "spawn-out-of-bounds")).toBe(true);
  });
});
