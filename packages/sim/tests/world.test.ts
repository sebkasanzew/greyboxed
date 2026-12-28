import {
  DEFAULT_SEED,
  entityId,
  GROUND_ENTITY_ID,
  LANDMARK_PROP_ENTITY_ID,
  meters,
  PLAYER_ENTITY_ID,
  selectPrimaryPlayer,
  tick,
  vec3Meters,
} from "@greyboxed/contracts";
import { describe, expect, it } from "vitest";
import { createInputFrame, EMPTY_INTENT, RAPIER_PHYSICS_RUNTIME, SimulationWorld } from "../src";

function stepIdle(world: SimulationWorld, fromTick: number, count: number) {
  const collectedEvents = [];
  for (let i = 0; i < count; i += 1) {
    const out = world.step(createInputFrame(tick(fromTick + i), EMPTY_INTENT));
    collectedEvents.push(...out.events);
  }
  return collectedEvents;
}

function requirePlayer(world: SimulationWorld) {
  const player = selectPrimaryPlayer(world.getSnapshot().entities);
  if (player === undefined) {
    throw new Error("Expected primary player entity");
  }
  return player;
}

describe("SimulationWorld", () => {
  it("resolves seed precedence, spawns level colliders & capsule player, manages dynamic entities, and clears on dispose", async () => {
    const defaultWorld = await SimulationWorld.create();
    expect(defaultWorld.config.seed).toBe(DEFAULT_SEED);
    defaultWorld.dispose();

    const configSeedWorld = await SimulationWorld.create({ config: { seed: 77 } });
    const overrideSeedWorld = await SimulationWorld.create({ seed: 88, config: { seed: 77 } });
    expect([configSeedWorld.config.seed, overrideSeedWorld.config.seed]).toEqual([77, 88]);
    configSeedWorld.dispose();
    overrideSeedWorld.dispose();

    const world = await SimulationWorld.create({ seed: DEFAULT_SEED });
    expect([world.level.id, world.tick, world.entityCount]).toEqual(["greybox-level", 0, 2]);
    expect(world.physicsRuntime).toEqual(RAPIER_PHYSICS_RUNTIME);

    const snapshot = world.getSnapshot();
    expect(snapshot.entities.map((e) => e.id)).toEqual([PLAYER_ENTITY_ID, LANDMARK_PROP_ENTITY_ID]);
    const player = requirePlayer(world);
    expect(player.visual.shape).toBe("capsule");
    const prop = snapshot.entities[1];
    expect(prop?.state.kind).toBe("prop");
    expect(prop?.position.x).toBeGreaterThanOrEqual(-7);
    expect(prop?.position.x).toBeLessThan(-3);
    expect(prop?.position.z).toBeGreaterThanOrEqual(-6);
    expect(prop?.position.z).toBeLessThan(-2);

    const sphereSpec = { shape: "sphere" as const, radius: meters(0.4), colorHex: 0x22c55e };
    const extraId = entityId("dynamic-sphere-1");
    world.spawnEntity({
      id: extraId,
      position: vec3Meters(3, 2, 3),
      collider: sphereSpec,
      visual: sphereSpec,
    });
    expect(world.entityCount).toBe(3);
    expect(() =>
      world.spawnEntity({
        id: extraId,
        position: vec3Meters(0, 2, 0),
        collider: sphereSpec,
        visual: sphereSpec,
      }),
    ).toThrow(/already exists/);
    expect(() =>
      world.spawnEntity({
        id: GROUND_ENTITY_ID,
        position: vec3Meters(0, 2, 0),
        collider: sphereSpec,
        visual: sphereSpec,
      }),
    ).toThrow(/already exists/);

    expect(world.despawnEntity(PLAYER_ENTITY_ID)).toBe(false);
    expect(world.despawnEntity(GROUND_ENTITY_ID)).toBe(false);
    expect(world.despawnEntity(entityId("missing-entity"))).toBe(false);
    expect(world.despawnEntity(extraId)).toBe(true);
    expect(world.entityCount).toBe(2);
    // Re-spawning extraId succeeds only if physics.removeBody(extraId) actually removed its physics body!
    world.spawnEntity({
      id: extraId,
      position: vec3Meters(3, 2, 3),
      collider: sphereSpec,
      visual: sphereSpec,
    });
    expect(world.despawnEntity(extraId)).toBe(true);

    world.dispose();
    expect(world.entityCount).toBe(0);
    expect(world.getSnapshot().entities).toEqual([]);
  });

  it("emits single landed, jumped, and world_reset events, glides frictionlessly, and rotates 2D move axes by 3D lookYaw", async () => {
    const world = await SimulationWorld.create({ config: { seed: 42 } });
    try {
      const initialRandomPropPos = world.getSnapshot().entities[1]?.position;
      expect(() => world.step(createInputFrame(tick(1), EMPTY_INTENT))).toThrow(
        /InputFrame tick mismatch/,
      );

      // Settle onto floor: landed must fire EXACTLY ONCE (not on subsequent grounded ticks!)
      const settleEvents = stepIdle(world, 0, 35);
      const landedEvents = settleEvents.filter((e) => e.type === "landed");
      expect(landedEvents).toHaveLength(1);
      if (landedEvents[0]?.type === "landed") {
        expect(landedEvents[0].entityId).toBe(PLAYER_ENTITY_ID);
        expect(landedEvents[0].impactSpeed).toBeGreaterThan(1);
      }
      expect(requirePlayer(world).state.grounded).toBe(true);

      // Non-axis-aligned 3D lookYaw rotation with both moveX and moveZ active, gliding on floor without friction loss
      const yaw = 0.7;
      const moveIntent = {
        moveX: 0.6,
        moveZ: -0.8,
        lookYaw: yaw,
        lookPitch: -0.25,
        jump: false,
        reset: false,
      };
      for (let t = 35; t < 45; t += 1) {
        world.step(createInputFrame(tick(t), moveIntent));
      }
      const movingPlayer = requirePlayer(world);
      const expectedVx = (0.6 * Math.cos(yaw) + -0.8 * Math.sin(yaw)) * world.config.moveSpeed;
      const expectedVz = (-0.6 * Math.sin(yaw) + -0.8 * Math.cos(yaw)) * world.config.moveSpeed;
      expect(movingPlayer.velocity.x).toBeCloseTo(expectedVx, 2);
      expect(movingPlayer.velocity.z).toBeCloseTo(expectedVz, 2);
      expect(movingPlayer.rotation.y).toBeCloseTo(Math.sin(yaw * 0.5), 4);

      // Jump from ground
      const jumpOut = world.step(
        createInputFrame(tick(45), {
          moveX: 1,
          moveZ: 1,
          lookYaw: 0,
          lookPitch: -0.25,
          jump: true,
          reset: false,
        }),
      );
      expect(jumpOut.events).toEqual([
        { tick: tick(45), type: "jumped", entityId: PLAYER_ENTITY_ID },
      ]);
      const jumpedPlayer = requirePlayer(world);
      expect(Math.hypot(jumpedPlayer.velocity.x, jumpedPlayer.velocity.z)).toBeCloseTo(
        world.config.moveSpeed,
        3,
      );
      expect(jumpedPlayer.velocity.y).toBeCloseTo(
        world.config.jumpSpeed + world.level.gravityY * world.config.fixedTimestepSeconds,
        3,
      );

      // Mid-air tick cannot jump again; reset restores exact PRNG-seeded prop position and player spawn
      expect(
        world.step(createInputFrame(tick(46), { moveX: 0, moveZ: 0, jump: true, reset: false }))
          .events,
      ).toEqual([]);
      const resetOut = world.step(
        createInputFrame(tick(47), { moveX: 0, moveZ: 0, jump: false, reset: true }),
      );
      expect(world.tick).toBe(48);
      expect(resetOut.events).toEqual([{ tick: tick(47), type: "world_reset" }]);
      expect(requirePlayer(world).position).toEqual(world.level.playerSpawn);
      expect(resetOut.snapshot.entities[1]?.position).toEqual(initialRandomPropPos);
    } finally {
      world.dispose();
    }
  });

  it("spawns fixed-position props and emits collided events without tipping locked player capsule", async () => {
    const crateId = entityId("obstacle-crate");
    const boxHalf = { x: 0.5, y: 0.5, z: 0.5 };
    const world = await SimulationWorld.create({
      level: {
        id: "collision-test-level",
        props: [
          {
            id: crateId,
            position: { x: 0, y: 0.5, z: -1.5 },
            collider: { shape: "box", halfExtents: boxHalf },
            visual: { shape: "box", halfExtents: boxHalf, colorHex: 0xf59e0b },
          },
        ],
      },
    });
    try {
      expect(world.getSnapshot().entities[1]?.position).toEqual(vec3Meters(0, 0.5, -1.5));
      stepIdle(world, 0, 35);
      const events = [];
      for (let t = 35; t < 65; t += 1) {
        const out = world.step(
          createInputFrame(tick(t), { moveX: 0, moveZ: -1, jump: false, reset: false }),
        );
        events.push(...out.events);
      }
      const collision = events.find((e) => e.type === "collided");
      expect(collision).toBeDefined();
      if (collision?.type === "collided") {
        expect([collision.entityA, collision.entityB]).toEqual([crateId, PLAYER_ENTITY_ID]);
      }
      const playerAfterImpact = requirePlayer(world);
      expect(playerAfterImpact.rotation.x).toBeCloseTo(0, 5);
      expect(playerAfterImpact.rotation.z).toBeCloseTo(0, 5);
    } finally {
      world.dispose();
    }
  });

  it("detects ledge grounding via foot-sphere shapecast without false mid-air grounding", async () => {
    const ledgeHalf = { x: 1, y: 0.25, z: 1 };
    const world = await SimulationWorld.create({
      level: {
        id: "ledge-level",
        playerSpawn: { x: 1.1, y: 1.25, z: 0 },
        staticObjects: [
          {
            id: "narrow-ledge",
            position: { x: 0, y: 0.25, z: 0 },
            collider: { shape: "box", halfExtents: ledgeHalf },
            visual: { shape: "box", halfExtents: ledgeHalf, colorHex: 0x334155 },
          },
        ],
        props: [],
      },
    });
    try {
      expect(requirePlayer(world).state.grounded).toBe(false);
      stepIdle(world, 0, 12);
      const player = requirePlayer(world);
      expect(player.position.x).toBeGreaterThan(1.05);
      expect(player.position.y).toBeGreaterThan(0.95);
      expect(player.state.grounded).toBe(true);
    } finally {
      world.dispose();
    }
  });
});
