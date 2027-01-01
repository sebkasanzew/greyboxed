import {
  Ball,
  type Collider,
  QueryFilterFlags,
  Ray,
  type RigidBody,
  type World,
} from "@dimforge/rapier3d-deterministic-compat";
import {
  type EntityId,
  IDENTITY_QUAT,
  type Meters,
  meters,
  type Vec3Meters,
  vec3Meters,
} from "@greyboxed/contracts";

export interface DynamicRayHit {
  readonly entityId: EntityId;
  readonly distanceMeters: Meters;
  readonly hitPoint: Vec3Meters;
}

const MIN_RAY_DIRECTION_LENGTH = 1e-6;

export function castFootGroundColliderHandle(
  world: World,
  record: { readonly body: RigidBody; readonly collider: Collider },
  footOffsetY: number,
  footRadius: number,
  maxCastDistance: number,
): number | null {
  const pos = record.body.translation();
  const hit = world.castShape(
    { x: pos.x, y: pos.y - footOffsetY, z: pos.z },
    IDENTITY_QUAT,
    { x: 0, y: -1, z: 0 },
    new Ball(footRadius),
    0,
    maxCastDistance,
    true,
    QueryFilterFlags.EXCLUDE_SENSORS,
    undefined,
    record.collider,
    record.body,
  );
  return hit === null ? null : hit.collider.handle;
}

export function castGroundEntityInWorld(
  world: World,
  colliderOwners: ReadonlyMap<number, EntityId>,
  record: { readonly body: RigidBody; readonly collider: Collider },
  footOffsetY: number,
  footRadius: number,
  maxCastDistance: number,
): EntityId | undefined {
  const handle = castFootGroundColliderHandle(
    world,
    record,
    footOffsetY,
    footRadius,
    maxCastDistance,
  );
  return handle === null ? undefined : colliderOwners.get(handle);
}

export function castDynamicRayInWorld(
  world: World,
  dynamicColliderOwners: ReadonlyMap<number, EntityId>,
  origin: Vec3Meters,
  direction: { x: number; y: number; z: number },
  maxDistance: Meters,
  excluded: { readonly body: RigidBody; readonly collider: Collider },
): DynamicRayHit | null {
  const length = Math.hypot(direction.x, direction.y, direction.z);
  if (!Number.isFinite(length) || length < MIN_RAY_DIRECTION_LENGTH) {
    return null;
  }
  const unitDir = {
    x: direction.x / length,
    y: direction.y / length,
    z: direction.z / length,
  };
  const hit = world.castRay(
    new Ray(origin, unitDir),
    maxDistance,
    true,
    QueryFilterFlags.EXCLUDE_SENSORS,
    undefined,
    excluded.collider,
    excluded.body,
  );
  if (hit === null) {
    return null;
  }
  const owner = dynamicColliderOwners.get(hit.collider.handle);
  if (owner === undefined) {
    return null;
  }
  const toi = hit.timeOfImpact;
  return {
    entityId: owner,
    distanceMeters: meters(toi),
    hitPoint: vec3Meters(
      origin.x + unitDir.x * toi,
      origin.y + unitDir.y * toi,
      origin.z + unitDir.z * toi,
    ),
  };
}
