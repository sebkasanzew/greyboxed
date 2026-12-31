import {
  DEFAULT_SEED,
  entityId,
  IDENTITY_QUAT,
  LANDMARK_PROP_ENTITY_ID,
  meters,
  PLAYER_CAPSULE_HALF_HEIGHT,
  PLAYER_CAPSULE_RADIUS,
  PLAYER_ENTITY_ID,
  radians,
  type SimulationSnapshot,
  seconds,
  selectPrimaryPlayer,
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
        id: PLAYER_ENTITY_ID,
        position: vec3Meters(x, 0.6, 0),
        velocity: vec3MetersPerSecond(x, 1, -2),
        rotation,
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
        position: vec3Meters(propX, 0.6, -3),
        velocity: vec3MetersPerSecond(1, 2, 3),
        rotation: IDENTITY_QUAT,
        visual: { shape: "box", halfExtents: vec3Meters(0.6, 0.6, 0.6), colorHex: 0xf59e0b },
        state: { kind: "prop" },
      },
    ],
  };
}

function withPlayerAnim(
  snapshot: SimulationSnapshot,
  animation: { readonly clip: string; readonly speed: number; readonly loop: boolean },
): SimulationSnapshot {
  const [player, ...rest] = snapshot.entities;
  return player === undefined
    ? snapshot
    : { ...snapshot, entities: [{ ...player, animation }, ...rest] };
}

describe("kind-agnostic spatial interpolation", () => {
  it("clamps alpha, lerps vectors, and slerps quaternions across edge cases", () => {
    expect(clampAlpha(Number.NaN)).toBe(1);
    expect(clampAlpha(Number.POSITIVE_INFINITY)).toBe(1);
    expect(clampAlpha(-0.5)).toBe(0);
    expect(clampAlpha(0)).toBe(0);
    expect(clampAlpha(0.25)).toBe(0.25);
    expect(clampAlpha(1)).toBe(1);
    expect(clampAlpha(2)).toBe(1);

    expect(lerpVec3Meters(vec3Meters(2, 4, -4), vec3Meters(10, 8, 4), 0.25)).toEqual(
      vec3Meters(4, 5, -2),
    );
    expect(
      lerpVec3Velocity(vec3MetersPerSecond(2, 4, -6), vec3MetersPerSecond(10, -4, 2), 0.5),
    ).toEqual(vec3MetersPerSecond(6, 0, -2));

    const qA = { x: 0.5, y: 0.5, z: 0.5, w: 0.5 };
    const qB = { x: -0.5, y: 0.5, z: 0.5, w: 0.5 };
    const mid = slerpQuat(qA, qB, 0.5);
    expect(mid.x).toBeCloseTo(0, 6);
    expect(mid.y).toBeCloseTo(1 / Math.sqrt(3), 6);

    const negB = { x: -qB.x, y: -qB.y, z: -qB.z, w: -qB.w };
    const shortQuarter = slerpQuat(qA, negB, 0.25);
    const posQuarter = slerpQuat(qA, qB, 0.25);
    expect(shortQuarter.x).toBeCloseTo(posQuarter.x, 6);
    expect(shortQuarter.y).toBeCloseTo(posQuarter.y, 6);

    const nearA = { x: 0, y: 0, z: 0, w: 1 };
    const nearB = { x: 0, y: 0.02, z: 0, w: Math.sqrt(1 - 0.0004) };
    const nearQuarter = slerpQuat(nearA, nearB, 0.25);
    expect(nearQuarter.y).toBeCloseTo(0.005, 4);
    expect(Math.hypot(nearQuarter.x, nearQuarter.y, nearQuarter.z, nearQuarter.w)).toBeCloseTo(
      1,
      6,
    );

    expect(slerpQuat({ x: 2, y: 0, z: 0, w: 0 }, { x: 2, y: 0, z: 0, w: 0 }, 0.5).x).toBeCloseTo(
      1,
      6,
    );
    expect(slerpQuat({ x: 0, y: 0, z: 0, w: 0 }, { x: 0, y: 0, z: 0, w: 0 }, 0.5)).toEqual(
      IDENTITY_QUAT,
    );
  });

  it("interpolates spatial transforms while snapping on non-advancing ticks, new ids, or kind changes", () => {
    const rot90Y = { x: 0, y: Math.SQRT1_2, z: 0, w: Math.SQRT1_2 };
    const prev = makeSnapshot(1, 2, -4, IDENTITY_QUAT);
    const curr = makeSnapshot(2, 10, -2, rot90Y);

    const frame = interpolateSnapshots({ previous: prev, current: curr }, 0.5, seconds(0.01));
    expect(frame.tick).toBe(2);
    expect(frame.alpha).toBe(0.5);
    expect(frame.dtSeconds).toBe(0.01);
    expect(frame.events).toEqual([]);
    const player = selectPrimaryPlayer(frame.entities);
    expect(player?.position.x).toBe(6);
    expect(player?.velocity.x).toBe(6);
    expect(player?.rotation.y).toBeCloseTo(Math.sin(Math.PI / 8), 6);
    expect(frame.entities[1]?.position.x).toBe(-3);

    const regressed = interpolateSnapshots({ previous: curr, current: prev }, 0.25);
    expect(regressed.alpha).toBe(1);
    expect(selectPrimaryPlayer(regressed.entities)?.position.x).toBe(2);

    const changedKind: SimulationSnapshot = {
      tick: tick(3),
      seed: DEFAULT_SEED,
      entities: [
        {
          id: PLAYER_ENTITY_ID,
          position: vec3Meters(20, 1, 2),
          velocity: vec3MetersPerSecond(5, 0, 0),
          rotation: IDENTITY_QUAT,
          visual: { shape: "sphere", radius: meters(0.5), colorHex: 0xffffff },
          state: { kind: "prop" },
        },
        {
          id: entityId("brand-new"),
          position: vec3Meters(7, 1, 2),
          velocity: vec3MetersPerSecond(1, 0, 0),
          rotation: IDENTITY_QUAT,
          visual: { shape: "sphere", radius: meters(0.5), colorHex: 0xffffff },
          state: { kind: "prop" },
        },
      ],
    };
    const changedFrame = interpolateSnapshots({ previous: curr, current: changedKind }, 0.5);
    expect(changedFrame.entities[0]?.position).toEqual(vec3Meters(20, 1, 2));
    expect(changedFrame.entities[1]?.position).toEqual(vec3Meters(7, 1, 2));
  });

  it("preserves current animation when present and omits it when absent", () => {
    const idleAnim = { clip: "idle", speed: 1, loop: true };
    const runAnim = { clip: "run", speed: 1.5, loop: false };
    const prevBase = makeSnapshot(1, 0);
    const currBase = makeSnapshot(2, 4);
    const prevWithIdle = withPlayerAnim(prevBase, idleAnim);
    const currWithRun = withPlayerAnim(currBase, runAnim);

    const presentFrame = interpolateSnapshots(
      { previous: prevWithIdle, current: currWithRun },
      0.5,
    );
    expect(presentFrame.entities[0]?.animation).toEqual(runAnim);
    expect(presentFrame.entities[1]?.animation).toBeUndefined();
    expect("animation" in (presentFrame.entities[1] ?? {})).toBe(false);

    const absentFrame = interpolateSnapshots({ previous: prevWithIdle, current: currBase }, 0.5);
    expect(absentFrame.entities[0]?.animation).toBeUndefined();
    expect("animation" in (absentFrame.entities[0] ?? {})).toBe(false);
  });
});
