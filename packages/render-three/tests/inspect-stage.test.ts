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
import { type GlbSceneLoader, ThreeSceneView } from "../src";
import { createStubDomElement } from "./dom-test-helpers";

describe("ThreeSceneView unified playtest & inspect stage", () => {
  it("loads all 5 entity kinds, toggles overlays, applies presets, and raycast-picks", async () => {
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

    const view = new ThreeSceneView(level, fakeLoader);
    await Promise.resolve();
    expect(loadedUrl).toBe("/assets/props/crate/crate.glb");
    expect(view.inspectStage.triggerRoots.length).toBe(1);

    // Release default is playtest with debug overlays hidden
    expect(view.viewMode).toBe("playtest");
    expect(view.inspectStage.gridVisible).toBe(false);
    expect(view.inspectStage.spawnMarker.visible).toBe(false);

    view.setViewMode("inspect");
    expect(view.viewMode).toBe("inspect");
    expect(view.inspectStage.gridVisible).toBe(true);
    expect(view.inspectStage.spawnMarker.visible).toBe(true);

    const initialDist = view.camera.position.length();
    view.orbitInspect(0.4, 0.2);
    view.zoomInspect(-4);
    expect(view.camera.position.length()).toBeLessThan(initialDist);

    view.setInspectCameraPreset("top-down");
    expect(view.camera.position.y).toBeGreaterThan(20);
    view.setInspectCameraPreset("orbit");

    view.scene.updateMatrixWorld(true);
    view.camera.updateMatrixWorld(true);
    const sphereNdc = new Vector3(2, 1, 0).project(view.camera);
    expect(view.pickLevelObjectAtNdc(sphereNdc.x, sphereNdc.y)).toBe("sphere-prop-1");

    const triggerNdc = new Vector3(-2, 1, 0).project(view.camera);
    expect(view.pickLevelObjectAtNdc(triggerNdc.x, triggerNdc.y)).toBe("goal-1");

    const platNdc = new Vector3(4, 1, 0).project(view.camera);
    expect(view.pickLevelObjectAtNdc(platNdc.x, platNdc.y)).toBe("lift-1");

    const spawnNdc = new Vector3(0, 0.5, 4).project(view.camera);
    expect(view.pickLevelObjectAtNdc(spawnNdc.x, spawnNdc.y)).toBe("SPAWN_PLAYER");

    view.setInspectSelectedId("lift-1");
    expect(view.inspectStage.selectionHelper.visible).toBe(true);
    view.setInspectCameraPreset("focus");
    expect(view.camera.position.x).toBeGreaterThan(1);

    view.setDebugOverlays({ grid: false, spawn: false, triggers: false });
    expect(view.inspectStage.gridVisible).toBe(false);
    expect(view.inspectStage.spawnMarker.visible).toBe(false);
    expect(view.inspectStage.triggerRoots[0]?.visible).toBe(false);

    view.scene.updateMatrixWorld(true);
    view.camera.updateMatrixWorld(true);
    const hiddenTrigNdc = new Vector3(-2, 1, 0).project(view.camera);
    expect(view.pickLevelObjectAtNdc(hiddenTrigNdc.x, hiddenTrigNdc.y)).not.toBe("goal-1");
    expect(view.pickLevelObjectAtNdc(1.8, 1.8)).toBeNull();

    view.setInspectSelectedId(null);
    expect(view.inspectStage.selectionHelper.visible).toBe(false);
    view.dispose();
  });

  it("switches cleanly between playtest and inspect without overriding orbit camera", () => {
    const view = new ThreeSceneView(DEFAULT_LEVEL_CONFIG);
    view.setInspectSelectedId("level-platform-north");
    expect(view.viewMode).toBe("playtest");
    expect(view.inspectStage.selectionHelper.visible).toBe(false);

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

    view.applyFrame(frame);
    expect(view.camera.position.x).toBeCloseTo(3, 1);

    view.setViewMode("inspect");
    expect(view.inspectStage.selectionHelper.visible).toBe(true);
    expect(view.inspectStage.spawnMarker.visible).toBe(true);
    const inspectCamX = view.camera.position.x;
    view.applyFrame(frame);
    expect(view.camera.position.x).toBeCloseTo(inspectCamX, 5);

    view.setViewMode("playtest");
    expect(view.inspectStage.selectionHelper.visible).toBe(false);
    expect(view.inspectStage.spawnMarker.visible).toBe(false);
    view.dispose();
  });

  it("attaches OrbitControls only in inspect mode and disconnects in playtest/dispose", () => {
    const stubCanvas = createStubDomElement();

    const view = new ThreeSceneView(DEFAULT_LEVEL_CONFIG);
    view.attachInspectControls(stubCanvas.element);

    // Playtest mode stays completely disconnected
    expect(stubCanvas.activeElementListeners.size).toBe(0);
    expect(stubCanvas.activeDocumentListeners.size).toBe(0);
    expect(view.updateInspectControls(1 / 60)).toBe(false);

    // Entering inspect mode attaches OrbitControls listeners
    view.setViewMode("inspect");
    expect(stubCanvas.activeElementListeners.get("pointerdown")).toBe(1);
    expect(stubCanvas.activeElementListeners.get("wheel")).toBe(1);
    expect(stubCanvas.style.touchAction).toBe("none");

    // Returning to playtest mode disconnects all listeners
    view.setViewMode("playtest");
    expect(stubCanvas.activeElementListeners.size).toBe(0);
    expect(stubCanvas.activeDocumentListeners.size).toBe(0);
    expect(stubCanvas.style.touchAction).toBe("");

    // Disposing while in inspect mode disconnects cleanly
    view.setViewMode("inspect");
    expect(stubCanvas.activeElementListeners.get("pointerdown")).toBe(1);
    view.dispose();
    expect(stubCanvas.activeElementListeners.size).toBe(0);
    expect(stubCanvas.activeDocumentListeners.size).toBe(0);
    expect(stubCanvas.style.touchAction).toBe("");
  });
});
