import {
  DEFAULT_GRAVITY_Y,
  DEFAULT_LEVEL_CONFIG,
  GROUND_ENTITY_ID,
  GROUND_THICKNESS,
  type LevelConfig,
  LevelConfigSchema,
  PLAYER_SPAWN_Y,
} from "@greyboxed/contracts";
import {
  collectOutlinerEntries,
  createInitialEditorState,
  evaluateDraft,
  levelToDraft,
  loadBuiltinLevel,
  parseUploadedLevelJson,
  resolveInspectedEntity,
  SPAWN_NODE_ID,
  selectEntity,
} from "@greyboxed/workbench";
import { describe, expect, it } from "vitest";
import { LEVEL_CATALOG_ENTRIES } from "../src/level-catalog";

const FIXTURE_LEVEL: LevelConfig = LevelConfigSchema.parse({
  id: "fixture-all-kinds",
  groundHalfExtent: 14,
  gravityY: DEFAULT_GRAVITY_Y,
  playerSpawn: { x: 0, y: PLAYER_SPAWN_Y, z: 8 },
  staticObjects: [
    {
      id: GROUND_ENTITY_ID,
      position: { x: 0, y: -(GROUND_THICKNESS / 2), z: 0 },
      collider: { shape: "box", halfExtents: { x: 14, y: GROUND_THICKNESS / 2, z: 14 } },
      visual: {
        shape: "box",
        halfExtents: { x: 14, y: GROUND_THICKNESS / 2, z: 14 },
        colorHex: 0x1e293b,
      },
    },
    {
      id: "wall-north",
      position: { x: 0, y: 1.5, z: -11 },
      collider: { shape: "box", halfExtents: { x: 9, y: 1.5, z: 0.6 } },
      visual: { shape: "box", halfExtents: { x: 9, y: 1.5, z: 0.6 }, colorHex: 0x475569 },
    },
  ],
  triggerVolumes: [
    {
      id: "goal-summit",
      kind: "goal",
      position: { x: 0, y: 2.8, z: -8 },
      collider: { shape: "box", halfExtents: { x: 1.8, y: 1.0, z: 1.2 } },
    },
  ],
  kinematicPlatforms: [
    {
      id: "elevator-center",
      origin: { x: 0, y: 0.5, z: -2.5 },
      travelOffset: { x: 0, y: 1.4, z: 0 },
      periodTicks: 180,
      collider: { shape: "box", halfExtents: { x: 1.8, y: 0.25, z: 1.6 } },
      visual: { shape: "box", halfExtents: { x: 1.8, y: 0.25, z: 1.6 }, colorHex: 0x0ea5e9 },
    },
  ],
  props: [
    {
      id: "crate-hero",
      position: { x: 3.5, y: 0.5, z: 3.5 },
      collider: { shape: "box", halfExtents: { x: 0.52, y: 0.5, z: 0.52 } },
      visual: { shape: "glb", url: "/assets/props/crate/crate.glb", scale: { x: 1, y: 1, z: 1 } },
    },
  ],
});

describe("read-only playground editor state & inspector", () => {
  it("loads an initial level and switches across every built-in catalog entry", () => {
    let state = createInitialEditorState(LEVEL_CATALOG_ENTRIES);
    expect(state.schemaValid).toBe(true);
    expect(LEVEL_CATALOG_ENTRIES[0].id).toBe(DEFAULT_LEVEL_CONFIG.id);
    const courtyardEntry = LEVEL_CATALOG_ENTRIES.find((entry) => entry.id === "courtyard");
    const expectedInitial = courtyardEntry?.level ?? DEFAULT_LEVEL_CONFIG;
    expect(state.draft.id).toBe(expectedInitial.id);
    expect(state.sourceLabel).toBe(`builtin:${expectedInitial.id}`);
    expect({
      triggerCount: state.draft.triggerVolumes?.length ?? 0,
      platformCount: state.draft.kinematicPlatforms?.length ?? 0,
      propCount: state.draft.props.length,
    }).toEqual({
      triggerCount: expectedInitial.triggerVolumes.length,
      platformCount: expectedInitial.kinematicPlatforms.length,
      propCount: expectedInitial.props.length,
    });
    for (const entry of LEVEL_CATALOG_ENTRIES) {
      state = loadBuiltinLevel(state, entry.id, LEVEL_CATALOG_ENTRIES);
      expect(state.schemaValid).toBe(true);
      expect(state.draft.id).toBe(entry.id);
      expect(state.sourceLabel).toBe(`builtin:${entry.id}`);
    }

    const obstacle = loadBuiltinLevel(state, "input-obstacle-course", LEVEL_CATALOG_ENTRIES);
    expect(obstacle.schemaValid).toBe(true);
    expect(obstacle.lintFindings).toEqual([]);
  });

  it("includes replay-gauntlet with platforms, triggers, props, and no lint errors", () => {
    const state = createInitialEditorState(LEVEL_CATALOG_ENTRIES);
    const gauntlet = LEVEL_CATALOG_ENTRIES.find((entry) => entry.id === "replay-gauntlet");
    expect(gauntlet).toBeDefined();
    expect(gauntlet?.level.kinematicPlatforms.length).toBeGreaterThanOrEqual(1);
    expect(gauntlet?.level.triggerVolumes.length).toBeGreaterThanOrEqual(2);
    expect(gauntlet?.level.props.length).toBeGreaterThanOrEqual(2);
    if (gauntlet !== undefined) {
      const gauntletState = loadBuiltinLevel(state, gauntlet.id, LEVEL_CATALOG_ENTRIES);
      expect(gauntletState.lintFindings.filter((f) => f.severity === "error")).toEqual([]);
    }
  });

  it("lists all 5 glTF entity kinds in the outliner and rejects unknown selection", () => {
    const base = evaluateDraft(levelToDraft(FIXTURE_LEVEL), null, "fixture:all-kinds");
    const names = collectOutlinerEntries(base).map((entry) => entry.gltfName);
    expect(names).toContain("SPAWN_PLAYER");
    expect(names).toContain("COL_wall-north");
    expect(names).toContain("TRIG_goal_goal-summit");
    expect(names).toContain("PLAT_elevator-center");
    expect(names).toContain("PROP_crate-hero");
    expect(selectEntity(base, "does-not-exist").selectedId).toBeNull();
  });

  it("exposes exact gb_* custom properties for every entity kind", () => {
    const base = evaluateDraft(levelToDraft(FIXTURE_LEVEL), null, "fixture:all-kinds");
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
    const initial = evaluateDraft(levelToDraft(FIXTURE_LEVEL), null, "fixture:all-kinds");
    const badJson = parseUploadedLevelJson("{broken", "bad.level.json");
    expect(badJson.state).toBeNull();
    expect(badJson.error).toMatch(/Invalid JSON/);

    const badSchema = parseUploadedLevelJson('{"id":"x"}', "incomplete.level.json");
    expect(badSchema.state).toBeNull();
    expect(badSchema.error).toMatch(/Schema error/);

    const good = parseUploadedLevelJson(initial.exportedJson, "fixture.level.json");
    expect(good.error).toBeNull();
    expect(good.state).not.toBeNull();
    expect(good.state?.sourceLabel).toBe("json:fixture.level.json");

    const linted = evaluateDraft(
      { ...initial.draft, playerSpawn: { x: 99, y: -2, z: 0 } },
      null,
      "test:lint",
    );
    expect(linted.schemaValid).toBe(true);
    expect(linted.lintFindings.some((f) => f.code === "spawn-out-of-bounds")).toBe(true);
  });
});
