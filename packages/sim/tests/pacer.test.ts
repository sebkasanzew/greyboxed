import {
  DEFAULT_LEVEL_CONFIG,
  DEFAULT_SEED,
  type InputFrame,
  type InputSource,
  type LevelConfigInput,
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

  it("resets pacer accumulator, snapshot pair, scheduled tick, and pending events", async () => {
    const host = await SimulationHost.create({ seed: DEFAULT_SEED });
    try {
      const pacer = new SimulationFramePacer({
        initialSnapshot: host.initialSnapshot,
        fixedTimestep: seconds(0.02),
        maxFrameDelta: seconds(0.1),
        maxInFlightTicks: 4,
      });
      const inputSource: InputSource = {
        sampleFrame(targetTick: Tick): InputFrame {
          return createInputFrame(targetTick, {
            moveX: 0,
            moveZ: 0,
            jump: targetTick === tick(0),
            reset: false,
          });
        },
        dispose(): void {},
      };

      const inbox: InputFrame[] = [];
      pacer.paceFrame(0.035, inputSource, (f) => inbox.push(f));
      expect(pacer.inFlightTicks).toBe(1);
      pacer.ingestStepOutput(host.advance(shiftRequired(inbox)));
      expect(pacer.snapshots.current.tick).toBe(1);

      const nextInitialSnapshot = { ...host.initialSnapshot, tick: tick(0) };
      pacer.reset(nextInitialSnapshot);

      expect(pacer.inFlightTicks).toBe(0);
      expect(pacer.snapshots).toEqual({
        previous: nextInitialSnapshot,
        current: nextInitialSnapshot,
      });

      const nextInbox: InputFrame[] = [];
      const afterReset = pacer.paceFrame(0.01, inputSource, (f) => nextInbox.push(f));
      expect(afterReset.events).toEqual([]);
      expect(afterReset.tick).toBe(0);
      expect(nextInbox).toHaveLength(0);
    } finally {
      host.dispose();
    }
  });

  it("switches levels atomically in SimulationHost and preserves active world on validation failure", async () => {
    const host = await SimulationHost.create({ seed: DEFAULT_SEED });
    try {
      const initialLevelId = host.level.id;
      host.advance(createInputFrame(tick(0), { moveX: 1, moveZ: 0, jump: false, reset: false }));
      expect(host.buildReplay().frames).toHaveLength(1);
      expect(host.buildReplay().header.levelId).toBe(initialLevelId);

      const invalidLevel: LevelConfigInput = {
        id: "   ",
        gravityY: 9.8,
        staticObjects: [],
        props: [],
      };
      await expect(host.loadLevel(invalidLevel)).rejects.toThrow();
      expect(host.level.id).toBe(initialLevelId);
      expect(host.initialSnapshot.tick).toBe(1);

      host.advance(createInputFrame(tick(1), { moveX: 0, moveZ: 0, jump: false, reset: false }));
      expect(host.buildReplay().frames).toHaveLength(2);

      const nextLevel: LevelConfigInput = {
        ...DEFAULT_LEVEL_CONFIG,
        id: "next-greybox-level",
        groundHalfExtent: 18,
      };
      const loaded = await host.loadLevel(nextLevel);
      expect(loaded.id).toBe("next-greybox-level");
      expect(loaded.groundHalfExtent).toBe(18);
      expect(host.level.id).toBe("next-greybox-level");
      expect(host.initialSnapshot.tick).toBe(0);
      expect(host.initialSnapshot.seed).toBe(DEFAULT_SEED);

      const freshReplay = host.buildReplay();
      expect(freshReplay.header.levelId).toBe("next-greybox-level");
      expect(freshReplay.header.seed).toBe(DEFAULT_SEED);
      expect(freshReplay.frames).toHaveLength(0);

      const out = host.advance(
        createInputFrame(tick(0), { moveX: 0, moveZ: 0, jump: false, reset: false }),
      );
      expect(out.snapshot.tick).toBe(1);
      expect(host.buildReplay().frames).toHaveLength(1);
    } finally {
      host.dispose();
    }
  });
});
