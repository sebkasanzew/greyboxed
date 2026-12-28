import {
  ActiveEvents,
  Ball,
  CoefficientCombineRule,
  type Collider,
  ColliderDesc,
  EventQueue,
  type RigidBody,
  RigidBodyDesc,
  World,
} from "@dimforge/rapier3d-deterministic-compat";
import {
  type ColliderShapeSpec,
  type EntityId,
  IDENTITY_QUAT,
  type Quat,
  type Seconds,
  type Vec3Meters,
  type Vec3MetersPerSecond,
  vec3Meters,
  vec3MetersPerSecond,
} from "@greyboxed/contracts";

type PhysicsMotion = "fixed" | "dynamic";

interface PhysicsBodyConfig {
  readonly id: EntityId;
  readonly motion: PhysicsMotion;
  readonly position: Vec3Meters;
  readonly rotation?: Quat;
  readonly collider: ColliderShapeSpec;
  readonly lockRotations?: boolean;
  readonly frictionless?: boolean;
}

interface PhysicsBodyReadout {
  readonly position: Vec3Meters;
  readonly velocity: Vec3MetersPerSecond;
  readonly rotation: Quat;
}

interface CollisionContactPair {
  readonly entityA: EntityId;
  readonly entityB: EntityId;
}

interface BodyRecord {
  readonly body: RigidBody;
  readonly collider: Collider;
}

function buildColliderDesc(shape: ColliderShapeSpec): ColliderDesc {
  if (shape.shape === "box") {
    return ColliderDesc.cuboid(shape.halfExtents.x, shape.halfExtents.y, shape.halfExtents.z);
  }
  if (shape.shape === "sphere") {
    return ColliderDesc.ball(shape.radius);
  }
  if (shape.shape === "capsule") {
    return ColliderDesc.capsule(shape.halfHeight, shape.radius);
  }
  return ColliderDesc.trimesh(Float32Array.from(shape.vertices), Uint32Array.from(shape.indices));
}

function createRapierWorld(gravityY: number, timestep: Seconds): World {
  const world = new World({ x: 0, y: gravityY, z: 0 });
  world.integrationParameters.dt = timestep;
  return world;
}

export class DeterministicPhysicsWorld {
  private readonly gravityY: number;
  private readonly timestep: Seconds;
  private readonly bodies = new Map<EntityId, BodyRecord>();
  private readonly dynamicColliderOwners = new Map<number, EntityId>();
  private world: World;
  private eventQueue: EventQueue;

  constructor(gravityY: number, timestep: Seconds) {
    this.gravityY = gravityY;
    this.timestep = timestep;
    this.world = createRapierWorld(gravityY, timestep);
    this.eventQueue = new EventQueue(true);
  }

  spawnBody(spec: PhysicsBodyConfig): void {
    if (this.bodies.has(spec.id)) {
      throw new Error(`Physics body already exists: ${spec.id}`);
    }
    const bodyDesc = spec.motion === "fixed" ? RigidBodyDesc.fixed() : RigidBodyDesc.dynamic();
    bodyDesc.setTranslation(spec.position.x, spec.position.y, spec.position.z);
    if (spec.rotation !== undefined) {
      bodyDesc.setRotation(spec.rotation);
    }
    if (spec.lockRotations === true) {
      bodyDesc.lockRotations();
    }

    const body = this.world.createRigidBody(bodyDesc);
    const colliderDesc = buildColliderDesc(spec.collider).setRestitution(0);
    if (spec.frictionless === true) {
      colliderDesc.setFriction(0).setFrictionCombineRule(CoefficientCombineRule.Min);
    }
    if (spec.motion === "dynamic") {
      colliderDesc.setActiveEvents(ActiveEvents.COLLISION_EVENTS);
    }

    const collider = this.world.createCollider(colliderDesc, body);
    this.bodies.set(spec.id, { body, collider });
    if (spec.motion === "dynamic") {
      this.dynamicColliderOwners.set(collider.handle, spec.id);
    }
  }

  removeBody(id: EntityId): boolean {
    const record = this.bodies.get(id);
    if (record === undefined) {
      return false;
    }
    this.dynamicColliderOwners.delete(record.collider.handle);
    this.bodies.delete(id);
    this.world.removeRigidBody(record.body);
    return true;
  }

  setLinearVelocity(id: EntityId, velocity: Vec3MetersPerSecond): void {
    const { body } = this.requireBody(id);
    body.setLinvel({ x: velocity.x, y: velocity.y, z: velocity.z }, true);
  }

  setRotation(id: EntityId, rotation: Quat): void {
    const { body } = this.requireBody(id);
    body.setRotation(rotation, true);
  }

  isFootGrounded(
    id: EntityId,
    footOffsetY: number,
    footRadius: number,
    maxCastDistance: number,
  ): boolean {
    const { body, collider } = this.requireBody(id);
    const pos = body.translation();
    const probeOrigin = { x: pos.x, y: pos.y - footOffsetY, z: pos.z };
    const hit = this.world.castShape(
      probeOrigin,
      IDENTITY_QUAT,
      { x: 0, y: -1, z: 0 },
      new Ball(footRadius),
      0,
      maxCastDistance,
      true,
      undefined,
      undefined,
      collider,
      body,
    );
    return hit !== null;
  }

  readBody(id: EntityId): PhysicsBodyReadout {
    const { body } = this.requireBody(id);
    const pos = body.translation();
    const vel = body.linvel();
    const rot = body.rotation();
    return {
      position: vec3Meters(pos.x, pos.y, pos.z),
      velocity: vec3MetersPerSecond(vel.x, vel.y, vel.z),
      rotation: { x: rot.x, y: rot.y, z: rot.z, w: rot.w },
    };
  }

  step(): readonly CollisionContactPair[] {
    this.world.step(this.eventQueue);
    const pairsByKey = new Map<string, CollisionContactPair>();

    this.eventQueue.drainCollisionEvents((handle1, handle2, started) => {
      if (!started) {
        return;
      }
      const owner1 = this.dynamicColliderOwners.get(handle1);
      const owner2 = this.dynamicColliderOwners.get(handle2);
      if (owner1 === undefined || owner2 === undefined) {
        return;
      }
      const [entityA, entityB] = owner1 < owner2 ? [owner1, owner2] : [owner2, owner1];
      pairsByKey.set(`${entityA}\0${entityB}`, { entityA, entityB });
    });

    return Array.from(pairsByKey.keys())
      .toSorted()
      .flatMap((key) => {
        const pair = pairsByKey.get(key);
        return pair !== undefined ? [pair] : [];
      });
  }

  reset(): void {
    this.dynamicColliderOwners.clear();
    this.bodies.clear();
    this.eventQueue.free();
    this.world.free();
    this.world = createRapierWorld(this.gravityY, this.timestep);
    this.eventQueue = new EventQueue(true);
  }

  dispose(): void {
    this.dynamicColliderOwners.clear();
    this.bodies.clear();
    this.eventQueue.free();
    this.world.free();
  }

  private requireBody(id: EntityId): BodyRecord {
    const record = this.bodies.get(id);
    if (record === undefined) {
      throw new Error(`Unknown physics body: ${id}`);
    }
    return record;
  }
}
