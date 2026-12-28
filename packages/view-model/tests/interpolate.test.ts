import {
  DEFAULT_SEED,
  entityId,
  IDENTITY_QUAT,
  LANDMARK_PROP_ENTITY_ID,
  meters,
  PLAYER_ENTITY_ID,
  PLAYER_HALF_EXTENT,
  type SimulationSnapshot,
  tick,
  vec3Meters,
  vec3MetersPerSecond,
} from "@greyboxed/contracts";
import { describe, expect, it } from "vitest";
import {
  clampAlpha,
  interpolateSnapshots,
  lerpVec3Meters,
  lerpVec3Velocity,
  selectPrimaryPlayer,
  slerpQuat,
} from "../src";

function makeSnapshot(
  t: number,
  x: number,
  propX = -4,
  rotation = IDENTITY_QUAT,
): SimulationSnapshot {
  return {
    tick: tick(t),
    seed: DEFAULT_SEED,
    entities: [
      {
        kind: "player",
        id: PLAYER_ENTITY_ID,
        position: vec3Meters(x, 0.5, 0),
        velocity: vec3MetersPerSecond(x, 1, -2),
        rotation,
        halfExtent: PLAYER_HALF_EXTENT,
        grounded: true,
      },
      {
        kind: "prop",
        id: LANDMARK_PROP_ENTITY_ID,
        position: vec3Meters(propX, 0.6, -3),
        velocity: vec3MetersPerSecond(1, 2, 3),
        rotation: IDENTITY_QUAT,
        halfExtent: meters(0.6),
      },
    ],
  };
}

describe("view-model interpolation", () => {
  it("clamps alpha into [0, 1] and defaults non-finite to 1", () => {
    expect(clampAlpha(Number.NaN)).toBe(1);
    expect(clampAlpha(Number.POSITIVE_INFINITY)).toBe(1);
    expect(clampAlpha(-0.5)).toBe(0);
    expect(clampAlpha(0)).toBe(0);
    expect(clampAlpha(0.25)).toBe(0.25);
    expect(clampAlpha(1)).toBe(1);
    expect(clampAlpha(2)).toBe(1);
  });

  it("lerps position and velocity vectors from non-zero origins", () => {
    expect(lerpVec3Meters(vec3Meters(2, 4, -4), vec3Meters(10, 8, 4), 0.25)).toEqual(
      vec3Meters(4, 5, -2),
    );
    expect(
      lerpVec3Velocity(vec3MetersPerSecond(2, 4, -6), vec3MetersPerSecond(10, -4, 2), 0.5),
    ).toEqual(vec3MetersPerSecond(6, 0, -2));
  });

  it("slerps 3D quaternions across short path, negative dot, near-parallel, and zero length", () => {
    const qA = { x: 0.5, y: 0.5, z: 0.5, w: 0.5 };
    const qB = { x: 0.5, y: -0.5, z: 0.5, w: 0.5 };
    // dot(qA, qB) = 0.5 -> theta = 60 deg
    const mid = slerpQuat(qA, qB, 0.5);
    expect(mid.x).toBeCloseTo(1 / Math.sqrt(3), 6);
    expect(mid.y).toBeCloseTo(0, 6);
    expect(mid.z).toBeCloseTo(1 / Math.sqrt(3), 6);
    expect(mid.w).toBeCloseTo(1 / Math.sqrt(3), 6);

    // Negative dot flips target to take the shortest path
    const negB = { x: -qB.x, y: -qB.y, z: -qB.z, w: -qB.w };
    const shortMid = slerpQuat(qA, negB, 0.5);
    expect(shortMid.x).toBeCloseTo(mid.x, 6);
    expect(shortMid.y).toBeCloseTo(mid.y, 6);
    expect(shortMid.z).toBeCloseTo(mid.z, 6);
    expect(shortMid.w).toBeCloseTo(mid.w, 6);

    // Near-parallel (dot > 0.9995) uses normalized lerp
    const nearA = { x: 0.1, y: 0.2, z: 0.3, w: Math.sqrt(1 - 0.14) };
    const nearB = {
      x: 0.105,
      y: 0.205,
      z: 0.305,
      w: Math.sqrt(1 - 0.105 ** 2 - 0.205 ** 2 - 0.305 ** 2),
    };
    const nearMid = slerpQuat(nearA, nearB, 0.5);
    const len = Math.hypot(nearMid.x, nearMid.y, nearMid.z, nearMid.w);
    expect(len).toBeCloseTo(1, 6);
    expect(nearMid.x).toBeCloseTo(0.1025, 4);

    // Non-unit inputs get normalized by division by length
    const unnormalized = slerpQuat({ x: 2, y: 0, z: 0, w: 0 }, { x: 2, y: 0, z: 0, w: 0 }, 0.5);
    expect(unnormalized.x).toBeCloseTo(1, 6);

    // Zero-length fallback returns identity
    const zero = { x: 0, y: 0, z: 0, w: 0 };
    expect(slerpQuat(zero, zero, 0.5)).toEqual(IDENTITY_QUAT);
  });

  it("interpolates entities across ticks and snaps on non-advancing ticks", () => {
    const rot90Y = { x: 0, y: Math.SQRT1_2, z: 0, w: Math.SQRT1_2 };
    const prev = makeSnapshot(1, 2, -4, IDENTITY_QUAT);
    const curr = makeSnapshot(2, 10, -2, rot90Y);

    const frame = interpolateSnapshots({ previous: prev, current: curr }, 0.5);
    expect(frame.tick).toBe(2);
    expect(frame.alpha).toBe(0.5);
    const player = selectPrimaryPlayer(frame);
    expect(player?.position.x).toBe(6);
    expect(player?.velocity.x).toBe(6);
    expect(player?.rotation.y).toBeCloseTo(Math.sin(Math.PI / 8), 6);
    expect(frame.entities[1]?.kind).toBe("prop");
    expect(frame.entities[1]?.position.x).toBe(-3);

    const snapped = interpolateSnapshots({ previous: curr, current: curr }, 0.25);
    expect(snapped.alpha).toBe(1);
    expect(selectPrimaryPlayer(snapped)?.position.x).toBe(10);
  });

  it("snaps on kind mismatch or newly spawned entities", () => {
    const rot90Y = { x: 0, y: Math.SQRT1_2, z: 0, w: Math.SQRT1_2 };
    const curr = makeSnapshot(2, 10, -2, rot90Y);

    const changedKind: SimulationSnapshot = {
      tick: tick(3),
      seed: DEFAULT_SEED,
      entities: [
        {
          kind: "prop",
          id: PLAYER_ENTITY_ID,
          position: vec3Meters(20, 1, 2),
          velocity: vec3MetersPerSecond(5, 0, 0),
          rotation: IDENTITY_QUAT,
          halfExtent: meters(0.5),
        },
        {
          kind: "prop",
          id: entityId("brand-new"),
          position: vec3Meters(7, 1, 2),
          velocity: vec3MetersPerSecond(1, 0, 0),
          rotation: IDENTITY_QUAT,
          halfExtent: meters(0.5),
        },
      ],
    };
    const changedFrame = interpolateSnapshots({ previous: curr, current: changedKind }, 0.5);
    expect(selectPrimaryPlayer(changedFrame)).toBeUndefined();
    expect(changedFrame.entities[0]?.position).toEqual(vec3Meters(20, 1, 2));
    expect(changedFrame.entities[0]?.rotation).toEqual(IDENTITY_QUAT);
    expect(changedFrame.entities[1]?.position).toEqual(vec3Meters(7, 1, 2));
  });
});
