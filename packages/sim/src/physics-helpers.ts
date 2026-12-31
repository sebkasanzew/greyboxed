import {
  type Collider,
  ColliderDesc,
  type EventQueue,
  type RigidBody,
  RigidBodyDesc,
  World,
} from "@dimforge/rapier3d-deterministic-compat";
import type {
  ColliderShapeSpec,
  EntityId,
  Quat,
  Seconds,
  Vec3Meters,
  Vec3MetersPerSecond,
} from "@greyboxed/contracts";

type PhysicsMotion = "fixed" | "dynamic" | "kinematic";

export interface PhysicsBodyConfig {
  readonly id: EntityId;
  readonly motion: PhysicsMotion;
  readonly position: Vec3Meters;
  readonly rotation?: Quat;
  readonly collider: ColliderShapeSpec;
  readonly lockRotations?: boolean;
  readonly frictionless?: boolean;
}

export interface SensorBodyConfig {
  readonly id: EntityId;
  readonly position: Vec3Meters;
  readonly rotation?: Quat;
  readonly collider: ColliderShapeSpec;
}

export interface PhysicsBodyReadout {
  readonly position: Vec3Meters;
  readonly velocity: Vec3MetersPerSecond;
  readonly rotation: Quat;
}

export interface BodyRecord {
  readonly body: RigidBody;
  readonly collider: Collider;
}

interface CollisionContactPair {
  readonly entityA: EntityId;
  readonly entityB: EntityId;
}

export interface SensorOverlapEvent {
  readonly triggerId: EntityId;
  readonly entityId: EntityId;
  readonly entered: boolean;
}

export interface PhysicsStepResult {
  readonly collisions: readonly CollisionContactPair[];
  readonly sensorEvents: readonly SensorOverlapEvent[];
}

export function createRapierWorld(gravityY: number, timestep: Seconds): World {
  const world = new World({ x: 0, y: gravityY, z: 0 });
  world.integrationParameters.dt = timestep;
  return world;
}

export function createBodyDesc(motion: PhysicsMotion): RigidBodyDesc {
  if (motion === "fixed") {
    return RigidBodyDesc.fixed();
  }
  if (motion === "kinematic") {
    return RigidBodyDesc.kinematicPositionBased();
  }
  return RigidBodyDesc.dynamic();
}

export function buildColliderDesc(shape: ColliderShapeSpec): ColliderDesc {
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

function compareIds(a: EntityId, b: EntityId): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function compareCollisionPairs(a: CollisionContactPair, b: CollisionContactPair): number {
  return compareIds(a.entityA, b.entityA) || compareIds(a.entityB, b.entityB);
}

function compareSensorEvents(a: SensorOverlapEvent, b: SensorOverlapEvent): number {
  const byTrigger = compareIds(a.triggerId, b.triggerId);
  if (byTrigger !== 0) {
    return byTrigger;
  }
  const byEntity = compareIds(a.entityId, b.entityId);
  if (byEntity !== 0) {
    return byEntity;
  }
  return a.entered === b.entered ? 0 : a.entered ? 1 : -1;
}

function recordSensorOverlap(
  sensorEventsByKey: Map<string, SensorOverlapEvent>,
  triggerId: EntityId,
  entityId: EntityId,
  entered: boolean,
): void {
  sensorEventsByKey.set(`${triggerId}\0${entityId}\0${entered ? "1" : "0"}`, {
    triggerId,
    entityId,
    entered,
  });
}

export function drainStepEvents(
  eventQueue: EventQueue,
  dynamicColliderOwners: ReadonlyMap<number, EntityId>,
  sensorOwners: ReadonlyMap<number, EntityId>,
): PhysicsStepResult {
  const pairsByKey = new Map<string, CollisionContactPair>();
  const sensorEventsByKey = new Map<string, SensorOverlapEvent>();

  eventQueue.drainCollisionEvents((handle1, handle2, started) => {
    const sensor1 = sensorOwners.get(handle1);
    const sensor2 = sensorOwners.get(handle2);
    const dyn1 = dynamicColliderOwners.get(handle1);
    const dyn2 = dynamicColliderOwners.get(handle2);
    if (sensor1 !== undefined && dyn2 !== undefined) {
      recordSensorOverlap(sensorEventsByKey, sensor1, dyn2, started);
    } else if (sensor2 !== undefined && dyn1 !== undefined) {
      recordSensorOverlap(sensorEventsByKey, sensor2, dyn1, started);
    } else if (started && dyn1 !== undefined && dyn2 !== undefined) {
      const [entityA, entityB] = dyn1 < dyn2 ? [dyn1, dyn2] : [dyn2, dyn1];
      pairsByKey.set(`${entityA}\0${entityB}`, { entityA, entityB });
    }
  });

  return {
    collisions: Array.from(pairsByKey.values()).toSorted(compareCollisionPairs),
    sensorEvents: Array.from(sensorEventsByKey.values()).toSorted(compareSensorEvents),
  };
}
