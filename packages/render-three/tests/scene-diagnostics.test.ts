import {
  DEFAULT_LEVEL_CONFIG,
  entityId,
  FIXED_TIMESTEP_SECONDS,
  GROUND_ENTITY_ID,
  GROUND_THICKNESS,
  IDENTITY_QUAT,
  LEVEL_GROUND_HALF_EXTENT,
  meters,
  PLAYER_CAPSULE_HALF_HEIGHT,
  PLAYER_CAPSULE_RADIUS,
  PLAYER_ENTITY_ID,
  type RenderFrame,
  radians,
  STEP_PLATFORM_ENTITY_ID,
  tick,
  vec3Meters,
  vec3MetersPerSecond,
} from "@greyboxed/contracts";
import { describe, expect, it } from "vitest";
import { ThreeSceneView } from "../src";
import {
  analyzeFramebufferPixels,
  type PixelReadableGlContext,
  probeWebGlFramebuffer,
  SCENE_BACKGROUND_RGB,
} from "../src/scene-diagnostics";

function makePlayerAndPropFrame(
  t: number,
  playerY: number,
  playerZ: number,
  behindPropPos: { readonly x: number; readonly y: number; readonly z: number },
  playerX = 0,
): RenderFrame {
  const behindPropId = entityId("prop-behind-camera");
  return {
    tick: tick(t),
    alpha: 1,
    dtSeconds: FIXED_TIMESTEP_SECONDS,
    events: [{ tick: tick(t), type: "world_reset" }],
    entities: [
      {
        id: PLAYER_ENTITY_ID,
        position: vec3Meters(playerX, playerY, playerZ),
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
      {
        id: behindPropId,
        position: vec3Meters(behindPropPos.x, behindPropPos.y, behindPropPos.z),
        velocity: vec3MetersPerSecond(0, 0, 0),
        rotation: IDENTITY_QUAT,
        visual: {
          shape: "box",
          halfExtents: vec3Meters(0.5, 0.5, 0.5),
          colorHex: 0xf59e0b,
        },
        state: { kind: "prop" },
      },
    ],
  };
}

describe("ThreeSceneView inspectScene spatial diagnostics", () => {
  it("reports in-frustum vs behind-camera entities and bounding box sizes", () => {
    const view = new ThreeSceneView(DEFAULT_LEVEL_CONFIG);
    view.resize(1280, 720);
    // Player at (0, 0.6, 0) puts camera at (0, 7.1, 10) looking toward (0, 1.1, 0).
    // Prop at (0, 1, 20) is strictly behind the camera.
    view.applyFrame(makePlayerAndPropFrame(7, 0.6, 0, { x: 0, y: 1, z: 20 }));

    const diag = view.inspectScene();
    expect(diag.tick).toBe(7);
    expect(diag.visibleEntityIds).toContain(PLAYER_ENTITY_ID);
    expect(diag.visibleEntityIds).not.toContain(entityId("prop-behind-camera"));

    const player = diag.entities.find((entry) => entry.id === PLAYER_ENTITY_ID);
    const behindProp = diag.entities.find((entry) => entry.id === entityId("prop-behind-camera"));
    expect(player?.inFrustum).toBe(true);
    expect(behindProp?.inFrustum).toBe(false);
    expect(player?.distanceToCameraMeters).toBeGreaterThan(5);
    expect(player?.boundingBoxSizeMeters.y).toBeCloseTo(
      (PLAYER_CAPSULE_HALF_HEIGHT + PLAYER_CAPSULE_RADIUS) * 2,
      4,
    );
    expect(behindProp?.boundingBoxSizeMeters).toEqual({ x: 1, y: 1, z: 1 });

    view.dispose();
  });

  it("computes ground clearance for grounded, floating, sunken, platform, and void entities", () => {
    const view = new ThreeSceneView(DEFAULT_LEVEL_CONFIG);
    view.resize(1280, 720);

    // Capsule total half-height is 0.25 + 0.35 = 0.6
    view.applyFrame(makePlayerAndPropFrame(1, 0.6, 0, { x: 0, y: 2.6, z: 0 }));
    let diag = view.inspectScene();
    expect(diag.entities.find((e) => e.id === PLAYER_ENTITY_ID)?.groundClearanceMeters).toBeCloseTo(
      0,
      4,
    );

    // Floating 2m above ground (center 2.6, bottom 2.0, ground top 0.0)
    view.applyFrame(makePlayerAndPropFrame(2, 2.6, 0, { x: 0, y: 0.5, z: 0 }));
    diag = view.inspectScene();
    expect(diag.entities.find((e) => e.id === PLAYER_ENTITY_ID)?.groundClearanceMeters).toBeCloseTo(
      2,
      4,
    );

    // Sunken 0.2m into ground (center 0.4, bottom -0.2, ground top 0.0)
    view.applyFrame(makePlayerAndPropFrame(3, 0.4, 0, { x: 0, y: 0.5, z: 0 }));
    diag = view.inspectScene();
    expect(diag.entities.find((e) => e.id === PLAYER_ENTITY_ID)?.groundClearanceMeters).toBeCloseTo(
      -0.2,
      4,
    );

    // Standing on step platform (platform top is y=0.5 at x=4, z=-5)
    view.applyFrame(makePlayerAndPropFrame(4, 1.1, -5, { x: 0, y: 0.5, z: 0 }, 4));
    diag = view.inspectScene();
    expect(diag.entities.find((e) => e.id === PLAYER_ENTITY_ID)?.groundClearanceMeters).toBeCloseTo(
      0,
      4,
    );

    // Over empty void beyond ground half-extent (12m)
    view.applyFrame(
      makePlayerAndPropFrame(5, 0.6, LEVEL_GROUND_HALF_EXTENT + 5, { x: 0, y: 0.5, z: 0 }),
    );
    diag = view.inspectScene();
    expect(diag.entities.find((e) => e.id === PLAYER_ENTITY_ID)?.groundClearanceMeters).toBeNull();

    // Verify fixture IDs match expected level static setup
    expect(GROUND_ENTITY_ID).toBe("level-ground");
    expect(STEP_PLATFORM_ENTITY_ID).toBe("level-platform-north");
    expect(GROUND_THICKNESS).toBe(meters(1));

    view.dispose();
  });
});

describe("framebuffer health probe", () => {
  it("classifies empty, background-only, solid flat color, and varied scenes accurately", () => {
    expect(analyzeFramebufferPixels(new Uint8Array(0))).toEqual({
      sampledPixels: 0,
      nonBackgroundRatio: 0,
      luminanceVariance: 0,
      isBlank: true,
    });

    const bgOnly = new Uint8Array(16 * 4);
    for (let i = 0; i < bgOnly.length; i += 4) {
      bgOnly[i] = SCENE_BACKGROUND_RGB[0];
      bgOnly[i + 1] = SCENE_BACKGROUND_RGB[1];
      bgOnly[i + 2] = SCENE_BACKGROUND_RGB[2];
      bgOnly[i + 3] = 255;
    }
    expect(analyzeFramebufferPixels(bgOnly).isBlank).toBe(true);
    expect(analyzeFramebufferPixels(bgOnly).nonBackgroundRatio).toBe(0);

    // Uniform non-background color has zero luminance variance -> still blank (broken shader)
    const solidRed = new Uint8Array(16 * 4);
    for (let i = 0; i < solidRed.length; i += 4) {
      solidRed[i] = 220;
      solidRed[i + 1] = 20;
      solidRed[i + 2] = 20;
      solidRed[i + 3] = 255;
    }
    expect(analyzeFramebufferPixels(solidRed).nonBackgroundRatio).toBe(1);
    expect(analyzeFramebufferPixels(solidRed).luminanceVariance).toBe(0);
    expect(analyzeFramebufferPixels(solidRed).isBlank).toBe(true);

    // Mock GL context producing alternating background and bright pixels across 9 patches
    let callCount = 0;
    const mockGl: PixelReadableGlContext = {
      drawingBufferWidth: 320,
      drawingBufferHeight: 240,
      RGBA: 0x1908,
      UNSIGNED_BYTE: 0x1401,
      readPixels(_x, _y, width, height, _format, _type, pixels): void {
        callCount += 1;
        for (let i = 0; i < width * height; i += 1) {
          const offset = i * 4;
          const bright = (i + callCount) % 2 === 0;
          pixels[offset] = bright ? 56 : SCENE_BACKGROUND_RGB[0];
          pixels[offset + 1] = bright ? 189 : SCENE_BACKGROUND_RGB[1];
          pixels[offset + 2] = bright ? 248 : SCENE_BACKGROUND_RGB[2];
          pixels[offset + 3] = 255;
        }
      },
    };
    const health = probeWebGlFramebuffer(mockGl);
    expect(callCount).toBe(9);
    expect(health).not.toBeNull();
    expect(health?.sampledPixels).toBe(9 * 4 * 4);
    expect(health?.isBlank).toBe(false);
    expect(health?.nonBackgroundRatio).toBeCloseTo(0.5, 2);
    expect(health?.luminanceVariance).toBeGreaterThan(0.05);

    const zeroGl: PixelReadableGlContext = {
      ...mockGl,
      drawingBufferWidth: 0,
      drawingBufferHeight: 0,
    };
    expect(probeWebGlFramebuffer(zeroGl)).toBeNull();
  });
});
