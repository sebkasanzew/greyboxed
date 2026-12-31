import {
  DEFAULT_SEED,
  DEFAULT_TICK_RATE,
  entityId,
  PLAYER_ENTITY_ID,
  selectPrimaryPlayer,
  tick,
} from "@greyboxed/contracts";
import { describe, expect, it } from "vitest";
import {
  createInputFrame,
  EMPTY_INTENT,
  RAPIER_PHYSICS_RUNTIME,
  ReplayRecorder,
  runReplay,
  SimulationWorld,
} from "../src";

const TARGET_ID = entityId("target-prop");
const WALL_ID = entityId("blocking-wall");
const BOX_HALF = { x: 0.5, y: 0.5, z: 0.5 };
const FLOOR = {
  id: "floor",
  position: { x: 0, y: -0.5, z: 0 },
  collider: { shape: "box" as const, halfExtents: { x: 20, y: 0.5, z: 20 } },
  visual: { shape: "box" as const, halfExtents: { x: 20, y: 0.5, z: 20 }, colorHex: 0x1e293b },
};

function makeLevel(
  propPos: { x: number; y: number; z: number },
  wall?: {
    position: { x: number; y: number; z: number };
    halfExtents: { x: number; y: number; z: number };
  },
) {
  const staticObjects =
    wall === undefined
      ? [FLOOR]
      : [
          FLOOR,
          {
            id: WALL_ID,
            position: wall.position,
            collider: { shape: "box" as const, halfExtents: wall.halfExtents },
            visual: { shape: "box" as const, halfExtents: wall.halfExtents, colorHex: 0x475569 },
          },
        ];
  return {
    id: "interaction-test-level",
    playerSpawn: { x: 0, y: 0.6, z: 0 },
    staticObjects,
    props: [
      {
        id: TARGET_ID,
        position: propPos,
        collider: { shape: "box" as const, halfExtents: BOX_HALF },
        visual: { shape: "box" as const, halfExtents: BOX_HALF, colorHex: 0xf59e0b },
      },
    ],
  };
}

function stepInteract(
  world: SimulationWorld,
  t: number,
  lookYaw = 0,
  lookPitch = 0,
  interact = true,
) {
  return world.step(
    createInputFrame(tick(t), {
      moveX: 0,
      moveZ: 0,
      lookYaw,
      lookPitch,
      jump: false,
      interact,
      reset: false,
    }),
  );
}

describe("player aim raycast and spatial interaction", () => {
  it("hits a dynamic prop ahead, emits interacted with exact hit data, and applies impulse", async () => {
    const world = await SimulationWorld.create({ level: makeLevel({ x: 0, y: 1.05, z: -3.5 }) });
    try {
      world.step(createInputFrame(tick(0), EMPTY_INTENT));
      const out = stepInteract(world, 1);
      const target = out.snapshot.entities.find((entity) => entity.id === TARGET_ID);
      const eyeY = selectPrimaryPlayer(world.getSnapshot().entities)?.position.y ?? 0;

      expect(out.events).toEqual([
        {
          tick: tick(1),
          type: "interacted",
          actorId: PLAYER_ENTITY_ID,
          targetId: TARGET_ID,
          distanceMeters: expect.closeTo(3.0, 2),
          hitPoint: {
            x: expect.closeTo(0, 3),
            y: expect.closeTo(eyeY + 0.45, 2),
            z: expect.closeTo(-3.0, 2),
          },
        },
      ]);
      expect(target?.velocity.z).toBeLessThan(-4);
      expect(target?.velocity.y).toBeGreaterThan(1);
    } finally {
      world.dispose();
    }
  });

  it("misses out-of-range targets, ignores inactive interact, and is blocked by static walls", async () => {
    const farWorld = await SimulationWorld.create({ level: makeLevel({ x: 0, y: 1.05, z: -7.0 }) });
    try {
      farWorld.step(createInputFrame(tick(0), EMPTY_INTENT));
      const missOut = stepInteract(farWorld, 1);
      expect(missOut.events).toEqual([]);
      expect(missOut.snapshot.entities.find((e) => e.id === TARGET_ID)?.velocity.z).toBeCloseTo(
        0,
        5,
      );
    } finally {
      farWorld.dispose();
    }

    const walledWorld = await SimulationWorld.create({
      level: makeLevel(
        { x: 0, y: 1.05, z: -4.0 },
        { position: { x: 0, y: 1.0, z: -2.0 }, halfExtents: { x: 2, y: 2, z: 0.25 } },
      ),
    });
    try {
      walledWorld.step(createInputFrame(tick(0), EMPTY_INTENT));
      expect(stepInteract(walledWorld, 1, 0, 0, false).events).toEqual([]);
      const blocked = stepInteract(walledWorld, 2);
      expect(blocked.events).toEqual([]);
      expect(blocked.snapshot.entities.find((e) => e.id === TARGET_ID)?.velocity.z).toBeCloseTo(
        0,
        5,
      );
    } finally {
      walledWorld.dispose();
    }
  });

  it("aims with lookPitch for elevated and lowered targets and lookYaw for side targets", async () => {
    const highWorld = await SimulationWorld.create({
      level: makeLevel({ x: 0, y: 3.05, z: -3.0 }),
    });
    try {
      highWorld.step(createInputFrame(tick(0), EMPTY_INTENT));
      expect(stepInteract(highWorld, 1, 0, 0).events).toEqual([]);
      expect(stepInteract(highWorld, 2, 0, Math.atan2(2, 3)).events[0]?.type).toBe("interacted");
    } finally {
      highWorld.dispose();
    }

    const lowWorld = await SimulationWorld.create({
      level: { ...makeLevel({ x: 0, y: 0.5, z: -3.0 }), playerSpawn: { x: 0, y: 2.0, z: 0 } },
    });
    try {
      lowWorld.step(createInputFrame(tick(0), EMPTY_INTENT));
      expect(stepInteract(lowWorld, 1, 0, 0).events).toEqual([]);
      expect(stepInteract(lowWorld, 2, 0, Math.atan2(-1.95, 3)).events[0]?.type).toBe("interacted");
    } finally {
      lowWorld.dispose();
    }

    const sideWorld = await SimulationWorld.create({
      level: makeLevel({ x: -3.5, y: 1.05, z: 0 }),
    });
    try {
      sideWorld.step(createInputFrame(tick(0), EMPTY_INTENT));
      const sideHit = stepInteract(sideWorld, 1, Math.PI / 2, 0);
      expect(sideHit.events[0]?.type).toBe("interacted");
      expect(sideHit.snapshot.entities.find((e) => e.id === TARGET_ID)?.velocity.x).toBeLessThan(
        -4,
      );
    } finally {
      sideWorld.dispose();
    }
  });

  it("replays interact inputs deterministically and diverges from non-interact replay", async () => {
    const level = makeLevel({ x: 0, y: 1.05, z: -3.0 });
    const record = (interact: boolean) => {
      const recorder = new ReplayRecorder({
        seed: DEFAULT_SEED,
        levelId: level.id,
        tickRate: DEFAULT_TICK_RATE,
        physicsRuntime: RAPIER_PHYSICS_RUNTIME,
      });
      for (let t = 0; t < 10; t += 1) {
        recorder.record(
          createInputFrame(tick(t), {
            moveX: 0,
            moveZ: 0,
            jump: false,
            interact: interact && t === 0,
            reset: false,
          }),
        );
      }
      return recorder.build();
    };
    const [runA, runB, runIdle] = await Promise.all([
      runReplay(record(true), level),
      runReplay(record(true), level),
      runReplay(record(false), level),
    ]);
    expect(runA).toEqual(runB);
    expect(runA).not.toEqual(runIdle);
  });
});
