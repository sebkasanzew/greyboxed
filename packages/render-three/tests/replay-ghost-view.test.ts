import {
  DEFAULT_LEVEL_CONFIG,
  entityId,
  IDENTITY_QUAT,
  PLAYER_CAPSULE_HALF_HEIGHT,
  PLAYER_CAPSULE_RADIUS,
  PLAYER_ENTITY_ID,
  radians,
  type SimulationSnapshot,
  seed,
  tick,
  vec3Meters,
  vec3MetersPerSecond,
} from "@greyboxed/contracts";
import { GridHelper, Line, Mesh } from "three";
import { describe, expect, it } from "vitest";
import { ReplayGhostScene } from "../src";

function makeSnapshot(t: number, playerX: number, playerZ: number): SimulationSnapshot {
  return {
    tick: tick(t),
    seed: seed(1337),
    entities: [
      {
        id: PLAYER_ENTITY_ID,
        position: vec3Meters(playerX, 0.6, playerZ),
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
      {
        id: entityId("crate-1"),
        position: vec3Meters(-2, 0.5, -2),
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

describe("ReplayGhostScene", () => {
  it("renders primary solid meshes, optional ghost wireframe meshes, and trajectory lines", () => {
    const view = new ReplayGhostScene(DEFAULT_LEVEL_CONFIG);
    const primarySnap = makeSnapshot(75, 2.5, -4);
    const ghostSnap = makeSnapshot(75, -1.5, -3.5);

    view.setTrajectories(
      [vec3Meters(0, 0.6, 0), vec3Meters(2.5, 0.6, -4)],
      [vec3Meters(0, 0.6, 0), vec3Meters(-1.5, 0.6, -3.5)],
    );
    view.applyReplayFrame({ primary: primarySnap, ghost: ghostSnap });

    const meshes = view.scene.children.filter((obj) => obj instanceof Mesh);
    const lines = view.scene.children.filter(
      (obj) => obj instanceof Line && !(obj instanceof GridHelper),
    );
    // 2 static level objects + 2 primary entities + 2 ghost entities
    expect(meshes.length).toBeGreaterThanOrEqual(6);
    // Primary trajectory + ghost trajectory + divergence connector
    expect(lines.length).toBe(3);

    // Divergence connector becomes visible when primary and ghost separate
    expect(view.divergenceLine.visible).toBe(true);
    expect(view.primaryEntityCount).toBe(2);
    expect(view.ghostEntityCount).toBe(2);

    // Removing ghost clears ghost meshes and hides divergence line
    view.applyReplayFrame({ primary: primarySnap });
    expect(view.ghostEntityCount).toBe(0);
    expect(view.divergenceLine.visible).toBe(false);

    // Matching positions keep connector hidden
    view.applyReplayFrame({ primary: primarySnap, ghost: primarySnap });
    expect(view.ghostEntityCount).toBe(2);
    expect(view.divergenceLine.visible).toBe(false);

    view.resize(1280, 720);
    expect(view.camera.aspect).toBeCloseTo(1280 / 720, 5);
    view.resize(0, 0);
    expect(view.camera.aspect).toBeCloseTo(1280 / 720, 5);

    view.dispose();
    expect(view.primaryEntityCount).toBe(0);
    expect(view.ghostEntityCount).toBe(0);
  });
});
