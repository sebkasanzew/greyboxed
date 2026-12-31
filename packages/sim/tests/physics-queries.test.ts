import { entityId, FIXED_TIMESTEP_SECONDS, meters, vec3Meters } from "@greyboxed/contracts";
import { describe, expect, it } from "vitest";
import { DeterministicPhysicsWorld } from "../src/physics-world";
import { computeAimDirection } from "../src/player-interaction";
import { initRapier } from "../src/rapier-runtime";

describe("DeterministicPhysicsWorld raycast queries and aim basis", () => {
  it("casts dynamic rays with normalization, degenerate guards, sensor exclusion, and impulse error checks", async () => {
    await initRapier();
    const physics = new DeterministicPhysicsWorld(-20, FIXED_TIMESTEP_SECONDS);
    try {
      const actor = entityId("actor");
      const target = entityId("target");
      const sensor = entityId("sensor-between");
      physics.spawnBody({
        id: actor,
        motion: "dynamic",
        position: vec3Meters(0, 1, 0),
        collider: { shape: "sphere", radius: meters(0.5) },
      });
      physics.spawnSensor({
        id: sensor,
        position: vec3Meters(0, 1, -1.5),
        collider: { shape: "box", halfExtents: vec3Meters(1, 1, 0.25) },
      });
      physics.spawnBody({
        id: target,
        motion: "dynamic",
        position: vec3Meters(0, 1, -3),
        collider: { shape: "box", halfExtents: vec3Meters(0.5, 0.5, 0.5) },
      });
      physics.step();
      const origin = vec3Meters(0, 1, 0);
      expect(physics.castDynamicRay(origin, { x: 0, y: 0, z: 0 }, meters(6), actor)).toBeNull();
      expect(
        physics.castDynamicRay(origin, { x: Number.NaN, y: 0, z: -1 }, meters(6), actor),
      ).toBeNull();
      const hit = physics.castDynamicRay(
        vec3Meters(0.2, 1.1, 0),
        { x: -0.4, y: -0.2, z: -6 },
        meters(6),
        actor,
      );
      expect(hit?.distanceMeters).toBeCloseTo(2.505, 2);
      expect(hit?.hitPoint.x).toBeCloseTo(0.033, 2);
      expect(hit?.hitPoint.y).toBeCloseTo(1.017, 2);
      expect(hit?.hitPoint.z).toBeCloseTo(-2.5, 2);
      expect(
        physics.castDynamicRay(origin, { x: 0, y: 0, z: -10 }, meters(6), actor)?.distanceMeters,
      ).toBeCloseTo(2.5, 4);
      expect(() => physics.applyImpulse(entityId("missing"), { x: 1, y: 0, z: 0 })).toThrow(
        /Unknown physics body/,
      );
      expect(() =>
        physics.castDynamicRay(origin, { x: 0, y: 0, z: -1 }, meters(6), entityId("missing")),
      ).toThrow(/Unknown physics body/);
    } finally {
      physics.dispose();
    }
  });

  it("computes -Z forward aim unit vectors for yaw and pitch", () => {
    const fwd = computeAimDirection(0, 0);
    expect([fwd.x, fwd.y, fwd.z]).toEqual([
      expect.closeTo(0, 6),
      expect.closeTo(0, 6),
      expect.closeTo(-1, 6),
    ]);
    const left = computeAimDirection(Math.PI / 2, 0);
    expect([left.x, left.y, left.z]).toEqual([
      expect.closeTo(-1, 6),
      expect.closeTo(0, 6),
      expect.closeTo(0, 6),
    ]);
    const diag = computeAimDirection(Math.PI / 4, Math.PI / 6);
    expect(Math.hypot(diag.x, diag.y, diag.z)).toBeCloseTo(1, 6);
    expect(diag.x).toBeCloseTo(-Math.SQRT1_2 * Math.cos(Math.PI / 6), 6);
    expect(diag.y).toBeCloseTo(0.5, 6);
    expect(diag.z).toBeCloseTo(-Math.SQRT1_2 * Math.cos(Math.PI / 6), 6);
  });
});
