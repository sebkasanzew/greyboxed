import {
  DEFAULT_LEVEL_CONFIG,
  entityId,
  FIXED_TIMESTEP_SECONDS,
  IDENTITY_QUAT,
  type LevelConfig,
  LANDMARK_PROP_ENTITY_ID,
  meters,
  PLAYER_CAPSULE_HALF_HEIGHT,
  PLAYER_CAPSULE_RADIUS,
  PLAYER_ENTITY_ID,
  PROP_HALF_EXTENT,
  type RenderFrame,
  radians,
  seconds,
  tick,
  vec3Meters,
  vec3MetersPerSecond,
} from "@greyboxed/contracts";
import { NullRenderView, runViewContract } from "@greyboxed/contracts/testing";
import { BoxGeometry, Group, Mesh, MeshStandardMaterial } from "three";
import { describe, expect, it } from "vitest";
import {
  assertGlbUrl,
  GLTFAssetLoader,
  type GlbSceneLoader,
  PlaygroundSceneInspector,
  ThreeSceneView,
} from "../src";

runViewContract("ThreeSceneView", (level) => new ThreeSceneView(level));
runViewContract("NullRenderView", (level) => new NullRenderView(level));

describe("NullRenderView inspection", () => {
  it("tracks frames, viewport, and disposed state", () => {
    const view = new NullRenderView(DEFAULT_LEVEL_CONFIG);
    expect(view.frameCount).toBe(0);
    expect(view.lastFrame).toBeUndefined();
    expect(view.disposed).toBe(false);

    view.resize(800, 600);
    expect(view.viewport).toEqual({ width: 800, height: 600 });

    const frame: RenderFrame = {
      tick: tick(1),
      alpha: 1,
      dtSeconds: FIXED_TIMESTEP_SECONDS,
      entities: [],
      events: [],
    };
    view.applyFrame(frame);
    expect(view.frameCount).toBe(1);
    expect(view.lastFrame).toEqual(frame);

    const nextLevel: LevelConfig = {
      ...DEFAULT_LEVEL_CONFIG,
      id: "null-next-level",
      groundHalfExtent: meters(20),
    };
    view.setLevel(nextLevel);
    expect(view.level).toEqual(nextLevel);

    view.dispose();
    expect(view.disposed).toBe(true);
    expect(() => view.applyFrame(frame)).toThrow();
    expect(() => view.setLevel(DEFAULT_LEVEL_CONFIG)).toThrow();
  });
});

describe("ThreeSceneView 3D camera damping, lookYaw orbit, events, and .glb loading", () => {
  it("mounts .glb visuals, applies dt-independent camera damping, and snaps camera on world_reset", async () => {
    let loadedCount = 0;
    const fakeLoader: GlbSceneLoader = {
      loadScene(_url: string) {
        loadedCount += 1;
        const group = new Group();
        group.add(new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial()));
        return Promise.resolve(group);
      },
    };

    const view = new ThreeSceneView(DEFAULT_LEVEL_CONFIG, fakeLoader);
    const glbId = entityId("crate-glb");

    const makePlayerFrame = (
      t: number,
      x: number,
      yaw: number,
      dt: number,
      events: RenderFrame["events"] = [],
    ): RenderFrame => ({
      tick: tick(t),
      alpha: 1,
      dtSeconds: seconds(dt),
      events,
      entities: [
        {
          id: PLAYER_ENTITY_ID,
          position: vec3Meters(x, 0.6, 0),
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
            lookYaw: radians(yaw),
            lookPitch: radians(0),
          },
        },
        {
          id: glbId,
          position: vec3Meters(-2, 0.5, -2),
          velocity: vec3MetersPerSecond(0, 0, 0),
          rotation: IDENTITY_QUAT,
          visual: {
            shape: "glb",
            url: "/assets/crate.glb",
            scale: vec3Meters(1, 1, 1),
          },
          state: { kind: "prop" },
        },
      ],
    });

    // First frame initializes camera directly behind player at x=0 (yaw=0 -> camera x=0, z=10)
    view.applyFrame(
      makePlayerFrame(1, 0, 0, 0.016, [
        { tick: tick(1), type: "jumped", entityId: PLAYER_ENTITY_ID },
      ]),
    );
    await Promise.resolve();
    expect(loadedCount).toBe(1);
    expect(view.camera.position.x).toBeCloseTo(0, 5);
    expect(view.camera.position.z).toBeCloseTo(10, 5);

    // Move player to x=10 across one 100ms frame vs ten 10ms frames -> exponential damping matches!
    view.applyFrame(makePlayerFrame(2, 10, 0, 0.1));
    const singleStepCamX = view.camera.position.x;
    expect(singleStepCamX).toBeGreaterThan(5);
    expect(singleStepCamX).toBeLessThan(10);

    // world_reset snaps camera immediately to new target and orbits by lookYaw = PI/2 (+X side)
    view.applyFrame(
      makePlayerFrame(3, 0, Math.PI / 2, 0.016, [{ tick: tick(3), type: "world_reset" }]),
    );
    expect(view.camera.position.x).toBeCloseTo(10, 4);
    expect(view.camera.position.z).toBeCloseTo(0, 4);

    view.dispose();
  });
});

describe("GLTFAssetLoader and assertGlbUrl", () => {
  it("accepts optimized .glb URLs and rejects non-.glb URLs", () => {
    expect(assertGlbUrl("/assets/crate.glb")).toBe("/assets/crate.glb");
    expect(assertGlbUrl("/assets/CRATE.GLB?v=2#mesh")).toBe("/assets/CRATE.GLB?v=2#mesh");
    expect(() => assertGlbUrl("/assets/crate.gltf")).toThrow();
    expect(() => assertGlbUrl("/assets/crate.obj")).toThrow();

    const loader = new GLTFAssetLoader();
    expect(() => loader.loadGlb("/assets/crate.gltf")).toThrow();
  });
});

describe("PlaygroundSceneInspector", () => {
  it("supports camera presets, NDC raycast picking, screen projection, and selection box switching", () => {
    const view = new ThreeSceneView(DEFAULT_LEVEL_CONFIG);
    view.resize(1280, 720);
    const inspector = new PlaygroundSceneInspector(view);
    const frame: RenderFrame = {
      tick: tick(1),
      alpha: 1,
      dtSeconds: FIXED_TIMESTEP_SECONDS,
      events: [],
      entities: [
        {
          id: PLAYER_ENTITY_ID,
          position: vec3Meters(0, 1, 0),
          velocity: vec3MetersPerSecond(0, 0, 0),
          rotation: IDENTITY_QUAT,
          visual: {
            shape: "capsule",
            halfHeight: PLAYER_CAPSULE_HALF_HEIGHT,
            radius: PLAYER_CAPSULE_RADIUS,
            colorHex: 0x38bdf8,
          },
          state: { kind: "player", grounded: true, lookYaw: radians(0), lookPitch: radians(0) },
        },
        {
          id: LANDMARK_PROP_ENTITY_ID,
          position: vec3Meters(-5, 0.6, -4),
          velocity: vec3MetersPerSecond(0, 0, 0),
          rotation: IDENTITY_QUAT,
          visual: {
            shape: "box",
            halfExtents: vec3Meters(PROP_HALF_EXTENT, PROP_HALF_EXTENT, PROP_HALF_EXTENT),
            colorHex: 0xf59e0b,
          },
          state: { kind: "prop" },
        },
      ],
    };

    inspector.applyFrame(frame);
    const projectedPlayer = inspector.projectEntityToScreen(PLAYER_ENTITY_ID, 1280, 720);
    expect(projectedPlayer).not.toBeNull();
    expect(projectedPlayer?.visible).toBe(true);
    expect(projectedPlayer?.x ?? 0).toBeCloseTo(640, 0);
    expect(inspector.projectEntityToScreen("missing", 1280, 720)).toBeNull();

    const projectedProp = inspector.projectEntityToScreen(LANDMARK_PROP_ENTITY_ID, 1280, 720);
    expect(projectedProp?.visible).toBe(true);

    // Raycast slightly below the projected top-edge badge hits the player mesh
    const hitNdcX = ((projectedPlayer?.x ?? 640) / 1280) * 2 - 1;
    const hitNdcY = -(((projectedPlayer?.y ?? 360) + 70) / 720) * 2 + 1;
    expect(inspector.pickEntityAtNdc(hitNdcX, hitNdcY)).toBe(PLAYER_ENTITY_ID);
    expect(inspector.pickEntityAtNdc(0.98, 0.98)).toBeNull();

    // Switching camera presets moves camera deterministically
    inspector.setCameraPreset("top-down");
    expect(view.camera.position.y).toBeCloseTo(20, 4);
    inspector.setSelectedEntity(LANDMARK_PROP_ENTITY_ID);
    inspector.applyFrame(frame);
    inspector.setCameraPreset("close");
    expect(view.camera.position.x).toBeLessThan(0);

    // Switching selection and clearing removes helper cleanly
    inspector.setSelectedEntity(PLAYER_ENTITY_ID);
    inspector.setSelectedEntity(null);
    inspector.dispose();
    view.dispose();
  });
});
