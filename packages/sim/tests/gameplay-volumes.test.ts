import {
  DEFAULT_SEED,
  DEFAULT_TICK_RATE,
  type EntitySnapshot,
  entityId,
  FIXED_TIMESTEP_SECONDS,
  type KinematicPlatformSpec,
  type LevelConfigInput,
  meters,
  PLAYER_ENTITY_ID,
  PLAYER_SPAWN_Y,
  type SimulationSnapshot,
  selectPrimaryPlayer,
  tick,
  vec3Meters,
} from "@greyboxed/contracts";
import { describe, expect, it } from "vitest";
import {
  createInputFrame,
  EMPTY_INTENT,
  hashSnapshot,
  RAPIER_PHYSICS_RUNTIME,
  ReplayRecorder,
  runReplay,
  SimulationWorld,
} from "../src";

const PLATFORM_ID = entityId("mover-1");
const GOAL_ID = entityId("goal-1");
const CHECKPOINT_ID = entityId("checkpoint-1");
const HAZARD_ID = entityId("hazard-1");

function makePlatform(
  originY: number,
  travelX: number,
  periodTicks: number,
  x = 0,
  z = -6,
): KinematicPlatformSpec {
  const halfExtents = vec3Meters(2, 0.25, 2);
  return {
    id: PLATFORM_ID,
    origin: vec3Meters(x, originY, z),
    travelOffset: vec3Meters(travelX, 0, 0),
    periodTicks,
    collider: { shape: "box", halfExtents },
    visual: { shape: "box", halfExtents, colorHex: 0x64748b },
  };
}

function makeGroundOnlyLevel(overrides: Partial<LevelConfigInput> = {}): Partial<LevelConfigInput> {
  const halfExtents = vec3Meters(30, 0.5, 30);
  const collider = { shape: "box", halfExtents } as const;
  return {
    id: "volumes-test-level",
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

function requirePlatform(snapshot: SimulationSnapshot): EntitySnapshot {
  const found = snapshot.entities.find((entity) => entity.id === PLATFORM_ID);
  if (found === undefined) {
    throw new Error("Expected kinematic platform entity in snapshot");
  }
  return found;
}

function stepRange(world: SimulationWorld, fromTick: number, toTick: number): SimulationSnapshot {
  let snap = world.getSnapshot();
  for (let t = fromTick; t < toTick; t += 1) {
    snap = world.step(createInputFrame(tick(t), EMPTY_INTENT)).snapshot;
  }
  return snap;
}

function makeTriggerCourseLevel(): Partial<LevelConfigInput> {
  const collider = { shape: "box", halfExtents: vec3Meters(1, 1, 2) } as const;
  return makeGroundOnlyLevel({
    playerSpawn: vec3Meters(0, PLAYER_SPAWN_Y, 0),
    triggerVolumes: [
      { id: HAZARD_ID, kind: "hazard", position: vec3Meters(10, 0.5, 0), collider },
      { id: CHECKPOINT_ID, kind: "checkpoint", position: vec3Meters(5, 0.2, 0), collider },
      { id: GOAL_ID, kind: "goal", position: vec3Meters(5, 0.2, 0), collider },
    ],
  });
}

function walkUntilHazard(world: SimulationWorld): {
  nextTick: number;
  enteredKinds: Set<string>;
  multiEnterIds: readonly string[];
  hazardSnapshot: SimulationSnapshot | undefined;
} {
  let t = 0;
  const enteredKinds = new Set<string>();
  let multiEnterIds: readonly string[] = [];
  let hazardSnapshot: SimulationSnapshot | undefined;
  while (t < 150 && hazardSnapshot === undefined) {
    const out = world.step(createInputFrame(tick(t), { ...EMPTY_INTENT, moveX: 1 }));
    t += 1;
    const enters = out.events.filter((event) => event.type === "trigger_entered");
    if (enters.length >= 2 && multiEnterIds.length === 0) {
      multiEnterIds = enters.map((event) => event.triggerId);
    }
    for (const event of enters) {
      enteredKinds.add(event.triggerKind);
      expect(event.entityId).toBe(PLAYER_ENTITY_ID);
      if (event.triggerKind === "hazard") {
        hazardSnapshot = out.snapshot;
      }
    }
  }
  return { nextTick: t, enteredKinds, multiEnterIds, hazardSnapshot };
}

function waitForTriggerExit(world: SimulationWorld, startTick: number, triggerId: string): number {
  let t = startTick;
  for (let i = 0; i < 5; i += 1) {
    const out = world.step(createInputFrame(tick(t), EMPTY_INTENT));
    t += 1;
    if (out.events.some((e) => e.type === "trigger_exited" && e.triggerId === triggerId)) {
      return t;
    }
  }
  return -1;
}

describe("kinematic platforms and trigger volumes in SimulationWorld", () => {
  it("oscillates kinematic platforms with cosine phase, exact velocity, periodicity, and reset", async () => {
    const periodTicks = 20;
    const travelX = 4;
    const world = await SimulationWorld.create({
      level: makeGroundOnlyLevel({ kinematicPlatforms: [makePlatform(0.5, travelX, periodTicks)] }),
    });
    try {
      const initial = requirePlatform(world.getSnapshot());
      expect(initial.state.kind).toBe("kinematic_platform");
      expect(initial.position.x).toBeCloseTo(0, 6);
      expect(initial.velocity.x).toBe(0);

      const p1 = requirePlatform(world.step(createInputFrame(tick(0), EMPTY_INTENT)).snapshot);
      const expectedX1 = travelX * 0.5 * (1 - Math.cos((2 * Math.PI * 1) / periodTicks));
      expect(p1.position.x).toBeCloseTo(expectedX1, 5);
      expect(p1.velocity.x).toBeCloseTo(expectedX1 / FIXED_TIMESTEP_SECONDS, 4);

      expect(requirePlatform(stepRange(world, 1, periodTicks / 2)).position.x).toBeCloseTo(
        travelX,
        5,
      );
      expect(
        requirePlatform(stepRange(world, periodTicks / 2, periodTicks)).position.x,
      ).toBeCloseTo(0, 5);

      stepRange(world, periodTicks, periodTicks + 2);
      const resetOut = world.step(
        createInputFrame(tick(periodTicks + 2), { ...EMPTY_INTENT, reset: true }),
      );
      expect(resetOut.events).toEqual([{ tick: tick(periodTicks + 2), type: "world_reset" }]);
      const pReset = requirePlatform(resetOut.snapshot);
      expect(pReset.position.x).toBeCloseTo(0, 6);
      expect(pReset.velocity.x).toBe(0);
    } finally {
      world.dispose();
    }
  });

  it("carries a standing player along a moving horizontal kinematic platform", async () => {
    const world = await SimulationWorld.create({
      level: makeGroundOnlyLevel({
        playerSpawn: vec3Meters(0, 1.05, -6),
        kinematicPlatforms: [makePlatform(0.25, 4, 60)],
      }),
    });
    try {
      const snap = stepRange(world, 0, 30);
      const player = selectPrimaryPlayer(snap.entities);
      const platform = requirePlatform(snap);
      expect(player?.state.grounded).toBe(true);
      expect(platform.position.x).toBeCloseTo(4, 1);
      expect(player?.position.x).toBeCloseTo(platform.position.x, 1);
    } finally {
      world.dispose();
    }
  });

  it("emits sorted trigger_entered/exited events, updates checkpoint respawn, teleports on hazard, and resets respawn point", async () => {
    const world = await SimulationWorld.create({ level: makeTriggerCourseLevel() });
    try {
      const walk = walkUntilHazard(world);
      expect(walk.multiEnterIds).toEqual([CHECKPOINT_ID, GOAL_ID]);
      expect(walk.enteredKinds).toEqual(new Set(["checkpoint", "goal", "hazard"]));
      const playerAfter = selectPrimaryPlayer(walk.hazardSnapshot?.entities ?? []);
      expect(playerAfter?.position.x).toBeCloseTo(5, 1);
      expect(playerAfter?.position.y).toBeCloseTo(PLAYER_SPAWN_Y, 4);
      expect(playerAfter?.velocity).toEqual({ x: 0, y: 0, z: 0 });

      const exitedTick = waitForTriggerExit(world, walk.nextTick, HAZARD_ID);
      expect(exitedTick).toBeGreaterThan(walk.nextTick);

      const resetOut = world.step(
        createInputFrame(tick(exitedTick), { ...EMPTY_INTENT, reset: true }),
      );
      expect(selectPrimaryPlayer(resetOut.snapshot.entities)?.position.x).toBeCloseTo(0, 5);
    } finally {
      world.dispose();
    }
  });

  it("reproduces identical replay hashes with trigger volumes and kinematic platforms", async () => {
    const level = makeGroundOnlyLevel({
      triggerVolumes: [
        {
          id: GOAL_ID,
          kind: "goal",
          position: vec3Meters(2, 0.5, 0),
          collider: { shape: "sphere", radius: meters(1) },
        },
      ],
      kinematicPlatforms: [makePlatform(0.25, 3, 40, -2, -4)],
    });
    const recorder = new ReplayRecorder({
      seed: DEFAULT_SEED,
      levelId: "volumes-test-level",
      tickRate: DEFAULT_TICK_RATE,
      physicsRuntime: RAPIER_PHYSICS_RUNTIME,
    });
    for (let t = 0; t < 45; t += 1) {
      recorder.record(createInputFrame(tick(t), { ...EMPTY_INTENT, moveX: t < 25 ? 1 : 0 }));
    }
    const replay = recorder.build();
    expect(hashSnapshot(await runReplay(replay, level))).toBe(
      hashSnapshot(await runReplay(replay, level)),
    );
  });
});
