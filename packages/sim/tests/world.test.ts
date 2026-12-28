import {
  DEFAULT_SEED,
  GROUND_ENTITY_ID,
  LANDMARK_PROP_ENTITY_ID,
  PLAYER_ENTITY_ID,
  tick,
  vec3Meters,
} from "@greyboxed/contracts";
import { describe, expect, it } from "vitest";
import { createInputFrame, EMPTY_INTENT, SimulationWorld } from "../src";
import { createFakePhysicsHarness } from "./fake-physics";

function stepIdle(world: SimulationWorld, fromTick: number, count: number): void {
  for (let i = 0; i < count; i += 1) {
    world.step(createInputFrame(tick(fromTick + i), EMPTY_INTENT));
  }
}

describe("SimulationWorld", () => {
  it("resolves default and config seeds and disposes physics", async () => {
    const defaultHarness = createFakePhysicsHarness();
    const defaultWorld = await SimulationWorld.create(defaultHarness.create);
    expect(defaultWorld.config.seed).toBe(DEFAULT_SEED);
    defaultWorld.dispose();
    expect(defaultHarness.disposals).toBe(1);

    const configHarness = createFakePhysicsHarness();
    const configWorld = await SimulationWorld.create(configHarness.create, {
      config: { seed: 99 },
    });
    expect(configWorld.config.seed).toBe(99);
    configWorld.dispose();
  });

  it("spawns ground, player, and seeded landmark with expected physics specs", async () => {
    const harness = createFakePhysicsHarness();
    const world = await SimulationWorld.create(harness.create, { seed: DEFAULT_SEED });
    try {
      const groundSpec = harness.spawned.find((s) => s.id === GROUND_ENTITY_ID);
      const playerSpec = harness.spawned.find((s) => s.id === PLAYER_ENTITY_ID);
      const propSpec = harness.spawned.find((s) => s.id === LANDMARK_PROP_ENTITY_ID);

      expect(groundSpec).toEqual({
        id: GROUND_ENTITY_ID,
        motion: "fixed",
        position: vec3Meters(0, -0.5, 0),
        halfExtents: vec3Meters(12, 0.5, 12),
      });
      expect(playerSpec?.motion).toBe("dynamic");
      expect(playerSpec?.lockRotations).toBe(true);
      expect(playerSpec?.frictionless).toBe(true);
      expect(propSpec?.motion).toBe("dynamic");

      const initial = world.getSnapshot();
      expect(initial.entities.map((e) => e.kind)).toEqual(["player", "prop"]);
      expect(initial.entities[1]?.position.x).toBeCloseTo(-6.262356, 5);
      expect(initial.entities[1]?.position.z).toBeCloseTo(-5.240043, 5);
    } finally {
      world.dispose();
    }
  });

  it("rejects out-of-sequence ticks and enforces jump velocity bounds", async () => {
    const harness = createFakePhysicsHarness();
    const world = await SimulationWorld.create(harness.create, { seed: DEFAULT_SEED });
    try {
      expect(() => world.step(createInputFrame(tick(1), EMPTY_INTENT))).toThrow(
        /InputFrame tick mismatch/,
      );

      stepIdle(world, 0, 30);
      const settled = world.getSnapshot().entities[0];
      expect(settled?.kind === "player" && settled.grounded).toBe(true);

      // Grounded but already rising above MAX_JUMP_VERTICAL_VELOCITY (0.1) blocks jump
      harness.setVelocity(PLAYER_ENTITY_ID, 0.5);
      world.step(createInputFrame(tick(30), { moveX: 0, moveZ: 0, jump: true, reset: false }));
      expect(world.getSnapshot().entities[0]?.velocity.y).toBeLessThan(1);
    } finally {
      world.dispose();
    }
  });

  it("normalizes diagonal movement, jumps at boundary velocity, and resets world + PRNG", async () => {
    const harness = createFakePhysicsHarness();
    const world = await SimulationWorld.create(harness.create, { seed: DEFAULT_SEED });
    try {
      const initialPropPos = world.getSnapshot().entities[1]?.position;
      stepIdle(world, 0, 30);

      harness.setVelocity(PLAYER_ENTITY_ID, 0.1);
      world.step(createInputFrame(tick(30), { moveX: 1, moveZ: 1, jump: true, reset: false }));
      const jumped = world.getSnapshot().entities[0];
      expect(Math.hypot(jumped?.velocity.x ?? 0, jumped?.velocity.z ?? 0)).toBeCloseTo(
        world.config.moveSpeed,
        4,
      );
      expect(jumped?.velocity.y).toBeGreaterThan(5);

      world.step(createInputFrame(tick(31), { moveX: 0, moveZ: 0, jump: false, reset: true }));
      expect(harness.resets).toBe(1);
      expect(world.tick).toBe(32);
      const afterReset = world.getSnapshot();
      expect(afterReset.entities[0]?.position).toEqual(vec3Meters(0, world.level.spawnHeight, 0));
      expect(afterReset.entities[1]?.position).toEqual(initialPropPos);
    } finally {
      world.dispose();
      expect(harness.disposals).toBe(1);
    }
  });
});
