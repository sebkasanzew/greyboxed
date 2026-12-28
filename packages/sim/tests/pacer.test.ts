import {
  DEFAULT_SEED,
  type InputFrame,
  type InputSource,
  seconds,
  selectPrimaryPlayer,
  type Tick,
  tick,
} from "@greyboxed/contracts";
import { describe, expect, it } from "vitest";
import { createInputFrame, SimulationFramePacer, SimulationHost } from "../src";

function shiftRequired(queue: InputFrame[]): InputFrame {
  const frame = queue.shift();
  if (frame === undefined) {
    throw new Error("Expected queued InputFrame");
  }
  return frame;
}

describe("SimulationHost and SimulationFramePacer", () => {
  it("validates pacer options and preserves initial non-zero ticks", async () => {
    const host = await SimulationHost.create({ seed: DEFAULT_SEED });
    try {
      expect(
        () =>
          new SimulationFramePacer({
            initialSnapshot: host.initialSnapshot,
            maxInFlightTicks: 0,
          }),
      ).toThrow(/maxInFlightTicks must be a positive integer/);

      const defaultPacer = new SimulationFramePacer({
        initialSnapshot: { ...host.initialSnapshot, tick: tick(5) },
      });
      expect(defaultPacer.inFlightTicks).toBe(0);
    } finally {
      host.dispose();
    }
  });

  it("prevents backward alpha snapping on async worker delay and drains discrete events once", async () => {
    const host = await SimulationHost.create({ seed: DEFAULT_SEED });
    const pacer = new SimulationFramePacer({
      initialSnapshot: host.initialSnapshot,
      fixedTimestep: seconds(0.02),
      maxFrameDelta: seconds(0.1),
      maxInFlightTicks: 2,
    });
    const inputSource: InputSource = {
      sampleFrame(targetTick: Tick): InputFrame {
        return createInputFrame(targetTick, {
          moveX: 1,
          moveZ: 0,
          jump: false,
          reset: targetTick === tick(1),
        });
      },
      dispose(): void {},
    };

    const workerInbox: InputFrame[] = [];
    const idleFrame = pacer.paceFrame(-1, inputSource, (f) => workerInbox.push(f));
    expect(idleFrame.dtSeconds).toBe(0);
    expect(idleFrame.events).toEqual([]);

    const f1 = pacer.paceFrame(0.025, inputSource, (f) => workerInbox.push(f));
    expect(f1.alpha).toBe(1);

    const out0 = host.advance(shiftRequired(workerInbox));
    expect(selectPrimaryPlayer(out0.snapshot.entities)?.velocity.x).toBeCloseTo(7, 3);
    pacer.ingestStepOutput(out0);

    const f2 = pacer.paceFrame(0.01, inputSource, (f) => workerInbox.push(f));
    expect(f2.alpha).toBeCloseTo(0.75, 5);
    const posBeforeWrap = selectPrimaryPlayer(f2.entities)?.position.x ?? 0;

    const f3 = pacer.paceFrame(0.01, inputSource, (f) => workerInbox.push(f));
    expect(f3.alpha).toBe(1);
    expect(selectPrimaryPlayer(f3.entities)?.position.x ?? 0).toBeGreaterThanOrEqual(posBeforeWrap);

    pacer.ingestStepOutput(host.advance(shiftRequired(workerInbox)));

    const f4 = pacer.paceFrame(0.005, inputSource, (f) => workerInbox.push(f));
    expect(f4.alpha).toBeCloseTo(0.5, 5);
    expect(f4.events).toEqual([{ tick: tick(1), type: "world_reset" }]);
    expect(pacer.paceFrame(0, inputSource, (f) => workerInbox.push(f)).events).toEqual([]);

    host.dispose();
    expect(host.initialSnapshot.entities).toEqual([]);
  });

  it("enforces maxInFlightTicks backpressure and exports deterministic replays", async () => {
    const host = await SimulationHost.create({ seed: DEFAULT_SEED });
    const pacer = new SimulationFramePacer({
      initialSnapshot: host.initialSnapshot,
      fixedTimestep: seconds(0.02),
      maxFrameDelta: seconds(0.1),
      maxInFlightTicks: 2,
    });
    const inputSource: InputSource = {
      sampleFrame(targetTick: Tick): InputFrame {
        return createInputFrame(targetTick, { moveX: 1, moveZ: 0, jump: false, reset: false });
      },
      dispose(): void {},
    };

    const workerInbox: InputFrame[] = [];
    pacer.paceFrame(0.08, inputSource, (f) => workerInbox.push(f));
    expect(pacer.inFlightTicks).toBe(2);
    expect(workerInbox).toHaveLength(2);

    while (workerInbox.length > 0) {
      pacer.ingestStepOutput(host.advance(shiftRequired(workerInbox)));
    }

    expect(host.buildReplay().frames).toHaveLength(2);
    expect(pacer.snapshots.current.tick).toBe(2);
    host.dispose();
  });
});
