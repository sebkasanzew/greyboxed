import { test } from "@fast-check/vitest";
import {
  entityId,
  FIXED_TIMESTEP_SECONDS,
  MAX_FRAME_DELTA_SECONDS,
  meters,
  type Quat,
  radians,
  type SimulationSnapshot,
  seed,
  tick,
  vec3Meters,
  vec3MetersPerSecond,
} from "@greyboxed/contracts";
import * as fc from "fast-check";
import { describe, expect } from "vitest";
import { clampAlpha, FixedTimestepAccumulator, hashSnapshot, SeededPrng, slerpQuat } from "../src";

const PROP_PARAMS = { numRuns: 150 } as const;
const finiteCoordArb = fc.double({ min: -100, max: 100, noNaN: true, noDefaultInfinity: true });
const alphaArb = fc.double({ min: 0, max: 1, noNaN: true, noDefaultInfinity: true });
const nonFiniteOrNonPosArb = fc.oneof(
  fc.double({ max: 0, noNaN: true, noDefaultInfinity: true }),
  fc.constantFrom(Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY),
);
const anyNumberArb = fc.oneof(
  fc.double(),
  fc.constantFrom(Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, -0, 0),
);
const unitQuatArb: fc.Arbitrary<Quat> = fc
  .tuple(
    fc.double({ min: -1, max: 1, noNaN: true, noDefaultInfinity: true }),
    fc.double({ min: -1, max: 1, noNaN: true, noDefaultInfinity: true }),
    fc.double({ min: -1, max: 1, noNaN: true, noDefaultInfinity: true }),
    fc.double({ min: -1, max: 1, noNaN: true, noDefaultInfinity: true }),
  )
  .filter(([x, y, z, w]) => Math.hypot(x, y, z, w) > 1e-4)
  .map(([x, y, z, w]) => {
    const len = Math.hypot(x, y, z, w);
    return { x: x / len, y: y / len, z: z / len, w: w / len };
  });

const quatDot = (a: Quat, b: Quat): number => a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w;
const quatLen = (q: Quat): number => Math.hypot(q.x, q.y, q.z, q.w);
const normalizeZero = (n: number): number => (n === 0 ? 0 : n);
const flipZero = (n: number): number => (n === 0 ? -0 : n);

describe("slerpQuat and clampAlpha properties", () => {
  test.prop([unitQuatArb, unitQuatArb, anyNumberArb], PROP_PARAMS)(
    "preserves unit norm across unit quaternions and arbitrary alpha values",
    (a, b, t) => {
      expect(quatLen(slerpQuat(a, b, t))).toBeCloseTo(1, 6);
    },
  );

  test.prop([unitQuatArb, anyNumberArb], PROP_PARAMS)(
    "satisfies identity slerp(q, q, t) ≈ ±q",
    (q, t) => {
      expect(Math.abs(quatDot(slerpQuat(q, q, t), q))).toBeCloseTo(1, 6);
    },
  );

  test.prop([unitQuatArb, unitQuatArb, alphaArb], PROP_PARAMS)(
    "preserves antipodal shortest-arc equivalence slerp(a, -b, t) ≈ slerp(a, b, t)",
    (a, b, t) => {
      fc.pre(Math.abs(quatDot(a, b)) > 1e-6);
      const negB: Quat = { x: -b.x, y: -b.y, z: -b.z, w: -b.w };
      expect(quatDot(slerpQuat(a, b, t), slerpQuat(a, negB, t))).toBeCloseTo(1, 6);
    },
  );

  test.prop([unitQuatArb, unitQuatArb], PROP_PARAMS)(
    "matches endpoints at t=0 and t=1 up to double-cover sign",
    (a, b) => {
      expect(Math.abs(quatDot(slerpQuat(a, b, 0), a))).toBeCloseTo(1, 6);
      expect(Math.abs(quatDot(slerpQuat(a, b, 1), b))).toBeCloseTo(1, 6);
    },
  );

  test.prop([anyNumberArb], PROP_PARAMS)(
    "clampAlpha stays finite in [0, 1] and handles NaN, ±Infinity, and -0 safely",
    (raw) => {
      const clamped = clampAlpha(raw);
      expect(Number.isFinite(clamped)).toBe(true);
      expect(clamped).toBeGreaterThanOrEqual(0);
      expect(clamped).toBeLessThanOrEqual(1);
      expect(Object.is(clamped, -0)).toBe(false);
      if (!Number.isFinite(raw)) {
        expect(clamped).toBe(1);
      }
    },
  );
});

describe("FixedTimestepAccumulator properties", () => {
  test.prop([fc.array(anyNumberArb, { minLength: 1, maxLength: 30 })], PROP_PARAMS)(
    "yields non-negative integer ticks and 0 <= alpha < 1 for arbitrary deltas",
    (deltas) => {
      const acc = new FixedTimestepAccumulator();
      for (const dt of deltas) {
        const res = acc.accumulate(dt);
        expect(Number.isInteger(res.ticks)).toBe(true);
        expect(res.ticks).toBeGreaterThanOrEqual(0);
        expect(res.alpha).toBeGreaterThanOrEqual(0);
        expect(res.alpha).toBeLessThan(1);
      }
    },
  );

  test.prop([nonFiniteOrNonPosArb], PROP_PARAMS)(
    "ignores negative, NaN, and ±Infinity deltas without advancing state",
    (badDelta) => {
      expect(new FixedTimestepAccumulator().accumulate(badDelta)).toEqual({ ticks: 0, alpha: 0 });
    },
  );

  test.prop(
    [
      fc.double({ min: 0, max: MAX_FRAME_DELTA_SECONDS, noNaN: true, noDefaultInfinity: true }),
      fc.integer({ min: 1, max: 10 }),
    ],
    PROP_PARAMS,
  )("preserves total accumulated time when splitting dt into N sub-steps", (dt, slices) => {
    const singleRes = new FixedTimestepAccumulator().accumulate(dt);
    const singleElapsed = (singleRes.ticks + singleRes.alpha) * FIXED_TIMESTEP_SECONDS;

    const split = new FixedTimestepAccumulator();
    let splitTicks = 0;
    let splitAlpha = 0;
    for (let i = 0; i < slices; i += 1) {
      const res = split.accumulate(dt / slices);
      splitTicks += res.ticks;
      splitAlpha = res.alpha;
    }
    const splitElapsed = (splitTicks + splitAlpha) * FIXED_TIMESTEP_SECONDS;
    expect(Math.abs(splitElapsed - singleElapsed)).toBeLessThan(1e-9);
  });
});

describe("hashSnapshot properties", () => {
  test.prop(
    [
      fc.record({
        t: fc.integer({ min: 0, max: 10_000 }),
        s: fc.integer({ min: 0, max: 0xffff_ffff }),
        pos: fc.tuple(finiteCoordArb, finiteCoordArb, finiteCoordArb),
        yaw: finiteCoordArb,
        pitch: finiteCoordArb,
        rot: unitQuatArb,
        grounded: fc.boolean(),
      }),
    ],
    PROP_PARAMS,
  )("is key-order independent and treats -0 identically to +0", (sample) => {
    const px = normalizeZero(sample.pos[0]);
    const py = normalizeZero(sample.pos[1]);
    const pz = normalizeZero(sample.pos[2]);
    const yaw = normalizeZero(sample.yaw);
    const pitch = normalizeZero(sample.pitch);
    const { rot } = sample;

    const canonical: SimulationSnapshot = {
      tick: tick(sample.t),
      seed: seed(sample.s),
      entities: [
        {
          id: entityId("p1"),
          position: vec3Meters(px, py, pz),
          velocity: vec3MetersPerSecond(0, 0, 0),
          rotation: rot,
          visual: { shape: "sphere", radius: meters(0.5), colorHex: 0x38bdf8 },
          state: {
            kind: "player",
            grounded: sample.grounded,
            lookYaw: radians(yaw),
            lookPitch: radians(pitch),
          },
        },
      ],
    };
    const reorderedNegZero: SimulationSnapshot = {
      entities: [
        {
          state: {
            lookPitch: radians(flipZero(pitch)),
            grounded: sample.grounded,
            lookYaw: radians(flipZero(yaw)),
            kind: "player",
          },
          visual: { colorHex: 0x38bdf8, radius: meters(0.5), shape: "sphere" },
          rotation: {
            w: flipZero(rot.w),
            z: flipZero(rot.z),
            y: flipZero(rot.y),
            x: flipZero(rot.x),
          },
          velocity: vec3MetersPerSecond(-0, -0, -0),
          position: vec3Meters(flipZero(px), flipZero(py), flipZero(pz)),
          id: entityId("p1"),
        },
      ],
      seed: seed(sample.s),
      tick: tick(sample.t),
    };

    const hash = hashSnapshot(canonical);
    expect(hash).toMatch(/^[0-9a-f]{8}$/);
    expect(hashSnapshot(reorderedNegZero)).toBe(hash);
  });
});

describe("SeededPrng properties", () => {
  test.prop(
    [fc.integer({ min: 0, max: 0xffff_ffff }), fc.integer({ min: 1, max: 25 })],
    PROP_PARAMS,
  )("produces bit-for-bit identical uint32 and float streams for equal seeds", (s, draws) => {
    const a = new SeededPrng(seed(s));
    const b = new SeededPrng(seed(s));
    for (let i = 0; i < draws; i += 1) {
      expect(a.nextUint32()).toBe(b.nextUint32());
      const fa = a.nextFloat();
      expect(Object.is(fa, b.nextFloat())).toBe(true);
      expect(fa).toBeGreaterThanOrEqual(0);
      expect(fa).toBeLessThan(1);
    }
  });

  test.prop(
    [
      fc.integer({ min: 0, max: 0xffff_ffff }),
      fc.double({ min: -1e12, max: 1e12, noNaN: true, noDefaultInfinity: true }),
      fc.double({ min: 0, max: 1e12, noNaN: true, noDefaultInfinity: true }),
    ],
    PROP_PARAMS,
  )("nextRange(min, max) stays within [min, max]", (s, min, span) => {
    const max = min + span;
    const value = new SeededPrng(seed(s)).nextRange(min, max);
    expect(Number.isFinite(value)).toBe(true);
    expect(value).toBeGreaterThanOrEqual(min);
    expect(value).toBeLessThanOrEqual(max);
  });
});
