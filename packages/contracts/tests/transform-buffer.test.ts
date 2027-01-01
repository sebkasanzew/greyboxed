import { describe, expect, it } from "vitest";
import {
  allocateTransformBuffer,
  type EntitySnapshot,
  entityId,
  IDENTITY_QUAT,
  interpolateTransformBuffers,
  packSnapshotsToFloat32,
  radians,
  TRANSFORM_STRIDE,
  vec3Meters,
  vec3MetersPerSecond,
  yawToQuat,
} from "../src";

function makePropEntity(
  id: string,
  pos: readonly [number, number, number],
  vel: readonly [number, number, number],
  rot: { readonly x: number; readonly y: number; readonly z: number; readonly w: number },
): EntitySnapshot {
  return {
    id: entityId(id),
    position: vec3Meters(pos[0], pos[1], pos[2]),
    velocity: vec3MetersPerSecond(vel[0], vel[1], vel[2]),
    rotation: rot,
    visual: { shape: "box", halfExtents: vec3Meters(0.5, 0.5, 0.5), colorHex: 0x38bdf8 },
    state: { kind: "prop" },
  };
}

function readQuat(buf: Float32Array, offset: number): readonly [number, number, number, number] {
  return [buf[offset] ?? 0, buf[offset + 1] ?? 0, buf[offset + 2] ?? 0, buf[offset + 3] ?? 0];
}

function expectSliceClose(actual: Float32Array, offset: number, expected: readonly number[]): void {
  for (let i = 0; i < expected.length; i += 1) {
    expect(actual[offset + i]).toBeCloseTo(expected[i] ?? 0, 5);
  }
}

describe("transform-buffer", () => {
  it("exposes stride 10 and allocates exact Float32Array length", () => {
    expect(TRANSFORM_STRIDE).toBe(10);
    expect(allocateTransformBuffer(12)).toBeInstanceOf(Float32Array);
    expect(allocateTransformBuffer(12).length).toBe(120);
    expect(allocateTransformBuffer(0).length).toBe(0);
    expect(() => allocateTransformBuffer(-1)).toThrow(RangeError);
    expect(() => allocateTransformBuffer(1.5)).toThrow(RangeError);
  });

  it("packs EntitySnapshot transforms into flat stride-10 Float32Array layout", () => {
    const rotA = yawToQuat(radians(Math.PI / 2));
    const entities: readonly EntitySnapshot[] = [
      makePropEntity("a", [1, 2, 3], [4, 5, 6], rotA),
      makePropEntity("b", [-7, 8.5, 0], [0.25, -1, 2], IDENTITY_QUAT),
    ];

    const out = allocateTransformBuffer(entities.length);
    expect(packSnapshotsToFloat32(entities, out)).toBe(2);
    expectSliceClose(out, 0, [1, 2, 3, 4, 5, 6, rotA.x, rotA.y, rotA.z, rotA.w]);
    expectSliceClose(out, 10, [-7, 8.5, 0, 0.25, -1, 2, 0, 0, 0, 1]);
    expect(() => packSnapshotsToFloat32(entities, allocateTransformBuffer(1))).toThrow(RangeError);
  });

  it("interpolates positions/velocities linearly and quaternions via shortest-arc nlerp", () => {
    const qStart = yawToQuat(radians(0));
    const qEnd = yawToQuat(radians(Math.PI / 2));
    const qEndFlipped = { x: -qEnd.x, y: -qEnd.y, z: -qEnd.z, w: -qEnd.w };

    const prev = allocateTransformBuffer(2);
    const curr = allocateTransformBuffer(2);
    const out = allocateTransformBuffer(2);

    packSnapshotsToFloat32(
      [
        makePropEntity("e0", [0, 10, -4], [0, 2, 0], qStart),
        makePropEntity("e1", [1, 1, 1], [0, 0, 0], qStart),
      ],
      prev,
    );
    packSnapshotsToFloat32(
      [
        makePropEntity("e0", [10, 20, 6], [4, 6, 8], qEndFlipped),
        makePropEntity("e1", [5, 5, 5], [0, 0, 0], { x: 0, y: 0, z: 0, w: -1 }),
      ],
      curr,
    );

    interpolateTransformBuffers(prev, curr, 2, 0.5, out);
    expectSliceClose(out, 0, [5, 15, 1, 2, 4, 4]);

    const expectedMid = yawToQuat(radians(Math.PI / 4));
    const [qx, qy, qz, qw] = readQuat(out, 6);
    expect(Math.hypot(qx, qy, qz, qw)).toBeCloseTo(1, 6);
    const dot = qx * expectedMid.x + qy * expectedMid.y + qz * expectedMid.z + qw * expectedMid.w;
    expect(Math.abs(dot)).toBeCloseTo(1, 5);

    const [e1x, e1y, e1z, e1w] = readQuat(out, 16);
    expect(Math.hypot(e1x, e1y, e1z, e1w)).toBeCloseTo(1, 6);
    expect(Math.abs(e1w)).toBeCloseTo(1, 6);
  });

  it("handles degenerate zero quaternions and validates buffer bounds", () => {
    const prev = allocateTransformBuffer(1);
    const curr = allocateTransformBuffer(1);
    const out = allocateTransformBuffer(1);

    interpolateTransformBuffers(prev, curr, 1, 0.5, out);
    expectSliceClose(out, 6, [0, 0, 0, 1]);

    const short = new Float32Array(TRANSFORM_STRIDE - 1);
    expect(() => interpolateTransformBuffers(short, curr, 1, 0.5, out)).toThrow(RangeError);
    expect(() => interpolateTransformBuffers(prev, short, 1, 0.5, out)).toThrow(RangeError);
    expect(() => interpolateTransformBuffers(prev, curr, 1, 0.5, short)).toThrow(RangeError);
  });
});
