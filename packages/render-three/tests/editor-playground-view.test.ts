import {
  DEFAULT_LEVEL_CONFIG,
  entityId,
  IDENTITY_QUAT,
  type LevelConfig,
  meters,
  PLAYER_CAPSULE_HALF_HEIGHT,
  PLAYER_CAPSULE_RADIUS,
  PLAYER_ENTITY_ID,
  type RenderFrame,
  radians,
  seconds,
  tick,
  vec3Meters,
  vec3MetersPerSecond,
} from "@greyboxed/contracts";
import { BoxGeometry, Group, Mesh, MeshStandardMaterial, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import type { GlbSceneLoader } from "../src";
import { EditorPlaygroundScene } from "../src/editor-playground-view";

describe("EditorPlaygroundScene", () => {
  it("loads all 5 entity kinds, toggles debug overlays, applies camera presets, and raycast-picks", async () => {
    let loadedUrl = "";
    const fakeLoader: GlbSceneLoader = {
      loadScene(url: string) {
        loadedUrl = url;
        const group = new Group();
        group.add(new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial()));
        return Promise.resolve(group);
      },
    };

    const level: LevelConfig = {
      ...DEFAULT_LEVEL_CONFIG,
      playerSpawn: vec3Meters(0, 1.5, 4),
      triggerVolumes: [
        {
          id: entityId("goal-1"),
          kind: "goal",
          position: vec3Meters(-2, 1, 0),
          rotation: IDENTITY_QUAT,
          collider: { shape: "box", halfExtents: vec3Meters(1, 1, 1) },
        },
      ],
      kinematicPlatforms: [
        {
          id: entityId("lift-1"),
          origin: vec3Meters(4, 1, 0),
          travelOffset: vec3Meters(0, 2, 0),
          periodTicks: 120,
          collider: { shape: "box", halfExtents: vec3Meters(1.2, 0.25, 1.2) },
          visual: { shape: "box", halfExtents: vec3Meters(1.2, 0.25, 1.2), colorHex: 0x0ea5e9 },
        },
      ],
      props: [
        ...DEFAULT_LEVEL_CONFIG.props,
        {
          id: entityId("crate-glb-1"),
          position: vec3Meters(0, 0.5, 0),
          collider: { shape: "box", halfExtents: vec3Meters(0.52, 0.5, 0.52) },
          visual: {
            shape: "glb",
            url: "/assets/props/crate/crate.glb",
            scale: vec3Meters(1, 1, 1),
          },
        },
        {
          id: entityId("sphere-prop-1"),
          position: vec3Meters(2, 1, 0),
          collider: { shape: "sphere", radius: meters(0.6) },
          visual: { shape: "sphere", radius: meters(0.6), colorHex: 0xec4899 },
        },
      ],
    };

    const editor = new EditorPlaygroundScene(level, fakeLoader);
    await Promise.resolve();
    expect(loadedUrl).toBe("/assets/props/crate/crate.glb");
    expect(editor.triggerRoots.length).toBe(1);

    const initialDist = editor.camera.position.length();
    editor.orbit(0.4, 0.2);
    editor.zoom(-4);
    expect(editor.camera.position.length()).toBeLessThan(initialDist);

    // Top-down camera preset places camera high above the scene
    editor.setCameraPreset("top-down");
    expect(editor.camera.position.y).toBeGreaterThan(20);
    editor.setCameraPreset("orbit");

    // Raycast picks sphere prop, trigger volume, kinematic platform, and spawn marker
    editor.scene.updateMatrixWorld(true);
    editor.camera.updateMatrixWorld(true);
    const sphereNdc = new Vector3(2, 1, 0).project(editor.camera);
    expect(editor.pickObjectAtNdc(sphereNdc.x, sphereNdc.y)).toBe("sphere-prop-1");

    const triggerNdc = new Vector3(-2, 1, 0).project(editor.camera);
    expect(editor.pickObjectAtNdc(triggerNdc.x, triggerNdc.y)).toBe("goal-1");

    const platNdc = new Vector3(4, 1, 0).project(editor.camera);
    expect(editor.pickObjectAtNdc(platNdc.x, platNdc.y)).toBe("lift-1");

    const spawnNdc = new Vector3(0, 0.5, 4).project(editor.camera);
    expect(editor.pickObjectAtNdc(spawnNdc.x, spawnNdc.y)).toBe("SPAWN_PLAYER");

    // Focus camera frames selected entity
    editor.setSelectedId("lift-1");
    expect(editor.selectionHelper.visible).toBe(true);
    editor.setCameraPreset("focus");
    expect(editor.camera.position.x).toBeGreaterThan(1);

    // Debug overlays toggle grid, spawn, and triggers
    editor.setDebugOverlays({ grid: false, spawn: false, triggers: false });
    expect(editor.gridVisible).toBe(false);
    expect(editor.spawnMarker.visible).toBe(false);
    expect(editor.triggerRoots[0]?.visible).toBe(false);

    // Hidden triggers are skipped by raycasting
    editor.scene.updateMatrixWorld(true);
    editor.camera.updateMatrixWorld(true);
    const hiddenTrigNdc = new Vector3(-2, 1, 0).project(editor.camera);
    expect(editor.pickObjectAtNdc(hiddenTrigNdc.x, hiddenTrigNdc.y)).not.toBe("goal-1");

    // Miss far outside the level
    expect(editor.pickObjectAtNdc(1.8, 1.8)).toBeNull();

    editor.setSelectedId(null);
    expect(editor.selectionHelper.visible).toBe(false);

    editor.dispose();
  });

  it("switches cleanly between inspect and live playtest modes", () => {
    const editor = new EditorPlaygroundScene(DEFAULT_LEVEL_CONFIG);
    editor.setSelectedId("level-platform-north");
    expect(editor.mode).toBe("inspect");
    expect(editor.selectionHelper.visible).toBe(true);
    expect(editor.spawnMarker.visible).toBe(true);

    editor.setMode("playtest");
    expect(editor.mode).toBe("playtest");
    expect(editor.selectionHelper.visible).toBe(false);
    expect(editor.spawnMarker.visible).toBe(false);

    const frame: RenderFrame = {
      tick: tick(10),
      alpha: 1,
      dtSeconds: seconds(1 / 60),
      events: [],
      entities: [
        {
          id: PLAYER_ENTITY_ID,
          position: vec3Meters(3, 1, -2),
          velocity: vec3MetersPerSecond(1, 0, 0),
          rotation: IDENTITY_QUAT,
          visual: {
            shape: "capsule",
            halfHeight: PLAYER_CAPSULE_HALF_HEIGHT,
            radius: PLAYER_CAPSULE_RADIUS,
            colorHex: 0x38bdf8,
          },
          state: {
            kind: "player",
            grounded: true,
            lookYaw: radians(0),
            lookPitch: radians(0),
          },
        },
      ],
    };

    editor.applyPlaytestFrame(frame);
    expect(editor.camera.position.x).toBeCloseTo(3, 3);

    editor.setMode("inspect");
    expect(editor.mode).toBe("inspect");
    expect(editor.selectionHelper.visible).toBe(true);
    expect(editor.spawnMarker.visible).toBe(true);

    editor.dispose();
  });
});
