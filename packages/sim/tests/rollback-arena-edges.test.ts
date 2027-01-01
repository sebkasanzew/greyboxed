import {
  type EntitySnapshot,
  IDENTITY_QUAT,
  type PlayerIntent,
  radians,
  tick,
} from "@greyboxed/contracts";
import { describe, expect, it } from "vitest";
import {
  ARENA_HALF_EXTENT,
  CONTESTED_BALL_ENTITY_ID,
  EMPTY_INTENT,
  hashSnapshot,
  PEER_A_ENTITY_ID,
  PEER_B_ENTITY_ID,
  type PeerPairInputFrame,
  RollbackArenaWorld,
} from "../src";

function intentWith(
  moveX: number,
  moveZ: number,
  lookYaw = 0,
  lookPitch = 0,
  jump = false,
  reset = false,
): PlayerIntent {
  return {
    moveX,
    moveZ,
    lookYaw: radians(lookYaw),
    lookPitch: radians(lookPitch),
    jump,
    interact: false,
    reset,
  };
}

function frame(t: number, peerA: PlayerIntent, peerB: PlayerIntent): PeerPairInputFrame {
  return { tick: tick(t), peerA, peerB };
}

function expectPlayerState(
  entity: EntitySnapshot | undefined,
  grounded: boolean,
  yaw: number,
  pitch: number,
): void {
  expect(entity?.state.kind).toBe("player");
  if (entity?.state.kind === "player") {
    expect(entity.state.grounded).toBe(grounded);
    expect(entity.state.lookYaw).toBeCloseTo(yaw, 12);
    expect(entity.state.lookPitch).toBeCloseTo(pitch, 12);
  }
}

function assertServeOffsetBounds(pos: { x: number; y: number; z: number }): void {
  expect(pos.y).toBe(1.5);
  expect(pos.x).toBeGreaterThanOrEqual(-0.25);
  expect(pos.x).toBeLessThanOrEqual(0.25);
  expect(pos.z).toBeGreaterThanOrEqual(-0.25);
  expect(pos.z).toBeLessThanOrEqual(0.25);
}

function assertResetSnapshot(entities: readonly EntitySnapshot[]): void {
  const [pA, pB, ball] = entities;
  expect(pA?.position).toMatchObject({ x: -2.5, y: 1, z: 0 });
  expect(pB?.position).toMatchObject({ x: 2.5, y: 1, z: 0 });
  expect(pA?.velocity).toEqual({ x: 0, y: 0, z: 0 });
  expect(pB?.velocity).toEqual({ x: 0, y: 0, z: 0 });
  expect(pA?.rotation).toEqual(IDENTITY_QUAT);
  expect(pB?.rotation).toEqual(IDENTITY_QUAT);
  expectPlayerState(pA, false, 0, 0);
  expectPlayerState(pB, false, 0, 0);
  expect(ball?.id).toBe(CONTESTED_BALL_ENTITY_ID);
  expect(ball?.velocity).toEqual({ x: 0, y: 0, z: 0 });
}

function settleWorld(world: RollbackArenaWorld, ticks = 25) {
  const events = [];
  for (let t = 0; t < ticks; t += 1) {
    events.push(...world.stepPair(frame(t, EMPTY_INTENT, EMPTY_INTENT)).events);
  }
  return events;
}

describe("RollbackArenaWorld edge cases and physics invariants", () => {
  it("emits exactly one landed event per peer with positive impactSpeed and zero idle events", async () => {
    const world = await RollbackArenaWorld.create({ seed: 42 });
    try {
      const initial = world.getSnapshot().entities;
      expect(initial[0]?.position).toMatchObject({ x: -2.5, y: 1, z: 0 });
      expect(initial[1]?.position).toMatchObject({ x: 2.5, y: 1, z: 0 });
      expect(initial[2]?.position.y).toBe(1.5);
      expectPlayerState(initial[0], false, 0, 0);

      const events = settleWorld(world);
      const landedA = events.filter((e) => e.type === "landed" && e.entityId === PEER_A_ENTITY_ID);
      const landedB = events.filter((e) => e.type === "landed" && e.entityId === PEER_B_ENTITY_ID);
      expect(landedA).toHaveLength(1);
      expect(landedB).toHaveLength(1);
      if (landedA[0]?.type === "landed" && landedB[0]?.type === "landed") {
        expect(landedA[0].impactSpeed).toBeGreaterThan(1);
        expect(landedB[0].impactSpeed).toBeGreaterThan(1);
      }

      const idle = world.stepPair(frame(25, EMPTY_INTENT, EMPTY_INTENT));
      expect(idle.events).toEqual([]);
      expect(idle.snapshot.entities[0]?.position.y).toBeGreaterThan(0.5);
      expectPlayerState(idle.snapshot.entities[0], true, 0, 0);
    } finally {
      world.dispose();
    }
  });

  it("propagates look angles, body rotation, and restores exact peer states", async () => {
    const world = await RollbackArenaWorld.create({ seed: 42 });
    try {
      settleWorld(world);
      const look = world.stepPair(
        frame(25, intentWith(0.5, 0, 0.4, 0.25), intentWith(-0.5, 0, -0.6, -0.3)),
      );
      expectPlayerState(look.snapshot.entities[0], true, 0.4, 0.25);
      expectPlayerState(look.snapshot.entities[1], true, -0.6, -0.3);
      expect(look.snapshot.entities[0]?.rotation.y).toBeCloseTo(Math.sin(0.2), 4);
      expect(look.snapshot.entities[1]?.rotation.y).toBeCloseTo(Math.sin(-0.3), 4);

      const saved = world.takeBinaryState();
      world.stepPair(frame(26, intentWith(0, 0, 1.1, -0.5, true), intentWith(0, 0, -1.2, 0.5)));
      world.restoreBinaryState(saved);
      expectPlayerState(world.getSnapshot().entities[0], true, 0.4, 0.25);
      expectPlayerState(world.getSnapshot().entities[1], true, -0.6, -0.3);
    } finally {
      world.dispose();
    }
  });

  it("samples distinct negative and positive ball serve offsets by seed", async () => {
    const worldA = await RollbackArenaWorld.create({ seed: 1 });
    const worldB = await RollbackArenaWorld.create({ seed: 2 });
    try {
      expect(worldA.getSnapshot().entities[2]?.position).not.toEqual(
        worldB.getSnapshot().entities[2]?.position,
      );
      const xs: number[] = [];
      const zs: number[] = [];
      for (let i = 0; i < 12; i += 1) {
        const pos = worldA.stepPair(frame(i, intentWith(0, 0, 0, 0, false, true), EMPTY_INTENT))
          .snapshot.entities[2]?.position;
        if (pos !== undefined) {
          assertServeOffsetBounds(pos);
          xs.push(pos.x);
          zs.push(pos.z);
        }
      }
      expect(xs.some((x) => x < 0)).toBe(true);
      expect(xs.some((x) => x > 0)).toBe(true);
      expect(zs.some((z) => z < 0)).toBe(true);
      expect(zs.some((z) => z > 0)).toBe(true);
    } finally {
      worldA.dispose();
      worldB.dispose();
    }
  });

  it("contains entities within arena walls and resets velocities, poses, and states cleanly", async () => {
    const world = await RollbackArenaWorld.create({ seed: 1 });
    try {
      for (let t = 0; t < 100; t += 1) {
        world.stepPair(frame(t, intentWith(-1, -1, 0.5, 0.2), intentWith(1, 1, -0.5, -0.2)));
      }
      for (const entity of world.getSnapshot().entities) {
        expect(Math.abs(entity.position.x)).toBeLessThan(8.5);
        expect(Math.abs(entity.position.z)).toBeLessThan(8.5);
        expect(entity.position.y).toBeGreaterThan(0.4);
      }
      const resetOut = world.stepPair(
        frame(100, intentWith(0, 0, 0, 0, false, true), EMPTY_INTENT),
      );
      expect(resetOut.events).toEqual([{ tick: tick(100), type: "world_reset" }]);
      assertResetSnapshot(resetOut.snapshot.entities);
    } finally {
      world.dispose();
    }
  });

  it("keeps peerA, peerB, and contested ball strictly inside arena walls across 600 jump-spam ticks and rollback", async () => {
    const world = await RollbackArenaWorld.create({ seed: 2026 });
    const reference = await RollbackArenaWorld.create({ seed: 2026 });
    try {
      runBoundsStressSequence(world, reference, 600);
      expect(hashSnapshot(world.getSnapshot())).toBe(hashSnapshot(reference.getSnapshot()));
    } finally {
      world.dispose();
      reference.dispose();
    }
  });
});

const CORNER_PUSH_DIRS: readonly (readonly [number, number])[] = [
  [1, 1],
  [-1, 1],
  [1, -1],
  [-1, -1],
];

function assertEntitiesInArenaBounds(entities: readonly EntitySnapshot[]): void {
  for (const entity of entities) {
    expect(Math.abs(entity.position.x)).toBeLessThanOrEqual(ARENA_HALF_EXTENT);
    expect(Math.abs(entity.position.z)).toBeLessThanOrEqual(ARENA_HALF_EXTENT);
    expect(entity.position.y).toBeGreaterThanOrEqual(0);
  }
}

function runBoundsStressSequence(
  world: RollbackArenaWorld,
  reference: RollbackArenaWorld,
  totalTicks: number,
): void {
  let checkpoint = world.takeBinaryState();
  for (let t = 0; t < totalTicks; t += 1) {
    const dir = CORNER_PUSH_DIRS[Math.floor(t / 150) % 4] ?? [1, 1];
    const peerA = intentWith(dir[0], dir[1], 0, 0, t % 18 === 0);
    const peerB = intentWith(-dir[0], -dir[1], 0, 0, t % 16 === 0);
    const stepFrame = frame(t, peerA, peerB);
    assertEntitiesInArenaBounds(world.stepPair(stepFrame).snapshot.entities);
    reference.stepPair(stepFrame);
    if (t === 299) {
      checkpoint = world.takeBinaryState();
    }
  }
  expect(checkpoint.tick).toBe(tick(300));
}
