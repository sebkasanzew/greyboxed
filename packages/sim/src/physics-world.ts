import {
  ActiveEvents,
  Ball,
  CoefficientCombineRule,
  EventQueue,
  QueryFilterFlags,
  RigidBodyDesc,
  type World,
} from "@dimforge/rapier3d-deterministic-compat";
import {
  type CheckpointFixedBodyEntry,
  type EntityId,
  IDENTITY_QUAT,
  type Quat,
  type Seconds,
  type Vec3Meters,
  type Vec3MetersPerSecond,
  vec3Meters,
  vec3MetersPerSecond,
} from "@greyboxed/contracts";
import {
  buildColliderDesc,
  createBodyDesc,
  createRapierWorld,
  drainStepEvents,
  type PhysicsBodyConfig,
  type PhysicsBodyReadout,
  type PhysicsStepResult,
  type SensorBodyConfig,
} from "./physics-helpers";
import {
  type BodyRecord,
  collectPhysicsHandles,
  type PhysicsHandlePair,
  type PhysicsSnapshotData,
  restoreBodiesFromSnapshot,
} from "./physics-snapshot";

export class DeterministicPhysicsWorld {
  private readonly gravityY: number;
  private readonly timestep: Seconds;
  private bodies = new Map<EntityId, BodyRecord>();
  private colliderOwners = new Map<number, EntityId>();
  private dynamicColliderOwners = new Map<number, EntityId>();
  private sensorOwners = new Map<number, EntityId>();
  private world: World;
  private eventQueue: EventQueue;

  constructor(gravityY: number, timestep: Seconds) {
    this.gravityY = gravityY;
    this.timestep = timestep;
    this.world = createRapierWorld(gravityY, timestep);
    this.eventQueue = new EventQueue(true);
  }

  spawnBody(spec: PhysicsBodyConfig): void {
    this.assertNewBody(spec.id);
    const bodyDesc = createBodyDesc(spec.motion).setTranslation(
      spec.position.x,
      spec.position.y,
      spec.position.z,
    );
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
    } else if (spec.motion === "kinematic") {
      colliderDesc.setFriction(1);
    }
    if (spec.motion === "dynamic") {
      colliderDesc.setActiveEvents(ActiveEvents.COLLISION_EVENTS);
    }
    const collider = this.world.createCollider(colliderDesc, body);
    this.bodies.set(spec.id, { body, collider, motion: spec.motion });
    this.colliderOwners.set(collider.handle, spec.id);
    if (spec.motion === "dynamic") {
      this.dynamicColliderOwners.set(collider.handle, spec.id);
    }
  }

  spawnSensor(spec: SensorBodyConfig): void {
    this.assertNewBody(spec.id);
    const bodyDesc = RigidBodyDesc.fixed().setTranslation(
      spec.position.x,
      spec.position.y,
      spec.position.z,
    );
    if (spec.rotation !== undefined) {
      bodyDesc.setRotation(spec.rotation);
    }
    const body = this.world.createRigidBody(bodyDesc);
    const collider = this.world.createCollider(
      buildColliderDesc(spec.collider)
        .setSensor(true)
        .setActiveEvents(ActiveEvents.COLLISION_EVENTS),
      body,
    );
    this.bodies.set(spec.id, { body, collider, motion: "fixed" });
    this.sensorOwners.set(collider.handle, spec.id);
  }

  removeBody(id: EntityId): boolean {
    const record = this.bodies.get(id);
    if (record === undefined) {
      return false;
    }
    this.colliderOwners.delete(record.collider.handle);
    this.dynamicColliderOwners.delete(record.collider.handle);
    this.sensorOwners.delete(record.collider.handle);
    this.bodies.delete(id);
    this.world.removeRigidBody(record.body);
    return true;
  }

  setLinearVelocity(id: EntityId, velocity: Vec3MetersPerSecond): void {
    this.requireBody(id).body.setLinvel({ x: velocity.x, y: velocity.y, z: velocity.z }, true);
  }

  setNextKinematicTranslation(id: EntityId, position: Vec3Meters): void {
    this.requireBody(id).body.setNextKinematicTranslation({
      x: position.x,
      y: position.y,
      z: position.z,
    });
  }

  setTranslationAndZeroVelocity(id: EntityId, position: Vec3Meters): void {
    const { body } = this.requireBody(id);
    body.setTranslation({ x: position.x, y: position.y, z: position.z }, true);
    body.setLinvel({ x: 0, y: 0, z: 0 }, true);
  }

  setRotation(id: EntityId, rotation: Quat): void {
    this.requireBody(id).body.setRotation(rotation, true);
  }

  findGroundEntity(
    id: EntityId,
    footOffsetY: number,
    footRadius: number,
    maxCastDistance: number,
  ): EntityId | undefined {
    const { body, collider } = this.requireBody(id);
    const pos = body.translation();
    const hit = this.world.castShape(
      { x: pos.x, y: pos.y - footOffsetY, z: pos.z },
      IDENTITY_QUAT,
      { x: 0, y: -1, z: 0 },
      new Ball(footRadius),
      0,
      maxCastDistance,
      true,
      QueryFilterFlags.EXCLUDE_SENSORS,
      undefined,
      collider,
      body,
    );
    return hit === null ? undefined : this.colliderOwners.get(hit.collider.handle);
  }

  isFootGrounded(
    id: EntityId,
    footOffsetY: number,
    footRadius: number,
    maxCastDistance: number,
  ): boolean {
    return this.findGroundEntity(id, footOffsetY, footRadius, maxCastDistance) !== undefined;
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

  step(): PhysicsStepResult {
    this.world.step(this.eventQueue);
    return drainStepEvents(this.eventQueue, this.dynamicColliderOwners, this.sensorOwners);
  }

  takePhysicsSnapshot(): PhysicsSnapshotData {
    return {
      bytes: this.world.takeSnapshot(),
      ...collectPhysicsHandles(this.bodies),
    };
  }

  restorePhysicsSnapshot(
    bytes: Uint8Array,
    fixedHandles: readonly CheckpointFixedBodyEntry[],
    dynamicHandles: ReadonlyMap<EntityId, PhysicsHandlePair>,
  ): void {
    const restored = restoreBodiesFromSnapshot(bytes, fixedHandles, dynamicHandles);
    this.eventQueue.free();
    this.world.free();
    this.world = restored.world;
    this.eventQueue = new EventQueue(true);
    this.bodies = restored.bodies;
    this.colliderOwners = restored.colliderOwners;
    this.dynamicColliderOwners = restored.dynamicColliderOwners;
    this.sensorOwners = restored.sensorOwners;
  }

  reset(): void {
    this.clearOwnerMaps();
    this.eventQueue.free();
    this.world.free();
    this.world = createRapierWorld(this.gravityY, this.timestep);
    this.eventQueue = new EventQueue(true);
  }

  dispose(): void {
    this.clearOwnerMaps();
    this.eventQueue.free();
    this.world.free();
  }

  private clearOwnerMaps(): void {
    this.colliderOwners.clear();
    this.dynamicColliderOwners.clear();
    this.sensorOwners.clear();
    this.bodies.clear();
  }

  private assertNewBody(id: EntityId): void {
    if (this.bodies.has(id)) {
      throw new Error(`Physics body already exists: ${id}`);
    }
  }

  private requireBody(id: EntityId): BodyRecord {
    const record = this.bodies.get(id);
    if (record === undefined) {
      throw new Error(`Unknown physics body: ${id}`);
    }
    return record;
  }
}
