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
import { DirectionalLight, GridHelper, Mesh } from "three";
import { describe, expect, it } from "vitest";
import { ThreeSceneView } from "../src";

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
});
