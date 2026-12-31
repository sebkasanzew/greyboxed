import { MAX_LOOK_PITCH_RADIANS, radians, seconds, tick } from "@greyboxed/contracts";
import { describe, expect, it } from "vitest";
import {
  createInputFrame,
  EMPTY_INTENT,
  FixedTimestepAccumulator,
  InputFrameQueue,
  sanitizeIntent,
} from "../src";

describe("sanitizeIntent and InputFrameQueue", () => {
  it("clamps axes and pitch, wraps lookYaw into [-PI, PI], zeroes non-finite values, and exposes EMPTY_INTENT", () => {
    expect(EMPTY_INTENT).toEqual({
      moveX: 0,
      moveZ: 0,
      lookYaw: radians(0),
      lookPitch: radians(0),
      jump: false,
      interact: false,
      reset: false,
    });

    const clamped = sanitizeIntent({
      moveX: 2.5,
      moveZ: -3,
      lookYaw: Math.PI * 2.5,
      lookPitch: 5,
      jump: true,
      interact: true,
      reset: false,
    });
    expect(clamped.moveX).toBe(1);
    expect(clamped.moveZ).toBe(-1);
    expect(clamped.lookYaw).toBeCloseTo(Math.PI * 0.5, 6);
    expect(clamped.lookPitch).toBe(MAX_LOOK_PITCH_RADIANS);
    expect(clamped.interact).toBe(true);

    const negPitch = sanitizeIntent({
      moveX: 0.25,
      moveZ: -0.75,
      lookYaw: -Math.PI * 2.5,
      lookPitch: -5,
      jump: false,
      reset: false,
    });
    expect(negPitch.moveX).toBe(0.25);
    expect(negPitch.moveZ).toBe(-0.75);
    expect(negPitch.lookYaw).toBeCloseTo(-Math.PI * 0.5, 6);
    expect(negPitch.lookPitch).toBe(0 - MAX_LOOK_PITCH_RADIANS);

    const nonFinite = sanitizeIntent({
      moveX: Number.NaN,
      moveZ: Number.POSITIVE_INFINITY,
      lookYaw: Number.NaN,
      lookPitch: Number.NEGATIVE_INFINITY,
      jump: false,
      reset: true,
    });
    expect(nonFinite).toEqual({
      moveX: 0,
      moveZ: 0,
      lookYaw: radians(0),
      lookPitch: radians(0),
      jump: false,
      interact: false,
      reset: true,
    });
  });

  it("queues tick-stamped frames, overwrites duplicates without inflating order, evicts oldest, and drops stale ticks", () => {
    expect(() => new InputFrameQueue(0)).toThrow(/capacity must be a positive integer/);
    expect(() => new InputFrameQueue(-2)).toThrow(/capacity must be a positive integer/);
    expect(() => new InputFrameQueue(1.5)).toThrow(/capacity must be a positive integer/);

    const queue = new InputFrameQueue(2);
    queue.submit(createInputFrame(tick(0), { moveX: 1, moveZ: 0, jump: false, reset: false }));
    queue.submit(createInputFrame(tick(0), { moveX: -1, moveZ: 0, jump: true, reset: false }));
    queue.submit(createInputFrame(tick(1), { moveX: 0, moveZ: 1, jump: false, reset: false }));
    expect(queue.size).toBe(2);

    expect(queue.consumeForTick(tick(0))).toEqual({
      tick: tick(0),
      intent: {
        moveX: -1,
        moveZ: 0,
        lookYaw: radians(0),
        lookPitch: radians(0),
        jump: true,
        interact: false,
        reset: false,
      },
    });
    expect(queue.size).toBe(1);

    queue.submit(createInputFrame(tick(2), { moveX: 0, moveZ: -1, jump: false, reset: false }));
    queue.submit(createInputFrame(tick(3), { moveX: 1, moveZ: 1, jump: false, reset: false }));
    expect(queue.size).toBe(2);
    expect(queue.consumeForTick(tick(1)).intent).toEqual(EMPTY_INTENT);

    expect(queue.consumeForTick(tick(3)).intent.moveX).toBe(1);
    expect(queue.size).toBe(0);

    queue.submit(createInputFrame(tick(4), { moveX: 1, moveZ: 0, jump: false, reset: false }));
    queue.clear();
    expect(queue.size).toBe(0);
    expect(queue.consumeForTick(tick(4)).intent).toEqual(EMPTY_INTENT);
  });
});

describe("FixedTimestepAccumulator", () => {
  it("validates constructor parameters", () => {
    expect(() => new FixedTimestepAccumulator(seconds(0))).toThrow(
      /fixedTimestep must be a positive finite number/,
    );
    expect(() => new FixedTimestepAccumulator(seconds(-0.01))).toThrow(
      /fixedTimestep must be a positive finite number/,
    );
    expect(() => new FixedTimestepAccumulator(seconds(0.05), seconds(0.01))).toThrow(
      /maxFrameDelta must be >= fixedTimestep/,
    );
    expect(() => new FixedTimestepAccumulator(seconds(0.02), seconds(0.02))).not.toThrow();
  });

  it("accumulates fixed ticks, handles epsilon clamping, clamps large/negative/NaN deltas, and resets", () => {
    const acc = new FixedTimestepAccumulator(seconds(0.02), seconds(0.06));
    expect(acc.accumulate(Number.NaN)).toEqual({ ticks: 0, alpha: 0 });
    expect(acc.accumulate(-1)).toEqual({ ticks: 0, alpha: 0 });

    const half = acc.accumulate(0.01);
    expect(half.ticks).toBe(0);
    expect(half.alpha).toBeCloseTo(0.5, 10);

    const epsStep = acc.accumulate(0.01 - 5e-13);
    expect(epsStep.ticks).toBe(1);
    expect(epsStep.alpha).toBe(0);

    const clamped = acc.accumulate(1.0);
    expect(clamped.ticks).toBe(3);
    expect(clamped.alpha).toBeCloseTo(0, 10);

    acc.accumulate(0.01);
    acc.reset();
    expect(acc.accumulate(0.005).alpha).toBeCloseTo(0.25, 10);
  });
});
