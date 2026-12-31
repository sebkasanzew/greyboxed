import {
  DEFAULT_SEED,
  DEFAULT_TICK_RATE,
  entityId,
  type InputFrame,
  meters,
  radians,
  SimulationCheckpointSchema,
  type SimulationEvent,
  tick,
  vec3Meters,
} from "@greyboxed/contracts";
import { describe, expect, it } from "vitest";
import {
  CheckpointMismatchError,
  createInputFrame,
  hashSnapshot,
  RAPIER_PHYSICS_RUNTIME,
  SimulationHost,
  SimulationWorld,
} from "../src";

const CHECKPOINT_TICK = 47;
const TOTAL_TICKS = 120;

function moveAxis(t: number, startPos: number, startNeg: number, end: number): number {
  if (t >= startNeg && t < end) {
    return -0.5;
  }
  return t >= startPos && t < startNeg ? 1 : 0;
}

function buildInputSequence(count: number): InputFrame[] {
  const frames: InputFrame[] = [];
  for (let t = 0; t < count; t += 1) {
    frames.push(
      createInputFrame(tick(t), {
        moveX: moveAxis(t, 10, 80, 110),
        moveZ: -moveAxis(t, 20, 70, 100),
        lookYaw: radians(t * 0.03),
        lookPitch: radians(Math.sin(t * 0.1) * 0.25),
        jump: t === 30 || t === 46 || t === 72,
        reset: false,
      }),
    );
  }
  return frames;
}

function applyDynamicSpawns(world: SimulationWorld, currentTick: number): void {
  const transientId = entityId("transient-crate");
  const persistentId = entityId("spawned-sphere");
  if (currentTick === 20) {
    world.spawnEntity({
      id: transientId,
      position: vec3Meters(1.2, 1.5, -0.8),
      collider: { shape: "box", halfExtents: vec3Meters(0.4, 0.4, 0.4) },
      visual: { shape: "box", halfExtents: vec3Meters(0.4, 0.4, 0.4), colorHex: 0x22c55e },
    });
  }
  if (currentTick === 32) {
    world.spawnEntity({
      id: persistentId,
      position: vec3Meters(2.2, 2.5, -1.6),
      collider: { shape: "sphere", radius: meters(0.45) },
      visual: { shape: "sphere", radius: meters(0.45), colorHex: 0xef4444 },
    });
  }
  if (currentTick === 40) {
    world.despawnEntity(transientId);
  }
  if (currentTick === 60) {
    world.despawnEntity(persistentId);
  }
}

interface TraceEntry {
  readonly tick: number;
  readonly hash: string;
  readonly events: readonly SimulationEvent[];
}

function recordTrace(
  world: SimulationWorld,
  frames: readonly InputFrame[],
  startTick: number,
  endTick: number,
): TraceEntry[] {
  const trace: TraceEntry[] = [];
  for (let t = startTick; t < endTick; t += 1) {
    applyDynamicSpawns(world, t);
    const frame = frames[t];
    if (frame === undefined) {
      throw new Error(`Missing frame at tick ${String(t)}`);
    }
    const output = world.step(frame);
    trace.push({
      tick: output.snapshot.tick,
      hash: hashSnapshot(output.snapshot),
      events: output.events,
    });
  }
  return trace;
}

function advanceHost(
  host: SimulationHost,
  frames: readonly InputFrame[],
  start: number,
  end: number,
): void {
  for (let t = start; t < end; t += 1) {
    const frame = frames[t];
    if (frame !== undefined) {
      host.advance(frame);
    }
  }
}

describe("SimulationWorld and SimulationHost checkpoints", () => {
  it("matches bit-exact hash and events across 120 ticks via fromCheckpoint and in-place restore", async () => {
    const frames = buildInputSequence(TOTAL_TICKS);
    const uninterrupted = await SimulationWorld.create({ seed: DEFAULT_SEED });
    try {
      const before = recordTrace(uninterrupted, frames, 0, CHECKPOINT_TICK);
      expect(before.length).toBe(CHECKPOINT_TICK);
      const checkpoint = uninterrupted.takeCheckpoint();
      expect([
        checkpoint.version,
        checkpoint.tick,
        checkpoint.seed,
        checkpoint.levelId,
        checkpoint.tickRate,
        checkpoint.physicsRuntime,
      ]).toEqual([
        1,
        CHECKPOINT_TICK,
        DEFAULT_SEED,
        uninterrupted.level.id,
        DEFAULT_TICK_RATE,
        RAPIER_PHYSICS_RUNTIME,
      ]);
      const expectedTail = recordTrace(uninterrupted, frames, CHECKPOINT_TICK, TOTAL_TICKS);
      expect(expectedTail.some((e) => e.events.some((ev) => ev.type === "landed"))).toBe(true);
      const parsed = SimulationCheckpointSchema.parse(JSON.parse(JSON.stringify(checkpoint)));
      const forked = await SimulationWorld.fromCheckpoint(parsed);
      try {
        expect(hashSnapshot(forked.getSnapshot())).toBe(before[before.length - 1]?.hash);
        expect(recordTrace(forked, frames, CHECKPOINT_TICK, TOTAL_TICKS)).toEqual(expectedTail);
      } finally {
        forked.dispose();
      }
      uninterrupted.restoreCheckpoint(parsed);
      expect(recordTrace(uninterrupted, frames, CHECKPOINT_TICK, TOTAL_TICKS)).toEqual(
        expectedTail,
      );
      const resetOut = uninterrupted.step(
        createInputFrame(tick(TOTAL_TICKS), {
          moveX: 0,
          moveZ: 0,
          lookYaw: radians(0),
          lookPitch: radians(0),
          jump: false,
          reset: true,
        }),
      );
      expect(resetOut.events).toEqual([{ tick: tick(TOTAL_TICKS), type: "world_reset" }]);
    } finally {
      uninterrupted.dispose();
    }
  });

  it("supports SimulationHost takeCheckpoint and restoreCheckpoint with clean replay & queue state", async () => {
    const frames = buildInputSequence(20);
    const host = await SimulationHost.create({ seed: DEFAULT_SEED });
    try {
      advanceHost(host, frames, 0, 10);
      const checkpoint = host.takeCheckpoint();
      const checkpointHash = hashSnapshot(host.initialSnapshot);

      advanceHost(host, frames, 10, 15);
      const preRestoreReplayLength = host.buildReplay().frames.length;
      expect(() => host.restoreCheckpoint({ ...checkpoint, levelId: "wrong-level" })).toThrow(
        CheckpointMismatchError,
      );
      expect(host.buildReplay().frames).toHaveLength(preRestoreReplayLength);

      const restoredSnap = host.restoreCheckpoint(checkpoint);
      expect(hashSnapshot(restoredSnap)).toBe(checkpointHash);

      advanceHost(host, frames, 10, 11);
      const replay = host.buildReplay();
      expect(replay.frames).toHaveLength(1);
      expect(replay.frames[0]?.tick).toBe(tick(10));
    } finally {
      host.dispose();
    }
  });
});
