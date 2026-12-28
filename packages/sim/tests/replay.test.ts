import {
  DEFAULT_SEED,
  DEFAULT_TICK_RATE,
  type EntitySnapshot,
  entityId,
  IDENTITY_QUAT,
  meters,
  type Replay,
  type SimulationSnapshot,
  seed,
  selectPrimaryPlayer,
  tick,
  vec3Meters,
  vec3MetersPerSecond,
} from "@greyboxed/contracts";
import { describe, expect, it } from "vitest";
import {
  createInputFrame,
  EMPTY_INTENT,
  hashSnapshot,
  RAPIER_PHYSICS_RUNTIME,
  ReplayMismatchError,
  ReplayRecorder,
  runReplay,
} from "../src";

function buildGoldenReplay(tickRate = DEFAULT_TICK_RATE): Replay {
  const recorder = new ReplayRecorder({
    seed: DEFAULT_SEED,
    levelId: "greybox-level",
    tickRate,
    physicsRuntime: RAPIER_PHYSICS_RUNTIME,
  });
  for (let t = 0; t < 60; t += 1) {
    recorder.record(
      createInputFrame(tick(t), {
        moveX: t >= 25 && t < 50 ? 1 : 0,
        moveZ: t >= 30 && t < 45 ? -1 : 0,
        lookYaw: t >= 40 ? 0.35 : 0,
        lookPitch: t >= 40 ? -0.15 : 0,
        jump: t === 35,
        reset: false,
      }),
    );
  }
  return recorder.build();
}

describe("ReplayRecorder, runReplay, and canonical hashSnapshot", () => {
  it("reproduces golden hash, normalizes -0 vs +0, pads 8-char hex, and detects any field change", async () => {
    const replay = buildGoldenReplay();
    const first = await runReplay(replay);
    const second = await runReplay(replay);

    expect(first).toEqual(second);
    const hashA = hashSnapshot(first);
    expect(hashA).toMatch(/^[0-9a-f]{8}$/);
    expect(hashSnapshot(second)).toBe(hashA);

    const e1: EntitySnapshot = {
      id: entityId("e1"),
      position: vec3Meters(0, 1.5, -2),
      velocity: vec3MetersPerSecond(0, 0, 0),
      rotation: IDENTITY_QUAT,
      visual: { shape: "sphere", radius: meters(0.5), colorHex: 0xff00aa },
      state: { kind: "prop" },
    };
    const e2: EntitySnapshot = {
      id: entityId("e2"),
      position: vec3Meters(3, 0.5, 4),
      velocity: vec3MetersPerSecond(1, -1, 0),
      rotation: IDENTITY_QUAT,
      visual: { shape: "sphere", radius: meters(0.25), colorHex: 0x00ffaa },
      state: { kind: "prop" },
    };

    const syntheticPosZero: SimulationSnapshot = {
      tick: tick(1),
      seed: seed(7),
      entities: [e1, e2],
    };
    const syntheticNegZero: SimulationSnapshot = {
      ...syntheticPosZero,
      entities: [{ ...e1, position: vec3Meters(-0, 1.5, -2) }, e2],
    };

    const syntheticHash = hashSnapshot(syntheticPosZero);
    expect([hashA, syntheticHash]).toEqual(["1eacf2fe", "da069166"]);
    expect(hashSnapshot(syntheticNegZero)).toBe(syntheticHash);
    expect(syntheticHash).not.toBe(hashSnapshot({ ...syntheticPosZero, entities: [e1] }));
    expect(syntheticHash).not.toBe(hashSnapshot({ ...syntheticPosZero, tick: tick(11) }));

    const player = selectPrimaryPlayer(first.entities);
    if (player !== undefined) {
      const flipped = {
        ...first,
        entities: [
          { ...player, state: { ...player.state, grounded: !player.state.grounded } },
          ...first.entities.slice(1),
        ],
      };
      expect(hashSnapshot(flipped)).not.toBe(hashA);
    }

    const snap30 = await runReplay(buildGoldenReplay(30));
    const player60 = selectPrimaryPlayer(first.entities);
    const player30 = selectPrimaryPlayer(snap30.entities);
    expect(player30?.position.x).toBeGreaterThan(0);
    expect(player30?.position.x).not.toBeCloseTo(player60?.position.x ?? 0, 2);
    expect(hashSnapshot(snap30)).not.toBe(hashA);
  });

  it("rejects mismatched levelId, runtime id, or runtime version with ReplayMismatchError", async () => {
    const replay = buildGoldenReplay();

    const levelErr = await runReplay({
      ...replay,
      header: { ...replay.header, levelId: "other-level" },
    }).catch((e: unknown) => e);
    expect(levelErr).toBeInstanceOf(ReplayMismatchError);
    if (levelErr instanceof ReplayMismatchError) {
      expect(levelErr.name).toBe("ReplayMismatchError");
      expect(levelErr.message).toMatch(/Replay level mismatch/);
    }

    await expect(
      runReplay({
        ...replay,
        header: {
          ...replay.header,
          physicsRuntime: { id: "jolt", version: "0.21.0" },
        },
      }),
    ).rejects.toThrow(/Replay physics runtime mismatch/);

    await expect(
      runReplay({
        ...replay,
        header: {
          ...replay.header,
          physicsRuntime: { ...RAPIER_PHYSICS_RUNTIME, version: "9.9.9" },
        },
      }),
    ).rejects.toThrow(/Replay physics runtime mismatch/);

    const shortRecorder = new ReplayRecorder({
      seed: DEFAULT_SEED,
      levelId: "greybox-level",
      tickRate: DEFAULT_TICK_RATE,
      physicsRuntime: RAPIER_PHYSICS_RUNTIME,
    });
    shortRecorder.record(createInputFrame(tick(0), EMPTY_INTENT));
    const singleSnap = await runReplay(shortRecorder.build());
    expect(singleSnap.tick).toBe(1);
  });
});
