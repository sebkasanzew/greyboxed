import type { Collider, RigidBody } from "@dimforge/rapier3d-deterministic-compat";
import { World } from "@dimforge/rapier3d-deterministic-compat";
import type { CheckpointFixedBodyEntry, EntityId } from "@greyboxed/contracts";
import { CheckpointMismatchError } from "./checkpoint";

export type PhysicsMotion = "fixed" | "dynamic" | "kinematic";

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
  readonly colliderOwners: Map<number, EntityId>;
  readonly dynamicColliderOwners: Map<number, EntityId>;
  readonly sensorOwners: Map<number, EntityId>;
} {
  const restoredWorld: World | null | undefined = World.restoreSnapshot(bytes);
  if (!restoredWorld) {
    throw new CheckpointMismatchError("Failed to restore Rapier snapshot: corrupt binary data");
  }

  const nextBodies = new Map<EntityId, BodyRecord>();
  const nextColliderOwners = new Map<number, EntityId>();
  const nextDynamicOwners = new Map<number, EntityId>();
  const nextSensorOwners = new Map<number, EntityId>();

  const rebind = (id: EntityId, handles: PhysicsHandlePair, bucket: "fixed" | "dynamic"): void => {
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
        `Checkpoint handle mismatch for ${bucket} entity "${id}" (body=${String(handles.bodyHandle)}, collider=${String(handles.colliderHandle)})`,
      );
    }
    const motion: PhysicsMotion =
      bucket === "fixed" ? "fixed" : body.isKinematic() ? "kinematic" : "dynamic";
    nextBodies.set(id, { body, collider, motion });
    if (collider.isSensor()) {
      nextSensorOwners.set(collider.handle, id);
    } else {
      nextColliderOwners.set(collider.handle, id);
      if (motion === "dynamic") {
        nextDynamicOwners.set(collider.handle, id);
      }
    }
  };

  for (const entry of fixedHandles) {
    rebind(entry.id, entry, "fixed");
  }
  for (const [id, handles] of dynamicHandles) {
    rebind(id, handles, "dynamic");
  }

  return {
    world: restoredWorld,
    bodies: nextBodies,
    colliderOwners: nextColliderOwners,
    dynamicColliderOwners: nextDynamicOwners,
    sensorOwners: nextSensorOwners,
  };
}
