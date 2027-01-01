import { DEFAULT_SEED, type PlayerIntent, radians, tick } from "@greyboxed/contracts";
import { describe, expect, it } from "vitest";
import {
  CONTESTED_BALL_ENTITY_ID,
  EMPTY_INTENT,
  hashSnapshot,
  PEER_A_ENTITY_ID,
  PEER_B_ENTITY_ID,
  type PeerPairInputFrame,
  RollbackArenaWorld,
} from "../src";

function makeIntent(moveX: number, moveZ: number, jump = false, reset = false): PlayerIntent {
  return {
    moveX,
    moveZ,
    lookYaw: radians(0),
    lookPitch: radians(0),
    jump,
    interact: false,
    reset,
  };
}

function makeFrame(t: number, peerA: PlayerIntent, peerB: PlayerIntent): PeerPairInputFrame {
  return { tick: tick(t), peerA, peerB };
}

function buildContinuityInputs(): readonly PeerPairInputFrame[] {
  const inputs: PeerPairInputFrame[] = [];
  for (let t = 0; t < 90; t += 1) {
    const aMoveX = t < 50 ? 1 : -0.7;
    const aMoveZ = t % 20 < 10 ? 0.5 : -0.5;
    const bMoveX = t < 45 ? -1 : 0.8;
    const bMoveZ = t % 16 < 8 ? -0.6 : 0.6;
    inputs.push(
      makeFrame(
        t,
        makeIntent(aMoveX, aMoveZ, t === 25 || t === 65),
        makeIntent(bMoveX, bMoveZ, t === 32 || t === 60),
      ),
    );
  }
  return inputs;
}

function stepRequiredFrames(
  world: RollbackArenaWorld,
  inputs: readonly PeerPairInputFrame[],
  start: number,
  end: number,
): string[] {
  const hashes: string[] = [];
  for (let t = start; t < end; t += 1) {
    const frame = inputs[t];
    if (frame === undefined) {
      throw new Error(`Missing input frame ${t}`);
    }
    hashes.push(hashSnapshot(world.stepPair(frame).snapshot));
  }
  return hashes;
}

function runCombatSequence(world: RollbackArenaWorld): {
  events: ReturnType<RollbackArenaWorld["stepPair"]>["events"][number][];
  maxBallDisplacement: number;
} {
  const events: ReturnType<RollbackArenaWorld["stepPair"]>["events"][number][] = [];
  let maxBallDisplacement = 0;
  for (let t = 25; t < 75; t += 1) {
    const peerAIntent = t < 50 ? makeIntent(1, 0, t === 48) : EMPTY_INTENT;
    const peerBIntent = t >= 42 ? makeIntent(-1, 0, t === 43) : EMPTY_INTENT;
    const stepOut = world.stepPair(makeFrame(t, peerAIntent, peerBIntent));
    events.push(...stepOut.events);
    const ballPos = stepOut.snapshot.entities[2]?.position;
    if (ballPos !== undefined) {
      maxBallDisplacement = Math.max(maxBallDisplacement, Math.hypot(ballPos.x, ballPos.z));
    }
  }
  return { events, maxBallDisplacement };
}

function pairHas(
  event: ReturnType<RollbackArenaWorld["stepPair"]>["events"][number],
  a: string,
  b: string,
): boolean {
  return (
    event.type === "collided" &&
    ((event.entityA === a && event.entityB === b) || (event.entityA === b && event.entityB === a))
  );
}

describe("RollbackArenaWorld", () => {
  it("spawns both peers and contested ball, settles, jumps, lands, and resolves collisions", async () => {
    const world = await RollbackArenaWorld.create({ seed: 42 });
    const defaultWorld = await RollbackArenaWorld.create();
    expect(defaultWorld.seed).toBe(DEFAULT_SEED);
    defaultWorld.dispose();
    try {
      const initial = world.getSnapshot();
      expect(initial.entities.map((e) => e.id)).toEqual([
        PEER_A_ENTITY_ID,
        PEER_B_ENTITY_ID,
        CONTESTED_BALL_ENTITY_ID,
      ]);
      expect(initial.entities.map((e) => e.visual.shape)).toEqual(["capsule", "capsule", "sphere"]);
      const events = [];
      for (let t = 0; t < 25; t += 1) {
        events.push(...world.stepPair(makeFrame(t, EMPTY_INTENT, EMPTY_INTENT)).events);
      }
      const landedPeers = events.filter((e) => e.type === "landed").map((e) => e.entityId);
      expect(landedPeers).toContain(PEER_A_ENTITY_ID);
      expect(landedPeers).toContain(PEER_B_ENTITY_ID);
      const { events: combatEvents, maxBallDisplacement } = runCombatSequence(world);
      expect(combatEvents.some((e) => e.type === "jumped" && e.entityId === PEER_A_ENTITY_ID)).toBe(
        true,
      );
      expect(combatEvents.some((e) => e.type === "jumped" && e.entityId === PEER_B_ENTITY_ID)).toBe(
        true,
      );
      expect(combatEvents.some((e) => pairHas(e, CONTESTED_BALL_ENTITY_ID, PEER_A_ENTITY_ID))).toBe(
        true,
      );
      expect(maxBallDisplacement).toBeGreaterThan(0.5);
      expect(() => world.stepPair(makeFrame(999, EMPTY_INTENT, EMPTY_INTENT))).toThrow(
        /tick mismatch/,
      );
    } finally {
      world.dispose();
    }
  });

  it("maintains exact deterministic hash continuity across 90 ticks after binary snapshot rollback", async () => {
    const baseline = await RollbackArenaWorld.create({ seed: 2026 });
    const rollback = await RollbackArenaWorld.create({ seed: 2026 });
    try {
      const inputs = buildContinuityInputs();
      const baselineHashes = stepRequiredFrames(baseline, inputs, 0, 90);
      stepRequiredFrames(rollback, inputs, 0, 30);

      const savedAt30 = rollback.takeBinaryState();
      expect(savedAt30.tick).toBe(tick(30));
      expect(savedAt30.rapierBytes.byteLength).toBeGreaterThan(100);

      // Diverge wildly for 60 ticks with opposite inputs
      for (let t = 30; t < 90; t += 1) {
        rollback.stepPair(makeFrame(t, makeIntent(-1, -1, t === 40), makeIntent(1, 1, t === 45)));
      }
      expect(hashSnapshot(rollback.getSnapshot())).not.toBe(baselineHashes[89]);

      // Restore tick 30 and replay exact baseline inputs 30..89
      rollback.restoreBinaryState(savedAt30);
      expect(rollback.tick).toBe(tick(30));
      expect(stepRequiredFrames(rollback, inputs, 30, 90)).toEqual(baselineHashes.slice(30));
    } finally {
      baseline.dispose();
      rollback.dispose();
    }
  });

  it("preserves SeededPrng cursor across reset serve and rollback restore", async () => {
    const world = await RollbackArenaWorld.create({ seed: 777 });
    try {
      const saved = world.takeBinaryState();
      const firstReset = world.stepPair(makeFrame(0, makeIntent(0, 0, false, true), EMPTY_INTENT));
      expect(firstReset.events).toEqual([{ tick: tick(0), type: "world_reset" }]);
      const afterFirstReset = world.takeBinaryState();
      expect(afterFirstReset.prngState).not.toBe(saved.prngState);
      const firstServeBall = firstReset.snapshot.entities[2]?.position;

      // Trigger another reset from Peer B to advance cursor further
      const secondReset = world.stepPair(makeFrame(1, EMPTY_INTENT, makeIntent(0, 0, false, true)));
      expect(secondReset.snapshot.entities[2]?.position).not.toEqual(firstServeBall);

      // Restore before first reset and replay Peer A reset -> exact same ball serve & PRNG cursor
      world.restoreBinaryState(saved);
      const replayedReset = world.stepPair(
        makeFrame(0, makeIntent(0, 0, false, true), EMPTY_INTENT),
      );
      expect(replayedReset.snapshot.entities[2]?.position).toEqual(firstServeBall);
      expect(world.takeBinaryState().prngState).toBe(afterFirstReset.prngState);
    } finally {
      world.dispose();
    }
  });

  it("rejects corrupt snapshot bytes and mismatched handles without corrupting live world", async () => {
    const world = await RollbackArenaWorld.create({ seed: 123 });
    try {
      const valid = world.takeBinaryState();
      const validHash = hashSnapshot(world.getSnapshot());

      expect(() =>
        world.restoreBinaryState({
          ...valid,
          rapierBytes: new Uint8Array([1, 2, 3, 4]),
        }),
      ).toThrow(/corrupt|invalid/i);
      expect(hashSnapshot(world.getSnapshot())).toBe(validHash);

      const handleCases: readonly [keyof typeof valid.handles, string][] = [
        ["peerABodyHandle", "peerA"],
        ["peerAColliderHandle", "peerA"],
        ["peerBBodyHandle", "peerB"],
        ["peerBColliderHandle", "peerB"],
        ["ballBodyHandle", "ball"],
        ["ballColliderHandle", "ball"],
      ];
      for (const [key, label] of handleCases) {
        expect(() =>
          world.restoreBinaryState({
            ...valid,
            handles: { ...valid.handles, [key]: 999_999 },
          }),
        ).toThrow(new RegExp(`handle mismatch.*${label}`, "i"));
      }
      expect(hashSnapshot(world.getSnapshot())).toBe(validHash);

      // World remains fully usable after failed restores
      expect(world.stepPair(makeFrame(0, EMPTY_INTENT, EMPTY_INTENT)).snapshot.tick).toBe(tick(1));
    } finally {
      world.dispose();
    }
  });

  it("disposes idempotently and rejects subsequent calls", async () => {
    const world = await RollbackArenaWorld.create({ seed: 1 });
    const saved = world.takeBinaryState();
    world.dispose();
    world.dispose();

    expect(() => world.stepPair(makeFrame(0, EMPTY_INTENT, EMPTY_INTENT))).toThrow(/disposed/);
    expect(() => world.takeBinaryState()).toThrow(/disposed/);
    expect(() => world.restoreBinaryState(saved)).toThrow(/disposed/);
    expect(() => world.getSnapshot()).toThrow(/disposed/);
  });
});
