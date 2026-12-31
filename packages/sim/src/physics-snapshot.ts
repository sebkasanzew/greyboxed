import {
  type Collider,
  ColliderDesc,
  type RigidBody,
  World,
} from "@dimforge/rapier3d-deterministic-compat";
import type {
  CheckpointFixedBodyEntry,
  ColliderShapeSpec,
  EntityId,
  Seconds,
} from "@greyboxed/contracts";
import { CheckpointMismatchError } from "./checkpoint";

export type PhysicsMotion = "fixed" | "dynamic";

export interface BodyRecord {
  readonly body: RigidBody;
  readonly collider: Collider;
  readonly motion: PhysicsMotion;
}

export interface PhysicsHandlePair {
  readonly bodyHandle: number;
  readonly colliderHandle: number;
}

export interface PhysicsSnapshotData {
  readonly bytes: Uint8Array;
  readonly fixedHandles: CheckpointFixedBodyEntry[];
  readonly dynamicHandles: Map<EntityId, PhysicsHandlePair>;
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

export function createRapierWorld(gravityY: number, timestep: Seconds): World {
  const world = new World({ x: 0, y: gravityY, z: 0 });
  world.integrationParameters.dt = timestep;
  return world;
}

export function collectPhysicsHandles(bodies: ReadonlyMap<EntityId, BodyRecord>): {
  readonly fixedHandles: CheckpointFixedBodyEntry[];
  readonly dynamicHandles: Map<EntityId, PhysicsHandlePair>;
} {
  const fixedHandles: CheckpointFixedBodyEntry[] = [];
  const dynamicHandles = new Map<EntityId, PhysicsHandlePair>();
  for (const [id, record] of bodies) {
    const handles: PhysicsHandlePair = {
      bodyHandle: record.body.handle,
      colliderHandle: record.collider.handle,
    };
    if (record.motion === "fixed") {
      fixedHandles.push({ id, ...handles });
    } else {
      dynamicHandles.set(id, handles);
    }
  }
  return { fixedHandles, dynamicHandles };
}

export function restoreBodiesFromSnapshot(
  bytes: Uint8Array,
  fixedHandles: readonly CheckpointFixedBodyEntry[],
  dynamicHandles: ReadonlyMap<EntityId, PhysicsHandlePair>,
): {
  readonly world: World;
  readonly bodies: Map<EntityId, BodyRecord>;
  readonly dynamicColliderOwners: Map<number, EntityId>;
} {
  let restoredWorld: World | null | undefined;
  try {
    restoredWorld = World.restoreSnapshot(bytes);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new CheckpointMismatchError(`Failed to restore Rapier snapshot: ${reason}`);
  }
  if (!restoredWorld) {
    throw new CheckpointMismatchError("Failed to restore Rapier snapshot: corrupt binary data");
  }

  const nextBodies = new Map<EntityId, BodyRecord>();
  const nextDynamicOwners = new Map<number, EntityId>();

  const rebind = (id: EntityId, handles: PhysicsHandlePair, motion: PhysicsMotion): void => {
    const body = restoredWorld.bodies.get(handles.bodyHandle);
    const collider = restoredWorld.colliders.get(handles.colliderHandle);
    if (
      !body ||
      !collider ||
      body.handle !== handles.bodyHandle ||
      collider.handle !== handles.colliderHandle
    ) {
      restoredWorld.free();
      throw new CheckpointMismatchError(
        `Checkpoint handle mismatch for ${motion} entity "${id}" (body=${String(handles.bodyHandle)}, collider=${String(handles.colliderHandle)})`,
      );
    }
    nextBodies.set(id, { body, collider, motion });
    if (motion === "dynamic") {
      nextDynamicOwners.set(collider.handle, id);
    }
  };

  for (const entry of fixedHandles) {
    rebind(entry.id, entry, "fixed");
  }
  for (const [id, handles] of dynamicHandles) {
    rebind(id, handles, "dynamic");
  }

  return { world: restoredWorld, bodies: nextBodies, dynamicColliderOwners: nextDynamicOwners };
}
