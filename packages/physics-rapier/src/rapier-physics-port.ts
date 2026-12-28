import {
  CoefficientCombineRule,
  ColliderDesc,
  Ray,
  type RigidBody,
  RigidBodyDesc,
  World,
} from "@dimforge/rapier3d-deterministic-compat";
import {
  type CreatePhysicsPort,
  type EntityId,
  type Meters,
  type PhysicsBodySpec,
  type PhysicsBodyState,
  type PhysicsPort,
  type PhysicsWorldOptions,
  type Vec3MetersPerSecond,
  vec3Meters,
  vec3MetersPerSecond,
} from "@greyboxed/contracts";
import { initRapier, RAPIER_ADAPTER_IDENTITY } from "./rapier-runtime";

function createRapierWorld(options: PhysicsWorldOptions): World {
  const world = new World({ x: 0, y: options.gravityY, z: 0 });
  world.integrationParameters.dt = options.timestep;
  return world;
}

function attachBody(world: World, spec: PhysicsBodySpec): RigidBody {
  const baseDesc = spec.motion === "fixed" ? RigidBodyDesc.fixed() : RigidBodyDesc.dynamic();
  baseDesc.setTranslation(spec.position.x, spec.position.y, spec.position.z);
  if (spec.lockRotations === true) {
    baseDesc.lockRotations();
  }

  const body = world.createRigidBody(baseDesc);
  const colliderDesc = ColliderDesc.cuboid(
    spec.halfExtents.x,
    spec.halfExtents.y,
    spec.halfExtents.z,
  ).setRestitution(0);

  if (spec.frictionless === true) {
    colliderDesc.setFriction(0).setFrictionCombineRule(CoefficientCombineRule.Min);
  }

  world.createCollider(colliderDesc, body);
  return body;
}

class RapierPhysicsPort implements PhysicsPort {
  readonly adapter = RAPIER_ADAPTER_IDENTITY;
  private readonly options: PhysicsWorldOptions;
  private readonly bodies = new Map<EntityId, RigidBody>();
  private world: World;

  constructor(options: PhysicsWorldOptions) {
    this.options = options;
    this.world = createRapierWorld(options);
  }

  spawnBody(spec: PhysicsBodySpec): void {
    if (this.bodies.has(spec.id)) {
      throw new Error(`Physics body already exists: ${spec.id}`);
    }
    const body = attachBody(this.world, spec);
    this.bodies.set(spec.id, body);
  }

  setLinearVelocity(id: EntityId, velocity: Vec3MetersPerSecond): void {
    const body = this.requireBody(id);
    body.setLinvel({ x: velocity.x, y: velocity.y, z: velocity.z }, true);
  }

  step(): void {
    this.world.step();
  }

  isGrounded(id: EntityId, probeDistance: Meters): boolean {
    const body = this.requireBody(id);
    const origin = body.translation();
    const ray = new Ray(origin, { x: 0, y: -1, z: 0 });
    const hit = this.world.castRay(ray, probeDistance, true, undefined, undefined, undefined, body);
    return hit !== null;
  }

  readBody(id: EntityId): PhysicsBodyState {
    const body = this.requireBody(id);
    const pos = body.translation();
    const vel = body.linvel();
    const rot = body.rotation();
    return {
      position: vec3Meters(pos.x, pos.y, pos.z),
      velocity: vec3MetersPerSecond(vel.x, vel.y, vel.z),
      rotation: { x: rot.x, y: rot.y, z: rot.z, w: rot.w },
    };
  }

  reset(): void {
    this.world.free();
    this.bodies.clear();
    this.world = createRapierWorld(this.options);
  }

  dispose(): void {
    this.bodies.clear();
    this.world.free();
  }

  private requireBody(id: EntityId): RigidBody {
    const body = this.bodies.get(id);
    if (body === undefined) {
      throw new Error(`Unknown physics body: ${id}`);
    }
    return body;
  }
}

export const createRapierPhysics: CreatePhysicsPort = async (options) => {
  await initRapier();
  return new RapierPhysicsPort(options);
};
