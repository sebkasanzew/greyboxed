import {
  type CreatePhysicsPort,
  type EntityId,
  IDENTITY_QUAT,
  type Meters,
  type PhysicsBodySpec,
  type PhysicsBodyState,
  type PhysicsPort,
  type PhysicsWorldOptions,
  type Vec3MetersPerSecond,
  vec3Meters,
  vec3MetersPerSecond,
} from "@greyboxed/contracts";

export const FAKE_ADAPTER = { id: "fake-physics", version: "1.0.0" };

interface FakePhysicsHarness {
  readonly create: CreatePhysicsPort;
  readonly spawned: PhysicsBodySpec[];
  readonly optionsLog: PhysicsWorldOptions[];
  resets: number;
  disposals: number;
  setVelocity(id: EntityId, vy: number): void;
}

function stepBody(
  spec: PhysicsBodySpec,
  state: PhysicsBodyState,
  options: PhysicsWorldOptions,
): PhysicsBodyState {
  if (spec.motion === "fixed") {
    return state;
  }
  const dt = options.timestep;
  const vy = state.velocity.y + options.gravityY * dt;
  const nx = state.position.x + state.velocity.x * dt;
  const ny = Math.max(spec.halfExtents.y, state.position.y + vy * dt);
  const nz = state.position.z + state.velocity.z * dt;
  const settledVy = ny === spec.halfExtents.y && vy < 0 ? 0 : vy;
  return {
    position: vec3Meters(nx, ny, nz),
    velocity: vec3MetersPerSecond(state.velocity.x, settledVy, state.velocity.z),
    rotation: IDENTITY_QUAT,
  };
}

export function createFakePhysicsHarness(): FakePhysicsHarness {
  const bodies = new Map<EntityId, { spec: PhysicsBodySpec; state: PhysicsBodyState }>();
  const harness: FakePhysicsHarness = {
    spawned: [],
    optionsLog: [],
    resets: 0,
    disposals: 0,
    setVelocity(id, vy) {
      const entry = bodies.get(id);
      if (entry !== undefined) {
        entry.state = {
          ...entry.state,
          velocity: vec3MetersPerSecond(entry.state.velocity.x, vy, entry.state.velocity.z),
        };
      }
    },
    create: async (options) => {
      harness.optionsLog.push(options);
      const port: PhysicsPort = {
        adapter: FAKE_ADAPTER,
        spawnBody(spec) {
          harness.spawned.push(spec);
          bodies.set(spec.id, {
            spec,
            state: {
              position: spec.position,
              velocity: vec3MetersPerSecond(0, 0, 0),
              rotation: IDENTITY_QUAT,
            },
          });
        },
        setLinearVelocity(id, velocity: Vec3MetersPerSecond) {
          const entry = bodies.get(id);
          if (entry !== undefined) {
            entry.state = { ...entry.state, velocity };
          }
        },
        step() {
          for (const entry of bodies.values()) {
            entry.state = stepBody(entry.spec, entry.state, options);
          }
        },
        isGrounded(id, probeDistance: Meters) {
          const entry = bodies.get(id);
          return entry !== undefined && entry.state.position.y <= probeDistance;
        },
        readBody(id) {
          const entry = bodies.get(id);
          if (entry === undefined) {
            throw new Error(`Missing body ${id}`);
          }
          return entry.state;
        },
        reset() {
          harness.resets += 1;
          bodies.clear();
        },
        dispose() {
          harness.disposals += 1;
          bodies.clear();
        },
      };
      return port;
    },
  };
  return harness;
}
