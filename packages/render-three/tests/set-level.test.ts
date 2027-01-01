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
import { DirectionalLight, GridHelper, Material, Mesh } from "three";
import { describe, expect, it, vi } from "vitest";
import { ThreeSceneView } from "../src";
import { flushMicrotasks, makeAnimatedScene, makeBeaconFrame } from "./glb-test-helpers";

function makePlayerFrame(
  t: number,
  x: number,
  y: number,
  events: RenderFrame["events"] = [],
): RenderFrame {
  return {
    tick: tick(t),
    alpha: 1,
    dtSeconds: seconds(0.016),
    events,
    entities: [
      {
        id: PLAYER_ENTITY_ID,
        position: vec3Meters(x, y, 0),
        velocity: vec3MetersPerSecond(0, 0, 0),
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
}

describe("ThreeSceneView.setLevel", () => {
  it("disposes old meshes and grid, rebuilds static visuals and shadow frustum, and resets camera state", () => {
    const view = new ThreeSceneView(DEFAULT_LEVEL_CONFIG);
    const initialLight = view.scene.children.find((child) => child instanceof DirectionalLight);
    const initialGrid = view.scene.children.find((child) => child instanceof GridHelper);
    const initialMeshes = view.scene.children.filter((child) => child instanceof Mesh);
    expect(initialLight).toBeInstanceOf(DirectionalLight);
    expect(initialGrid).toBeInstanceOf(GridHelper);
    expect(initialMeshes).toHaveLength(DEFAULT_LEVEL_CONFIG.staticObjects.length);

    let disposedGridCount = 0;
    if (initialGrid instanceof GridHelper) {
      const originalDispose = initialGrid.dispose.bind(initialGrid);
      initialGrid.dispose = (): void => {
        disposedGridCount += 1;
        originalDispose();
      };
    }

    view.applyFrame(
      makePlayerFrame(1, 12, 0.6, [{ tick: tick(1), type: "jumped", entityId: PLAYER_ENTITY_ID }]),
    );
    expect(view.camera.position.x).toBeCloseTo(12, 5);

    const nextLevel: LevelConfig = {
      ...DEFAULT_LEVEL_CONFIG,
      id: "swapped-level",
      groundHalfExtent: meters(22),
      staticObjects: [
        ...DEFAULT_LEVEL_CONFIG.staticObjects,
        {
          id: entityId("extra-pillar-1"),
          position: vec3Meters(2, 2, -2),
          rotation: IDENTITY_QUAT,
          collider: { shape: "box", halfExtents: vec3Meters(0.5, 2, 0.5) },
          visual: { shape: "box", halfExtents: vec3Meters(0.5, 2, 0.5), colorHex: 0x64748b },
        },
        {
          id: entityId("extra-pillar-2"),
          position: vec3Meters(-2, 2, -2),
          rotation: IDENTITY_QUAT,
          collider: { shape: "box", halfExtents: vec3Meters(0.5, 2, 0.5) },
          visual: { shape: "box", halfExtents: vec3Meters(0.5, 2, 0.5), colorHex: 0x64748b },
        },
      ],
    };

    view.setLevel(nextLevel);

    const nextLight = view.scene.children.find((child) => child instanceof DirectionalLight);
    const nextGrid = view.scene.children.find((child) => child instanceof GridHelper);
    const nextMeshes = view.scene.children.filter((child) => child instanceof Mesh);

    expect(disposedGridCount).toBe(1);
    expect(nextLight).toBe(initialLight);
    expect(nextGrid).not.toBe(initialGrid);
    expect(nextMeshes).toHaveLength(nextLevel.staticObjects.length);
    if (nextLight instanceof DirectionalLight) {
      expect(nextLight.shadow.camera.left).toBe(-26);
      expect(nextLight.shadow.camera.right).toBe(26);
      expect(nextLight.shadow.camera.top).toBe(26);
      expect(nextLight.shadow.camera.bottom).toBe(-26);
    }

    // Next frame snaps camera immediately to new spawn instead of lerping from x=12
    view.applyFrame(makePlayerFrame(0, -4, 1.5));
    expect(view.camera.position.x).toBeCloseTo(-4, 5);

    view.dispose();
  });

  it("disposes GLB visuals, geometries, materials, and animation mixers on setLevel", async () => {
    const animated = makeAnimatedScene();
    const geomDispose = vi.spyOn(animated.body.geometry, "dispose");
    const matDispose =
      animated.body.material instanceof Material
        ? vi.spyOn(animated.body.material, "dispose")
        : undefined;
    expect(matDispose).toBeDefined();
    const loader = {
      loadScene: vi.fn(() => Promise.resolve(animated.scene)),
      loadAsset: vi.fn(() =>
        Promise.resolve({ scene: animated.scene, animations: animated.clips }),
      ),
    };

    const view = new ThreeSceneView(DEFAULT_LEVEL_CONFIG, loader);
    view.applyFrame(makeBeaconFrame(1, 0.25, 0, { clip: "idle", loop: true }));
    await flushMicrotasks();
    view.applyFrame(makeBeaconFrame(2, 0.25, 0, { clip: "idle", loop: true }));
    const yBeforeSwitch = animated.body.position.y;
    expect(yBeforeSwitch).toBeGreaterThan(0);

    view.setLevel({ ...DEFAULT_LEVEL_CONFIG, id: "next-after-glb" });

    expect(geomDispose).toHaveBeenCalledTimes(1);
    expect(matDispose).toHaveBeenCalledTimes(1);
    expect(animated.scene.parent).toBeNull();
    // stopAllAction() resets the animated property to its rest value
    expect(animated.body.position.y).toBe(0);

    // Advancing frames on the new level must not advance the disposed mixer
    view.applyFrame(makePlayerFrame(1, 0, 0.6));
    expect(animated.body.position.y).toBe(0);

    view.dispose();
  });

  it("disposes and rebuilds trigger volume visuals across setLevel", () => {
    const levelWithTriggers: LevelConfig = {
      ...DEFAULT_LEVEL_CONFIG,
      id: "triggers-a",
      triggerVolumes: [
        {
          id: entityId("goal-a"),
          kind: "goal",
          position: vec3Meters(0, 1, -2),
          rotation: IDENTITY_QUAT,
          collider: { shape: "box", halfExtents: vec3Meters(1, 1, 1) },
        },
        {
          id: entityId("hazard-a"),
          kind: "hazard",
          position: vec3Meters(3, 1, -2),
          rotation: IDENTITY_QUAT,
          collider: { shape: "sphere", radius: meters(0.75) },
        },
      ],
    };
    const view = new ThreeSceneView(levelWithTriggers);
    const meshesA = view.scene.children.filter((child): child is Mesh => child instanceof Mesh);
    expect(meshesA).toHaveLength(levelWithTriggers.staticObjects.length + 2);
    const triggerMeshesA = meshesA.slice(levelWithTriggers.staticObjects.length);
    const disposeSpies = triggerMeshesA.map((mesh) => vi.spyOn(mesh.geometry, "dispose"));
    const matSpies = triggerMeshesA
      .map((mesh) => mesh.material)
      .filter((mat): mat is Material => mat instanceof Material)
      .map((mat) => vi.spyOn(mat, "dispose"));

    const levelNext: LevelConfig = {
      ...DEFAULT_LEVEL_CONFIG,
      id: "triggers-b",
      triggerVolumes: [
        {
          id: entityId("checkpoint-b"),
          kind: "checkpoint",
          position: vec3Meters(-2, 1, -2),
          rotation: IDENTITY_QUAT,
          collider: { shape: "box", halfExtents: vec3Meters(1, 1, 1) },
        },
      ],
    };
    view.setLevel(levelNext);

    for (const spy of disposeSpies) {
      expect(spy).toHaveBeenCalledTimes(1);
    }
    for (const spy of matSpies) {
      expect(spy).toHaveBeenCalledTimes(1);
    }
    const meshesB = view.scene.children.filter((child) => child instanceof Mesh);
    expect(meshesB).toHaveLength(levelNext.staticObjects.length + 1);
    for (const oldMesh of triggerMeshesA) {
      expect(oldMesh.parent).toBeNull();
    }

    view.dispose();
  });
});
