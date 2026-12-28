import { seconds, tick } from "@greyboxed/contracts";
import { describe, expect, it } from "vitest";
import {
  createInputFrame,
  EMPTY_INTENT,
  FixedTimestepAccumulator,
  InputFrameQueue,
  sanitizeIntent,
} from "../src";

describe("sanitizeIntent and InputFrameQueue", () => {
  it("clamps finite axes, zeroes non-finite values, and exposes neutral EMPTY_INTENT", () => {
    expect(EMPTY_INTENT).toEqual({ moveX: 0, moveZ: 0, jump: false, reset: false });
    expect(sanitizeIntent({ moveX: 2.5, moveZ: -3, jump: true, reset: false })).toEqual({
      moveX: 1,
      moveZ: -1,
      jump: true,
      reset: false,
    });
    expect(
      sanitizeIntent({
        moveX: Number.NaN,
        moveZ: Number.POSITIVE_INFINITY,
        jump: false,
        reset: true,
      }),
    ).toEqual({ moveX: 0, moveZ: 0, jump: false, reset: true });
    expect(sanitizeIntent({ moveX: 0.25, moveZ: -0.75, jump: false, reset: false })).toEqual({
      moveX: 0.25,
      moveZ: -0.75,
      jump: false,
      reset: false,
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

    // Consuming tick 0 should still leave tick 1 intact (duplicate tick 0 did not evict tick 1)
    expect(queue.consumeForTick(tick(0))).toEqual({
      tick: tick(0),
      intent: { moveX: -1, moveZ: 0, jump: true, reset: false },
    });
    expect(queue.size).toBe(1);

    // Submitting 2 more frames (2 and 3) evicts tick 1
    queue.submit(createInputFrame(tick(2), { moveX: 0, moveZ: -1, jump: false, reset: false }));
    queue.submit(createInputFrame(tick(3), { moveX: 1, moveZ: 1, jump: false, reset: false }));
    expect(queue.size).toBe(2);
    expect(queue.consumeForTick(tick(1)).intent).toEqual(EMPTY_INTENT);

    // Consuming tick 3 drops stale tick 2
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

    // Within epsilon below 0.02 triggers 1 tick and clamps negative remainder to 0
    const epsStep = acc.accumulate(0.01 - 5e-13);
    expect(epsStep.ticks).toBe(1);
    expect(epsStep.alpha).toBe(0);

    // Clamped to maxFrameDelta = 0.06 -> 3 ticks
    const clamped = acc.accumulate(1.0);
    expect(clamped.ticks).toBe(3);
    expect(clamped.alpha).toBeCloseTo(0, 10);

    acc.accumulate(0.01);
    acc.reset();
    expect(acc.accumulate(0.005).alpha).toBeCloseTo(0.25, 10);
  });
});
