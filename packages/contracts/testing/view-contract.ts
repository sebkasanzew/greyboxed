import { describe, expect, it } from "vitest";
import {
  DEFAULT_LEVEL_CONFIG,
  entityId,
  FIXED_TIMESTEP_SECONDS,
  IDENTITY_QUAT,
  INITIAL_TICK,
  type LevelConfig,
  meters,
  PLAYER_CAPSULE_HALF_HEIGHT,
  PLAYER_CAPSULE_RADIUS,
  PLAYER_ENTITY_ID,
  type RenderFrame,
  radians,
  type SceneDiagnostics,
  tick,
  vec3Meters,
  vec3MetersPerSecond,
} from "../src";

export interface ViewContractTarget {
  setLevel(level: LevelConfig): void;
  applyFrame(frame: RenderFrame): void;
  resize(width: number, height: number): void;
  inspectScene(): SceneDiagnostics;
  dispose(): void;
}

function assertDiagnosticsInvariants(
  diagnostics: SceneDiagnostics,
  expectedTick: number,
  expectedEntityIds: readonly string[],
): void {
  expect(typeof diagnostics.backend).toBe("string");
  expect(diagnostics.backend.length).toBeGreaterThan(0);
  expect(diagnostics.tick).toBe(expectedTick);
  expect(diagnostics.drawCalls).toBeGreaterThanOrEqual(0);
  expect(diagnostics.triangles).toBeGreaterThanOrEqual(0);
  expect(Number.isFinite(diagnostics.cameraPosition.x)).toBe(true);
  expect(Number.isFinite(diagnostics.cameraPosition.y)).toBe(true);
  expect(Number.isFinite(diagnostics.cameraPosition.z)).toBe(true);

  const entityIds = diagnostics.entities.map((entity) => entity.id);
  expect(entityIds).toEqual(expect.arrayContaining([...expectedEntityIds]));
  expect(entityIds).toHaveLength(expectedEntityIds.length);

  const visibleFromEntities = diagnostics.entities
    .filter((entity) => entity.inFrustum)
    .map((entity) => entity.id);
  expect(diagnostics.visibleEntityIds).toEqual(visibleFromEntities);

  for (const entity of diagnostics.entities) {
    expect(entity.distanceToCameraMeters).toBeGreaterThanOrEqual(0);
    expect(entity.boundingBoxSizeMeters.x).toBeGreaterThanOrEqual(0);
    expect(entity.boundingBoxSizeMeters.y).toBeGreaterThanOrEqual(0);
    expect(entity.boundingBoxSizeMeters.z).toBeGreaterThanOrEqual(0);
    if (entity.groundClearanceMeters !== null) {
      expect(Number.isFinite(entity.groundClearanceMeters)).toBe(true);
    }
  }

  if (diagnostics.framebuffer !== null) {
    expect(diagnostics.framebuffer.sampledPixels).toBeGreaterThanOrEqual(0);
    expect(diagnostics.framebuffer.nonBackgroundRatio).toBeGreaterThanOrEqual(0);
    expect(diagnostics.framebuffer.nonBackgroundRatio).toBeLessThanOrEqual(1);
    expect(diagnostics.framebuffer.luminanceVariance).toBeGreaterThanOrEqual(0);
    expect(typeof diagnostics.framebuffer.isBlank).toBe("boolean");
  }
}

export function runViewContract(
  name: string,
  createView: (level: LevelConfig) => ViewContractTarget,
): void {
  describe(`RenderViewPort contract: ${name}`, () => {
    it("applies frames with multi-shape entity additions, removals, events, and resize/dispose", () => {
      const view = createView(DEFAULT_LEVEL_CONFIG);
      const propId = entityId("contract-prop");
      const sphereId = entityId("contract-sphere");

      const frame1: RenderFrame = {
        tick: tick(1),
        alpha: 0.5,
        dtSeconds: FIXED_TIMESTEP_SECONDS,
        events: [{ tick: tick(1), type: "jumped", entityId: PLAYER_ENTITY_ID }],
        entities: [
          {
            id: PLAYER_ENTITY_ID,
            position: vec3Meters(1, 0.6, -2),
            velocity: vec3MetersPerSecond(2, 0, 0),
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
          {
            id: propId,
            position: vec3Meters(-3, 0.6, -4),
            velocity: vec3MetersPerSecond(0, 0, 0),
            rotation: IDENTITY_QUAT,
            visual: {
              shape: "box",
              halfExtents: vec3Meters(0.6, 0.6, 0.6),
              colorHex: 0xf59e0b,
            },
            state: { kind: "prop" },
          },
          {
            id: sphereId,
            position: vec3Meters(2, 0.5, -3),
            velocity: vec3MetersPerSecond(0, 0, 0),
            rotation: IDENTITY_QUAT,
            visual: {
              shape: "sphere",
              radius: meters(0.4),
              colorHex: 0x22c55e,
            },
            state: { kind: "prop" },
          },
        ],
      };

      const frame2: RenderFrame = {
        tick: tick(2),
        alpha: 1,
        dtSeconds: FIXED_TIMESTEP_SECONDS,
        events: [{ tick: tick(2), type: "world_reset" }],
        entities: [
          {
            id: PLAYER_ENTITY_ID,
            position: vec3Meters(2, 0.6, -2),
            velocity: vec3MetersPerSecond(2, 0, 0),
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
              lookYaw: radians(0.4),
              lookPitch: radians(-0.1),
            },
          },
        ],
      };

      const alternateLevel: LevelConfig = {
        ...DEFAULT_LEVEL_CONFIG,
        id: "contract-alternate-level",
        groundHalfExtent: meters(16),
      };

      expect(() => {
        view.resize(0, 0);
        view.resize(-10, 600);
        view.resize(1280, 720);
      }).not.toThrow();

      assertDiagnosticsInvariants(view.inspectScene(), INITIAL_TICK, []);

      view.applyFrame(frame1);
      assertDiagnosticsInvariants(view.inspectScene(), 1, [PLAYER_ENTITY_ID, propId, sphereId]);

      view.setLevel(alternateLevel);
      view.applyFrame(frame2);
      assertDiagnosticsInvariants(view.inspectScene(), 2, [PLAYER_ENTITY_ID]);

      expect(() => view.dispose()).not.toThrow();
    });
  });
}
