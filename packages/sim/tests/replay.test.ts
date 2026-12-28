import { DEFAULT_SEED, DEFAULT_TICK_RATE, type Replay, tick } from "@greyboxed/contracts";
import { describe, expect, it } from "vitest";
import {
  createInputFrame,
  hashSnapshot,
  ReplayMismatchError,
  ReplayRecorder,
  runReplay,
} from "../src";
import { createFakePhysicsHarness, FAKE_ADAPTER } from "./fake-physics";

function makeFakeReplay(tickRate = DEFAULT_TICK_RATE): Replay {
  const recorder = new ReplayRecorder({
    seed: DEFAULT_SEED,
    levelId: "greybox-level",
    tickRate,
    physicsAdapter: FAKE_ADAPTER,
  });
  for (let t = 0; t < 35; t += 1) {
    recorder.record(
      createInputFrame(tick(t), {
        moveX: t >= 25 ? 1 : 0,
        moveZ: t >= 28 ? -1 : 0,
        jump: t === 30,
        reset: false,
      }),
    );
  }
  return recorder.build();
}

describe("ReplayRecorder, runReplay, and hashSnapshot", () => {
  it("replays deterministically, disposes world, honors custom tickRate, and hashes state", async () => {
    const harnessA = createFakePhysicsHarness();
    const snapA = await runReplay(makeFakeReplay(), harnessA.create);
    expect(harnessA.disposals).toBe(1);

    const harnessB = createFakePhysicsHarness();
    const snapB = await runReplay(makeFakeReplay(), harnessB.create);
    expect(snapA).toEqual(snapB);

    const hashA = hashSnapshot(snapA);
    expect(hashA).toMatch(/^[0-9a-f]{8}$/);
    expect(hashSnapshot(snapB)).toBe(hashA);

    const player = snapA.entities[0];
    if (player?.kind === "player") {
      const flipped = {
        ...snapA,
        entities: [{ ...player, grounded: !player.grounded }, ...snapA.entities.slice(1)],
      };
      expect(hashSnapshot(flipped)).not.toBe(hashA);
    }

    const customHarness = createFakePhysicsHarness();
    const snap30 = await runReplay(makeFakeReplay(30), customHarness.create);
    expect(customHarness.optionsLog[0]?.timestep).toBeCloseTo(1 / 30, 10);
    expect(hashSnapshot(snap30)).not.toBe(hashA);
  });

  it("rejects mismatched levelId, adapter id, or adapter version with ReplayMismatchError", async () => {
    const replay = makeFakeReplay();

    const levelErr = await runReplay(
      { ...replay, header: { ...replay.header, levelId: "wrong" } },
      createFakePhysicsHarness().create,
    ).catch((e: unknown) => e);
    expect(levelErr).toBeInstanceOf(ReplayMismatchError);
    if (!(levelErr instanceof ReplayMismatchError)) {
      throw new Error("Expected ReplayMismatchError");
    }
    expect(levelErr.name).toBe("ReplayMismatchError");
    expect(levelErr.message).toMatch(/Replay level mismatch/);

    await expect(
      runReplay(
        {
          ...replay,
          header: { ...replay.header, physicsAdapter: { id: "other", version: "1.0.0" } },
        },
        createFakePhysicsHarness().create,
      ),
    ).rejects.toThrow(/Replay physics adapter mismatch/);

    await expect(
      runReplay(
        {
          ...replay,
          header: { ...replay.header, physicsAdapter: { id: "fake-physics", version: "2.0.0" } },
        },
        createFakePhysicsHarness().create,
      ),
    ).rejects.toThrow(/Replay physics adapter mismatch/);
  });
});
