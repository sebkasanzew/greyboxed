import {
  DEFAULT_SEED,
  entityId,
  FIXED_TIMESTEP_SECONDS,
  type KinematicPlatformSpec,
  type LevelConfigInput,
  PLAYER_SPAWN_Y,
  type SimulationEvent,
  selectPrimaryPlayer,
  tick,
  vec3Meters,
} from "@greyboxed/contracts";
import { describe, expect, it } from "vitest";
import { createInputFrame, EMPTY_INTENT, hashSnapshot, SimulationWorld } from "../src";

const PLATFORM_ID = entityId("mover-cp");
const CHECKPOINT_ID = entityId("checkpoint-cp");
const HAZARD_ID = entityId("hazard-cp");

function makePlatform(periodTicks: number): KinematicPlatformSpec {
  const halfExtents = vec3Meters(2, 0.25, 2);
  return {
    id: PLATFORM_ID,
    origin: vec3Meters(0, 0.25, -6),
    travelOffset: vec3Meters(4, 0, 0),
    periodTicks,
    collider: { shape: "box", halfExtents },
    visual: { shape: "box", halfExtents, colorHex: 0x64748b },
  };
}

function makeCourseLevel(periodTicks = 40): Partial<LevelConfigInput> {
  const groundHalf = vec3Meters(30, 0.5, 30);
  const volumeCollider = { shape: "box", halfExtents: vec3Meters(1, 1, 2) } as const;
  return {
    id: "volumes-checkpoint-level",
    playerSpawn: vec3Meters(0, PLAYER_SPAWN_Y, 0),
    staticObjects: [
      {
        id: entityId("ground"),
        position: vec3Meters(0, -0.5, 0),
        collider: { shape: "box", halfExtents: groundHalf },
        visual: { shape: "box", halfExtents: groundHalf, colorHex: 0x1e293b },
      },
    ],
    props: [],
    triggerVolumes: [
      {
        id: CHECKPOINT_ID,
        kind: "checkpoint",
        position: vec3Meters(5, 0.2, 0),
        collider: volumeCollider,
      },
      { id: HAZARD_ID, kind: "hazard", position: vec3Meters(10, 0.5, 0), collider: volumeCollider },
    ],
    kinematicPlatforms: [makePlatform(periodTicks)],
  };
}

function runTail(
  target: SimulationWorld,
  startTick: number,
  count: number,
): Array<{ hash: string; events: readonly SimulationEvent[] }> {
  const out: Array<{ hash: string; events: readonly SimulationEvent[] }> = [];
  for (let k = startTick; k < startTick + count; k += 1) {
    const stepOut = target.step(createInputFrame(tick(k), { ...EMPTY_INTENT, moveX: 1 }));
    out.push({ hash: hashSnapshot(stepOut.snapshot), events: stepOut.events });
  }
  return out;
}

describe("checkpoints with trigger volumes and kinematic platforms", () => {
  it("restores active respawn point, sensors, and platform velocity bit-exactly", async () => {
    const periodTicks = 40;
    const level = makeCourseLevel(periodTicks);
    const world = await SimulationWorld.create({ seed: DEFAULT_SEED, level });
    try {
      // At tick 0 checkpoint restore keeps kinematic platform velocity at zero.
      const zeroCheckpoint = world.takeCheckpoint();
      const restoredAtZero = await SimulationWorld.fromCheckpoint(zeroCheckpoint, { level });
      try {
        const platZero = restoredAtZero.getSnapshot().entities.find((e) => e.id === PLATFORM_ID);
        expect(platZero?.velocity).toEqual({ x: 0, y: 0, z: 0 });
      } finally {
        restoredAtZero.dispose();
      }

      // Walk through checkpoint at x=5 so playerRespawnPoint updates.
      let t = 0;
      let passedCheckpoint = false;
      while (t < 80 && !passedCheckpoint) {
        const out = world.step(createInputFrame(tick(t), { ...EMPTY_INTENT, moveX: 1 }));
        t += 1;
        passedCheckpoint = out.events.some(
          (e) => e.type === "trigger_entered" && e.triggerId === CHECKPOINT_ID,
        );
      }
      expect(passedCheckpoint).toBe(true);

      const cpTick = t;
      const checkpoint = world.takeCheckpoint();
      const cpHash = hashSnapshot(world.getSnapshot());
      expect(checkpoint.playerRespawnPoint?.x).toBeCloseTo(5, 5);
      expect(
        checkpoint.entities.some(
          (e) => e.id === PLATFORM_ID && e.state.kind === "kinematic_platform",
        ),
      ).toBe(true);

      const expected = runTail(world, cpTick, 70);
      expect(
        expected.some((entry) =>
          entry.events.some((e) => e.type === "trigger_entered" && e.triggerId === HAZARD_ID),
        ),
      ).toBe(true);

      const restored = await SimulationWorld.fromCheckpoint(
        JSON.parse(JSON.stringify(checkpoint)),
        { level },
      );
      try {
        expect(hashSnapshot(restored.getSnapshot())).toBe(cpHash);
        const restoredPlat = restored.getSnapshot().entities.find((e) => e.id === PLATFORM_ID);
        const phasePrev =
          0.5 * (1 - Math.cos((2 * Math.PI * ((cpTick - 1) % periodTicks)) / periodTicks));
        const phaseCurr =
          0.5 * (1 - Math.cos((2 * Math.PI * (cpTick % periodTicks)) / periodTicks));
        expect(restoredPlat?.velocity.x).toBeCloseTo(
          (4 * (phaseCurr - phasePrev)) / FIXED_TIMESTEP_SECONDS,
          4,
        );
        expect(runTail(restored, cpTick, 70)).toEqual(expected);
        const player = selectPrimaryPlayer(restored.getSnapshot().entities);
        expect(player?.position.x).toBeGreaterThanOrEqual(5);
      } finally {
        restored.dispose();
      }

      // Omitting optional playerRespawnPoint falls back to level.playerSpawn cleanly.
      const { playerRespawnPoint: _ignored, ...withoutRespawn } = checkpoint;
      world.restoreCheckpoint(withoutRespawn);
      expect(world.takeCheckpoint().playerRespawnPoint).toEqual(world.level.playerSpawn);
    } finally {
      world.dispose();
    }
  });
});
