import {
  entityId,
  FIXED_TIMESTEP_SECONDS,
  type LevelConfigInput,
  meters,
  PLAYER_ENTITY_ID,
  PLAYER_SPAWN_Y,
  selectPrimaryPlayer,
  tick,
  vec3Meters,
} from "@greyboxed/contracts";
import { describe, expect, it } from "vitest";
import { createInputFrame, EMPTY_INTENT, SimulationWorld } from "../src";

const PLATFORM_ID = entityId("plat-3d");
const PROP_ID = entityId("prop-rider");
const CHECKPOINT_ID = entityId("cp-high");
const GOAL_ID = entityId("goal-only");
const HAZARD_ID = entityId("hz-trap");

function makeBaseLevel(overrides: Partial<LevelConfigInput> = {}): Partial<LevelConfigInput> {
  const halfExtents = vec3Meters(30, 0.5, 30);
  const collider = { shape: "box", halfExtents } as const;
  return {
    id: "volumes-edge-level",
    staticObjects: [
      {
        id: entityId("ground"),
        position: vec3Meters(0, -0.5, 0),
        collider,
        visual: { ...collider, colorHex: 0x1e293b },
      },
    ],
    props: [],
    ...overrides,
  };
}

describe("kinematic platform 3D oscillation, Z carry, and trigger rule isolation", () => {
  it("oscillates across X, Y, and Z with exact velocities and resets velocity to zero", async () => {
    const periodTicks = 20;
    const offset = vec3Meters(4, 2, -3);
    const origin = vec3Meters(1, 0.5, 2);
    const halfExtents = vec3Meters(2, 0.25, 2);
    const world = await SimulationWorld.create({
      level: makeBaseLevel({
        kinematicPlatforms: [
          {
            id: PLATFORM_ID,
            origin,
            travelOffset: offset,
            periodTicks,
            collider: { shape: "box", halfExtents },
            visual: { shape: "box", halfExtents, colorHex: 0x64748b },
          },
        ],
      }),
    });
    try {
      const step1 = world.step(createInputFrame(tick(0), EMPTY_INTENT));
      const p1 = step1.snapshot.entities.find((e) => e.id === PLATFORM_ID);
      const phase1 = 0.5 * (1 - Math.cos((2 * Math.PI * 1) / periodTicks));
      expect(p1?.position.x).toBeCloseTo(origin.x + offset.x * phase1, 5);
      expect(p1?.position.y).toBeCloseTo(origin.y + offset.y * phase1, 5);
      expect(p1?.position.z).toBeCloseTo(origin.z + offset.z * phase1, 5);
      expect(p1?.velocity.x).toBeCloseTo((offset.x * phase1) / FIXED_TIMESTEP_SECONDS, 4);
      expect(p1?.velocity.y).toBeCloseTo((offset.y * phase1) / FIXED_TIMESTEP_SECONDS, 4);
      expect(p1?.velocity.z).toBeCloseTo((offset.z * phase1) / FIXED_TIMESTEP_SECONDS, 4);

      const resetOut = world.step(createInputFrame(tick(1), { ...EMPTY_INTENT, reset: true }));
      const pReset = resetOut.snapshot.entities.find((e) => e.id === PLATFORM_ID);
      expect(pReset?.position).toEqual(origin);
      expect(pReset?.velocity).toEqual({ x: 0, y: 0, z: 0 });
    } finally {
      world.dispose();
    }
  });

  it("carries a standing player along Z and carries a non-frictionless dynamic prop via kinematic friction", async () => {
    const halfExtents = vec3Meters(3, 0.25, 3);
    const propHalf = vec3Meters(0.4, 0.4, 0.4);
    const world = await SimulationWorld.create({
      level: makeBaseLevel({
        playerSpawn: vec3Meters(-1, 1.05, -6),
        kinematicPlatforms: [
          {
            id: PLATFORM_ID,
            origin: vec3Meters(0, 0.25, -6),
            travelOffset: vec3Meters(0, 0, 4),
            periodTicks: 60,
            collider: { shape: "box", halfExtents },
            visual: { shape: "box", halfExtents, colorHex: 0x64748b },
          },
        ],
        props: [
          {
            id: PROP_ID,
            position: vec3Meters(1.2, 0.9, -6),
            collider: { shape: "box", halfExtents: propHalf },
            visual: { shape: "box", halfExtents: propHalf, colorHex: 0xf59e0b },
          },
        ],
      }),
    });
    try {
      let snap = world.getSnapshot();
      for (let t = 0; t < 30; t += 1) {
        snap = world.step(createInputFrame(tick(t), EMPTY_INTENT)).snapshot;
      }
      const platform = snap.entities.find((e) => e.id === PLATFORM_ID);
      const player = selectPrimaryPlayer(snap.entities);
      const prop = snap.entities.find((e) => e.id === PROP_ID);
      expect(platform?.position.z).toBeCloseTo(-2, 1);
      expect(player?.position.z).toBeCloseTo(platform?.position.z ?? -99, 1);
      // Prop starts at z=-6 and is carried forward by kinematic friction (without friction it stays near -6)
      expect(prop?.position.z).toBeGreaterThan(-4.5);
    } finally {
      world.dispose();
    }
  });

  it("ignores non-player and goal triggers for respawn/teleport, and honors elevated checkpoints", async () => {
    const collider = { shape: "box", halfExtents: vec3Meters(1, 3, 2) } as const;
    const world = await SimulationWorld.create({
      level: makeBaseLevel({
        playerSpawn: vec3Meters(0, PLAYER_SPAWN_Y, 0),
        triggerVolumes: [
          { id: GOAL_ID, kind: "goal", position: vec3Meters(2, 0.5, 0), collider },
          { id: CHECKPOINT_ID, kind: "checkpoint", position: vec3Meters(6, 2.5, 0), collider },
          { id: HAZARD_ID, kind: "hazard", position: vec3Meters(10, 0.5, 0), collider },
        ],
        props: [
          {
            id: PROP_ID,
            position: vec3Meters(10, 0.5, 0),
            collider: { shape: "sphere", radius: meters(0.4) },
            visual: { shape: "sphere", radius: meters(0.4), colorHex: 0xf59e0b },
          },
        ],
      }),
    });
    try {
      const first = world.step(createInputFrame(tick(0), EMPTY_INTENT));
      expect(first.events).toContainEqual({
        tick: tick(0),
        type: "trigger_entered",
        triggerId: HAZARD_ID,
        triggerKind: "hazard",
        entityId: PROP_ID,
      });
      expect(selectPrimaryPlayer(first.snapshot.entities)?.position.x).toBeCloseTo(0, 2);

      let hitGoal = false;
      let hitHazardAfterCheckpoint = false;
      for (let t = 1; t < 160 && !hitHazardAfterCheckpoint; t += 1) {
        const out = world.step(createInputFrame(tick(t), { ...EMPTY_INTENT, moveX: 1 }));
        if (out.events.some((e) => e.type === "trigger_entered" && e.triggerKind === "goal")) {
          hitGoal = true;
          expect(selectPrimaryPlayer(out.snapshot.entities)?.position.x).toBeGreaterThan(0.5);
        }
        if (
          out.events.some(
            (e) =>
              e.type === "trigger_entered" &&
              e.triggerKind === "hazard" &&
              e.entityId === PLAYER_ENTITY_ID,
          )
        ) {
          hitHazardAfterCheckpoint = true;
          const after = selectPrimaryPlayer(out.snapshot.entities);
          expect(after?.position.x).toBeCloseTo(6, 1);
          expect(after?.position.y).toBeCloseTo(2.5, 1);
        }
      }
      expect(hitGoal).toBe(true);
      expect(hitHazardAfterCheckpoint).toBe(true);
    } finally {
      world.dispose();
    }
  });
});
