import {
  entityId,
  FIXED_TIMESTEP_SECONDS,
  meters,
  radians,
  vec3Meters,
  vec3MetersPerSecond,
  yawToQuat,
} from "@greyboxed/contracts";
import { describe, expect, it } from "vitest";
import { DeterministicPhysicsWorld } from "../src/physics-world";
import { initRapier } from "../src/rapier-runtime";

describe("DeterministicPhysicsWorld", () => {
  it("supports box, sphere, capsule, and trimesh colliders, frictionless/rotation locks, sorted collisions, reset, and dispose", async () => {
    await initRapier();
    const physics = new DeterministicPhysicsWorld(-20, FIXED_TIMESTEP_SECONDS);
    const triFloorId = entityId("tri-floor");
    const ballA = entityId("ball-a");
    const ballB = entityId("ball-b");
    const ballC = entityId("ball-c");
    const capsuleD = entityId("cap-d");
    const unknown = entityId("unknown");

    // Static trimesh floor covering [-10, 10] x [-10, 10] at y = 0 with explicit rotation
    physics.spawnBody({
      id: triFloorId,
      motion: "fixed",
      position: vec3Meters(0, 0, 0),
      rotation: yawToQuat(radians(0.1)),
      collider: {
        shape: "trimesh",
        vertices: [-10, 0, -10, 10, 0, -10, 10, 0, 10, -10, 0, 10],
        indices: [0, 2, 1, 0, 3, 2],
      },
    });
    expect(physics.readBody(triFloorId).rotation.y).toBeCloseTo(Math.sin(0.05), 5);

    // Spawn 3 colliding spheres so multiple collision pairs are sorted and drained once per contact start
    physics.spawnBody({
      id: ballC,
      motion: "dynamic",
      position: vec3Meters(0.6, 0.5, 2),
      collider: { shape: "sphere", radius: meters(0.5) },
    });
    physics.spawnBody({
      id: ballB,
      motion: "dynamic",
      position: vec3Meters(0.6, 0.5, 0),
      collider: { shape: "sphere", radius: meters(0.5) },
    });
    physics.spawnBody({
      id: ballA,
      motion: "dynamic",
      position: vec3Meters(-0.6, 0.5, 0),
      collider: { shape: "sphere", radius: meters(0.5) },
    });
    // capsuleD at x = -0.4 (radius 0.3 + ballC radius 0.5 = 0.8 -> gap 0.2, identical to ballA/ballB gap 0.2!)
    physics.spawnBody({
      id: capsuleD,
      motion: "dynamic",
      position: vec3Meters(-0.4, 0.6, 2),
      collider: { shape: "capsule", halfHeight: meters(0.3), radius: meters(0.3) },
      lockRotations: true,
      frictionless: true,
    });

    expect(() =>
      physics.spawnBody({
        id: ballA,
        motion: "dynamic",
        position: vec3Meters(0, 1, 0),
        collider: { shape: "sphere", radius: meters(0.5) },
      }),
    ).toThrow(/already exists/);

    expect(() => physics.readBody(unknown)).toThrow(/Unknown physics body/);
    expect(() => physics.setLinearVelocity(unknown, vec3MetersPerSecond(1, 0, 0))).toThrow(
      /Unknown physics body/,
    );
    expect(() => physics.setRotation(unknown, yawToQuat(radians(1)))).toThrow(
      /Unknown physics body/,
    );
    expect(() => physics.isFootGrounded(unknown, 0.3, 0.25, 0.1)).toThrow(/Unknown physics body/);

    const targetRot = yawToQuat(radians(Math.PI / 2));
    physics.setRotation(capsuleD, targetRot);
    expect(physics.readBody(capsuleD).rotation.y).toBeCloseTo(targetRot.y, 5);

    // Drive ballA into ballB AND capsuleD into ballC simultaneously -> sorted pairs [ball-a, ball-b], [ball-c, cap-d]
    physics.setLinearVelocity(ballA, vec3MetersPerSecond(10, 0, 0));
    physics.setLinearVelocity(capsuleD, vec3MetersPerSecond(10, 0, 0));

    let multiPairStep: readonly { entityA: string; entityB: string }[] = [];
    for (let i = 0; i < 15; i += 1) {
      const { collisions } = physics.step();
      if (collisions.length >= 2) {
        multiPairStep = collisions;
      }
    }
    expect(multiPairStep).toEqual([
      { entityA: ballA, entityB: ballB },
      { entityA: ballC, entityB: capsuleD },
    ]);

    // Separate ballA and ballB to trigger collision stop (started = false) and ensure no stale events re-fire
    physics.setLinearVelocity(ballA, vec3MetersPerSecond(-12, 0, 0));
    physics.setLinearVelocity(ballB, vec3MetersPerSecond(12, 0, 0));
    for (let i = 0; i < 10; i += 1) {
      expect(physics.step().collisions).toEqual([]);
    }

    // Glide capsuleD along unobstructed -X floor -> frictionless keeps full -6 m/s speed
    physics.setLinearVelocity(capsuleD, vec3MetersPerSecond(-6, 0, 0));
    for (let i = 0; i < 20; i += 1) {
      physics.step();
    }
    const glided = physics.readBody(capsuleD);
    expect(glided.velocity.x).toBeLessThan(-5.9);
    expect(glided.rotation.x).toBeCloseTo(0, 5);
    expect(glided.rotation.z).toBeCloseTo(0, 5);
    expect(physics.isFootGrounded(capsuleD, 0.3, 0.25, 0.15)).toBe(true);

    // Removing ballB deletes its colliderOwner handle too
    expect(physics.removeBody(unknown)).toBe(false);
    expect(physics.removeBody(ballB)).toBe(true);
    expect(() => physics.readBody(ballB)).toThrow(/Unknown physics body/);

    // Reset clears bodies and collider owners and creates a fresh event queue
    physics.reset();
    expect(() => physics.readBody(ballA)).toThrow(/Unknown physics body/);

    physics.spawnBody({
      id: ballA,
      motion: "dynamic",
      position: vec3Meters(0, 1, 0),
      collider: { shape: "box", halfExtents: vec3Meters(0.5, 0.5, 0.5) },
    });
    expect(physics.readBody(ballA).position).toEqual(vec3Meters(0, 1, 0));

    physics.dispose();
    expect(() => physics.readBody(ballA)).toThrow(/Unknown physics body/);
  });

  it("supports sensors, kinematic bodies, sorted sensor overlaps, translation reset, and excludes sensors from ground casts", async () => {
    await initRapier();
    const physics = new DeterministicPhysicsWorld(-20, FIXED_TIMESTEP_SECONDS);
    const platId = entityId("plat");
    const sensorA = entityId("sensor-a");
    const sensorB = entityId("sensor-b");
    const propA = entityId("prop-a");

    physics.spawnBody({
      id: platId,
      motion: "kinematic",
      position: vec3Meters(0, -0.5, 0),
      collider: { shape: "box", halfExtents: vec3Meters(5, 0.5, 5) },
    });
    physics.spawnSensor({
      id: sensorB,
      position: vec3Meters(0, 0.5, 0),
      rotation: yawToQuat(radians(0.25)),
      collider: { shape: "box", halfExtents: vec3Meters(1, 1, 1) },
    });
    physics.spawnSensor({
      id: sensorA,
      position: vec3Meters(0, 0.5, 0),
      collider: { shape: "box", halfExtents: vec3Meters(1, 1, 1) },
    });
    expect(() =>
      physics.spawnSensor({
        id: sensorA,
        position: vec3Meters(0, 0, 0),
        collider: { shape: "sphere", radius: meters(1) },
      }),
    ).toThrow(/already exists/);

    // Dynamic body above a floating sensor (no floor beneath at x=20)
    const floatingSensor = entityId("sensor-float");
    physics.spawnSensor({
      id: floatingSensor,
      position: vec3Meters(20, 0, 0),
      collider: { shape: "box", halfExtents: vec3Meters(2, 0.5, 2) },
    });
    physics.spawnBody({
      id: propA,
      motion: "dynamic",
      position: vec3Meters(20, 0.8, 0),
      collider: { shape: "sphere", radius: meters(0.5) },
    });
    expect(physics.findGroundEntity(propA, 0.5, 0.4, 0.5)).toBeUndefined();

    // Teleport propA into both overlapping sensors at origin and verify sorted sensor events
    physics.setTranslationAndZeroVelocity(propA, vec3Meters(0, 0.5, 0));
    const entered = physics.step();
    expect(entered.collisions).toEqual([]);
    expect(entered.sensorEvents).toEqual([
      { triggerId: sensorA, entityId: propA, entered: true },
      { triggerId: sensorB, entityId: propA, entered: true },
    ]);
    expect(physics.findGroundEntity(propA, 0.5, 0.4, 0.15)).toBe(platId);

    // Move kinematic platform smoothly and teleport propA away to emit exit events
    physics.setNextKinematicTranslation(platId, vec3Meters(1, -0.5, 0));
    physics.setTranslationAndZeroVelocity(propA, vec3Meters(10, 5, 10));
    const exited = physics.step();
    expect(physics.readBody(platId).position.x).toBeCloseTo(1, 5);
    expect(exited.sensorEvents).toEqual([
      { triggerId: sensorA, entityId: propA, entered: false },
      { triggerId: sensorB, entityId: propA, entered: false },
    ]);

    expect(physics.removeBody(sensorA)).toBe(true);
    physics.dispose();
  });
});
