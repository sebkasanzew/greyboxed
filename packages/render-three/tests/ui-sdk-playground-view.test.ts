import {
  DEFAULT_LEVEL_CONFIG,
  FIXED_TIMESTEP_SECONDS,
  IDENTITY_QUAT,
  LANDMARK_PROP_ENTITY_ID,
  PLAYER_CAPSULE_HALF_HEIGHT,
  PLAYER_CAPSULE_RADIUS,
  PLAYER_ENTITY_ID,
  PROP_HALF_EXTENT,
  type RenderFrame,
  radians,
  tick,
  vec3Meters,
  vec3MetersPerSecond,
} from "@greyboxed/contracts";
import { describe, expect, it } from "vitest";
import { PlaygroundSceneInspector, ThreeSceneView } from "../src";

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
