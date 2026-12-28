import { describe, expect, it } from "vitest";
import {
  type CreatePhysicsPort,
  entityId,
  FIXED_TIMESTEP_SECONDS,
  meters,
  type PhysicsPort,
  vec3Meters,
  vec3MetersPerSecond,
} from "../src";

const GROUND_ID = entityId("contract-ground");
const BODY_ID = entityId("contract-body");
const UNKNOWN_ID = entityId("contract-unknown");

function spawnGroundAndBody(physics: PhysicsPort, groundHalfExtent: number, bodyY: number): void {
  physics.spawnBody({
    id: GROUND_ID,
    motion: "fixed",
    position: vec3Meters(0, -0.5, 0),
    halfExtents: vec3Meters(groundHalfExtent, 0.5, groundHalfExtent),
  });
  physics.spawnBody({
    id: BODY_ID,
    motion: "dynamic",
    position: vec3Meters(0, bodyY, 0),
    halfExtents: vec3Meters(0.5, 0.5, 0.5),
    lockRotations: true,
    frictionless: true,
  });
}

async function runDeterministicSequence(createPhysics: CreatePhysicsPort) {
  const physics = await createPhysics({ gravityY: -20, timestep: FIXED_TIMESTEP_SECONDS });
  try {
    spawnGroundAndBody(physics, 10, 2);
    for (let i = 0; i < 40; i += 1) {
      if (i === 15) {
        physics.setLinearVelocity(BODY_ID, vec3MetersPerSecond(4, 5, -2));
      }
      physics.step();
    }
    return physics.readBody(BODY_ID);
  } finally {
    physics.dispose();
  }
}

export function runPhysicsContract(name: string, createPhysics: CreatePhysicsPort): void {
  describe(`PhysicsPort contract: ${name}`, () => {
    it("applies gravity, prevents ground tunneling, and detects grounded state", async () => {
      const physics = await createPhysics({ gravityY: -20, timestep: FIXED_TIMESTEP_SECONDS });
      try {
        spawnGroundAndBody(physics, 10, 3);
        expect(physics.isGrounded(BODY_ID, meters(0.58))).toBe(false);

        for (let i = 0; i < 90; i += 1) {
          physics.step();
        }

        const landed = physics.readBody(BODY_ID);
        expect(landed.position.y).toBeGreaterThan(0.45);
        expect(landed.position.y).toBeLessThan(0.55);
        expect(landed.rotation).toEqual({ x: 0, y: 0, z: 0, w: 1 });
        expect(physics.isGrounded(BODY_ID, meters(0.58))).toBe(true);
      } finally {
        physics.dispose();
      }
    });

    it("applies horizontal velocity without friction drag when frictionless", async () => {
      const physics = await createPhysics({ gravityY: -20, timestep: FIXED_TIMESTEP_SECONDS });
      try {
        spawnGroundAndBody(physics, 20, 0.5);
        physics.setLinearVelocity(BODY_ID, vec3MetersPerSecond(6, 0, -3));
        for (let i = 0; i < 30; i += 1) {
          physics.step();
        }

        const moved = physics.readBody(BODY_ID);
        expect(moved.position.x).toBeGreaterThan(2.5);
        expect(moved.position.z).toBeLessThan(-1.2);
        expect(moved.velocity.x).toBeGreaterThan(5.5);
      } finally {
        physics.dispose();
      }
    });

    it("resets cleanly by clearing bodies and throws on unknown or duplicate ids", async () => {
      const physics = await createPhysics({ gravityY: -20, timestep: FIXED_TIMESTEP_SECONDS });
      try {
        physics.spawnBody({
          id: BODY_ID,
          motion: "dynamic",
          position: vec3Meters(0, 2, 0),
          halfExtents: vec3Meters(0.5, 0.5, 0.5),
        });

        expect(() =>
          physics.spawnBody({
            id: BODY_ID,
            motion: "dynamic",
            position: vec3Meters(0, 2, 0),
            halfExtents: vec3Meters(0.5, 0.5, 0.5),
          }),
        ).toThrow(/already exists/);
        expect(() => physics.readBody(UNKNOWN_ID)).toThrow(/Unknown physics body/);
        expect(() => physics.setLinearVelocity(UNKNOWN_ID, vec3MetersPerSecond(1, 0, 0))).toThrow(
          /Unknown physics body/,
        );
        expect(() => physics.isGrounded(UNKNOWN_ID, meters(0.6))).toThrow(/Unknown physics body/);

        physics.reset();
        expect(() => physics.readBody(BODY_ID)).toThrow();

        physics.spawnBody({
          id: BODY_ID,
          motion: "dynamic",
          position: vec3Meters(1, 2, 3),
          halfExtents: vec3Meters(0.5, 0.5, 0.5),
        });
        expect(physics.readBody(BODY_ID).position).toEqual(vec3Meters(1, 2, 3));
      } finally {
        physics.dispose();
      }
    });

    it("produces bit-exact results across independent runs", async () => {
      const first = await runDeterministicSequence(createPhysics);
      const second = await runDeterministicSequence(createPhysics);
      expect(first).toEqual(second);
    });
  });
}
