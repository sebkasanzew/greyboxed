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
      const pairs = physics.step();
      if (pairs.length >= 2) {
        multiPairStep = pairs;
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
      expect(physics.step()).toEqual([]);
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
});
