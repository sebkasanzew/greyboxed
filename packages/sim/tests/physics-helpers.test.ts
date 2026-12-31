import {
  entityId,
  FIXED_TIMESTEP_SECONDS,
  meters,
  PLAYER_ENTITY_ID,
  PLAYER_SPAWN_Y,
  radians,
  tick,
  vec3Meters,
  vec3MetersPerSecond,
  yawToQuat,
} from "@greyboxed/contracts";
import { describe, expect, it } from "vitest";
import { LevelMechanisms } from "../src/kinematics-and-triggers";
import { DeterministicPhysicsWorld } from "../src/physics-world";
import { initRapier } from "../src/rapier-runtime";

describe("physics-helpers ordering, handle inversion, rotated sensors, and cleanup", () => {
  it("handles dynamic-before-sensor handle order, rotated sensors, sensor/collision tie-breakers, and removeBody cleanup", async () => {
    await initRapier();
    const physics = new DeterministicPhysicsWorld(0, FIXED_TIMESTEP_SECONDS);
    const dynA = entityId("dyn-a");
    const dynB = entityId("dyn-b");
    const dynC = entityId("dyn-c");
    const sensorRot = entityId("sensor-rot");
    const platId = entityId("plat-ground");

    // Spawn dynamic bodies BEFORE sensors so handle1 is dynamic and handle2 is sensor
    physics.spawnBody({
      id: dynB,
      motion: "dynamic",
      position: vec3Meters(0.51, 0, 0),
      collider: { shape: "sphere", radius: meters(0.5) },
    });
    physics.spawnBody({
      id: dynA,
      motion: "dynamic",
      position: vec3Meters(-0.51, 0, 0),
      collider: { shape: "sphere", radius: meters(0.5) },
    });
    physics.spawnBody({
      id: dynC,
      motion: "dynamic",
      position: vec3Meters(-1.53, 0, 0),
      collider: { shape: "sphere", radius: meters(0.5) },
    });
    physics.spawnBody({
      id: platId,
      motion: "kinematic",
      position: vec3Meters(0, -1, 0),
      collider: { shape: "box", halfExtents: vec3Meters(4, 0.5, 4) },
    });
    // Long X strip rotated 90 deg around Y -> now spans Z=[-4, 4], X=[-0.2, 0.2]
    physics.spawnSensor({
      id: sensorRot,
      position: vec3Meters(0, 0, 0),
      rotation: yawToQuat(radians(Math.PI / 2)),
      collider: { shape: "box", halfExtents: vec3Meters(4, 1, 0.2) },
    });

    // Trigger both dynA & dynB colliding with sensorRot (same triggerId tie-break)
    // AND dynA colliding with dynB & dynC (same entityA tie-break) in one step
    physics.setLinearVelocity(dynA, vec3MetersPerSecond(3, 0, 0));
    physics.setLinearVelocity(dynB, vec3MetersPerSecond(-3, 0, 0));
    physics.setLinearVelocity(dynC, vec3MetersPerSecond(8, 0, 0));
    const step1 = physics.step();
    expect(step1.sensorEvents).toEqual([
      { triggerId: sensorRot, entityId: dynA, entered: true },
      { triggerId: sensorRot, entityId: dynB, entered: true },
    ]);
    expect(step1.collisions).toEqual([
      { entityA: dynA, entityB: dynB },
      { entityA: dynA, entityB: dynC },
    ]);

    // Move dynA to (0, 0, 3) -> inside rotated sensor; dynB to (3, 0, 0) -> outside rotated sensor
    physics.setTranslationAndZeroVelocity(dynA, vec3Meters(0, 0, 3));
    physics.setTranslationAndZeroVelocity(dynB, vec3Meters(3, 0, 0));
    const rotStep = physics.step();
    expect(rotStep.sensorEvents).toEqual([
      { triggerId: sensorRot, entityId: dynB, entered: false },
    ]);

    // Ground cast hits platId before removeBody; removing platId and sensorRot cleans owner maps
    expect(physics.findGroundEntity(dynA, 0.5, 0.3, 0.5)).toBe(platId);
    expect(physics.removeBody(platId)).toBe(true);
    expect(physics.findGroundEntity(dynA, 0.5, 0.3, 0.5)).toBeUndefined();
    expect(physics.removeBody(sensorRot)).toBe(true);
    physics.setTranslationAndZeroVelocity(dynB, vec3Meters(0, 0, 2));
    expect(physics.step().sensorEvents).toEqual([]);

    // LevelMechanisms ignores unknown triggerIds cleanly
    const mechanisms = new LevelMechanisms();
    expect(
      mechanisms.processSensorEvents(
        tick(0),
        [{ triggerId: entityId("unknown-sensor"), entityId: PLAYER_ENTITY_ID, entered: true }],
        vec3Meters(0, PLAYER_SPAWN_Y, 0),
        physics,
      ),
    ).toEqual([]);
    physics.dispose();
  });
});
