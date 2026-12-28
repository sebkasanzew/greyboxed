import {
  DEFAULT_SEED,
  DEFAULT_TICK_RATE,
  LANDMARK_PROP_ENTITY_ID,
  PLAYER_ENTITY_ID,
  type Replay,
  tick,
} from "@greyboxed/contracts";
import {
  createInputFrame,
  EMPTY_INTENT,
  hashSnapshot,
  ReplayMismatchError,
  ReplayRecorder,
  runReplay,
  SimulationWorld,
} from "@greyboxed/sim";
import { describe, expect, it } from "vitest";
import { createRapierPhysics, RAPIER_ADAPTER_IDENTITY } from "../src";

function findPlayer(world: SimulationWorld) {
  const player = world.getSnapshot().entities.find((e) => e.kind === "player");
  if (player === undefined) {
    throw new Error("Expected player entity");
  }
  return player;
}

describe("SimulationWorld", () => {
  it("keeps static level separate from dynamic snapshots and spawns player + landmark prop", async () => {
    const world = await SimulationWorld.create(createRapierPhysics, { seed: DEFAULT_SEED });
    try {
      expect(world.level.id).toBe("greybox-level");
      expect(world.tick).toBe(0);
      expect(world.physicsAdapter).toEqual(RAPIER_ADAPTER_IDENTITY);

      const snapshot = world.getSnapshot();
      expect(Object.keys(snapshot).toSorted()).toEqual(["entities", "seed", "tick"]);
      expect(snapshot.entities.map((e) => e.id)).toEqual([
        PLAYER_ENTITY_ID,
        LANDMARK_PROP_ENTITY_ID,
      ]);

      const prop = snapshot.entities[1];
      expect(prop?.kind).toBe("prop");
      expect(prop?.position.x).toBeGreaterThanOrEqual(-7);
      expect(prop?.position.x).toBeLessThan(-3);
      expect(prop?.position.z).toBeGreaterThanOrEqual(-6);
      expect(prop?.position.z).toBeLessThan(-2);
    } finally {
      world.dispose();
    }
  });

  it("rejects out-of-sequence InputFrames, normalizes diagonal movement, jumps, and resets", async () => {
    const world = await SimulationWorld.create(createRapierPhysics, { seed: DEFAULT_SEED });
    try {
      expect(() => world.step(createInputFrame(tick(1), EMPTY_INTENT))).toThrow(RangeError);

      // Let player settle on ground
      for (let t = 0; t < 40; t += 1) {
        world.step(createInputFrame(tick(t), EMPTY_INTENT));
      }
      expect(findPlayer(world).grounded).toBe(true);

      // Diagonal input should be normalized to moveSpeed (~7 m/s)
      world.step(createInputFrame(tick(40), { moveX: 1, moveZ: 1, jump: true, reset: false }));
      const afterJump = findPlayer(world);
      const horizontalSpeed = Math.hypot(afterJump.velocity.x, afterJump.velocity.z);
      expect(horizontalSpeed).toBeCloseTo(world.config.moveSpeed, 3);
      expect(afterJump.velocity.y).toBeGreaterThan(5);

      // Next tick in mid-air cannot jump again
      const vyBefore = afterJump.velocity.y;
      world.step(createInputFrame(tick(41), { moveX: 0.5, moveZ: 0, jump: true, reset: false }));
      const midAir = findPlayer(world);
      expect(midAir.velocity.y).toBeLessThan(vyBefore);
      expect(midAir.velocity.x).toBeCloseTo(world.config.moveSpeed * 0.5, 3);

      // Reset intent restores spawn state and advances tick monotonically
      world.step(createInputFrame(tick(42), { moveX: 0, moveZ: 0, jump: false, reset: true }));
      expect(world.tick).toBe(43);
      const resetPlayer = findPlayer(world);
      expect(resetPlayer.position.x).toBe(0);
      expect(resetPlayer.position.y).toBe(world.level.spawnHeight);
      expect(resetPlayer.position.z).toBe(0);
    } finally {
      world.dispose();
    }
  });
});

function buildGoldenReplay(): Replay {
  const recorder = new ReplayRecorder({
    seed: DEFAULT_SEED,
    levelId: "greybox-level",
    tickRate: DEFAULT_TICK_RATE,
    physicsAdapter: RAPIER_ADAPTER_IDENTITY,
  });
  for (let t = 0; t < 60; t += 1) {
    recorder.record(
      createInputFrame(tick(t), {
        moveX: t >= 25 && t < 50 ? 1 : 0,
        moveZ: t >= 30 && t < 45 ? -1 : 0,
        jump: t === 35,
        reset: false,
      }),
    );
  }
  return recorder.build();
}

describe("ReplayRecorder, runReplay, and golden determinism", () => {
  it("reproduces the exact golden snapshot hash", async () => {
    const replay = buildGoldenReplay();
    const first = await runReplay(replay, createRapierPhysics);
    const second = await runReplay(replay, createRapierPhysics);

    expect(first).toEqual(second);
    expect(hashSnapshot(first)).toBe("47cbb7e5");
  });

  it("rejects replays with mismatched levelId or physics adapter identity", async () => {
    const replay = buildGoldenReplay();

    await expect(
      runReplay(
        { ...replay, header: { ...replay.header, levelId: "other-level" } },
        createRapierPhysics,
      ),
    ).rejects.toThrow(ReplayMismatchError);

    await expect(
      runReplay(
        {
          ...replay,
          header: {
            ...replay.header,
            physicsAdapter: { id: "jolt", version: "0.21.0" },
          },
        },
        createRapierPhysics,
      ),
    ).rejects.toThrow(ReplayMismatchError);

    await expect(
      runReplay(
        {
          ...replay,
          header: {
            ...replay.header,
            physicsAdapter: { ...RAPIER_ADAPTER_IDENTITY, version: "9.9.9" },
          },
        },
        createRapierPhysics,
      ),
    ).rejects.toThrow(ReplayMismatchError);
  });

  it("supports custom tickRate replays", async () => {
    const recorder = new ReplayRecorder({
      seed: DEFAULT_SEED,
      levelId: "greybox-level",
      tickRate: 30,
      physicsAdapter: RAPIER_ADAPTER_IDENTITY,
    });
    recorder.record(createInputFrame(tick(0), EMPTY_INTENT));
    const snap = await runReplay(recorder.build(), createRapierPhysics);
    expect(snap.tick).toBe(1);
  });
});
