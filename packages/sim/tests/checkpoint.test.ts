import {
  DEFAULT_SEED,
  DEFAULT_TICK_RATE,
  entityId,
  GROUND_ENTITY_ID,
  type InputFrame,
  meters,
  radians,
  SimulationCheckpointSchema,
  type SimulationEvent,
  selectPrimaryPlayer,
  tick,
  vec3Meters,
} from "@greyboxed/contracts";
import { describe, expect, it } from "vitest";
import {
  CheckpointMismatchError,
  createInputFrame,
  EMPTY_INTENT,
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
        createInputFrame(tick(TOTAL_TICKS), { ...EMPTY_INTENT, reset: true }),
      );
      expect(resetOut.events).toEqual([{ tick: tick(TOTAL_TICKS), type: "world_reset" }]);
    } finally {
      uninterrupted.dispose();
    }
  });

  it("emits dynamic-vs-dynamic collided events (and not fixed) after restoreCheckpoint", async () => {
    const world = await SimulationWorld.create({ seed: DEFAULT_SEED });
    try {
      const boxA = entityId("dyn-a");
      const boxB = entityId("dyn-b");
      const box = { shape: "box" as const, halfExtents: vec3Meters(0.5, 0.5, 0.5) };
      const spec = { collider: box, visual: { ...box, colorHex: 0x22c55e } };
      world.spawnEntity({ id: boxA, position: vec3Meters(6, 0.5, 6), ...spec });
      world.spawnEntity({ id: boxB, position: vec3Meters(6, 2.0, 6), ...spec });
      const restored = await SimulationWorld.fromCheckpoint(world.takeCheckpoint());
      try {
        const events: SimulationEvent[] = [];
        for (let t = 0; t < 40; t += 1) {
          events.push(...restored.step(createInputFrame(tick(t), EMPTY_INTENT)).events);
        }
        expect(
          events.some((e) => e.type === "collided" && e.entityA === boxA && e.entityB === boxB),
        ).toBe(true);
        expect(
          events.some(
            (e) =>
              e.type === "collided" &&
              (e.entityA === GROUND_ENTITY_ID || e.entityB === GROUND_ENTITY_ID),
          ),
        ).toBe(false);
      } finally {
        restored.dispose();
      }
    } finally {
      world.dispose();
    }
  });

  it("supports SimulationHost takeCheckpoint and restoreCheckpoint with clean replay & queue state", async () => {
    const frames = buildInputSequence(20);
    const host = await SimulationHost.create({ seed: DEFAULT_SEED });
    try {
      advanceHost(host, frames, 0, 10);
      const checkpoint = host.takeCheckpoint();
      const checkpointHash = hashSnapshot(host.initialSnapshot);
      // Queue a future-tick frame with strong movement to confirm restore clears inputQueue.
      host.advance(createInputFrame(tick(12), { ...EMPTY_INTENT, moveX: 1 }));
      const preRestoreReplayLength = host.buildReplay().frames.length;
      expect(() => host.restoreCheckpoint({ ...checkpoint, levelId: "wrong-level" })).toThrow(
        CheckpointMismatchError,
      );
      expect(host.buildReplay().frames).toHaveLength(preRestoreReplayLength);
      const restoredSnap = host.restoreCheckpoint(checkpoint);
      expect(hashSnapshot(restoredSnap)).toBe(checkpointHash);
      const playerStartX = selectPrimaryPlayer(restoredSnap.entities)?.position.x ?? 0;
      host.advance(createInputFrame(tick(10), EMPTY_INTENT));
      host.advance(createInputFrame(tick(11), EMPTY_INTENT));
      const tick12Snap = host.advance(createInputFrame(tick(13), EMPTY_INTENT)).snapshot;
      expect(selectPrimaryPlayer(tick12Snap.entities)?.position.x).toBeCloseTo(playerStartX, 6);
      const replay = host.buildReplay();
      expect(replay.frames).toHaveLength(3);
      expect(replay.frames[0]?.tick).toBe(tick(10));
    } finally {
      host.dispose();
    }
  });
});
