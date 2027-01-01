import {
  entityId,
  GROUND_ENTITY_ID,
  GROUND_THICKNESS,
  IDENTITY_QUAT,
  type LevelPropSpawn,
  type StaticLevelObject,
  vec3Meters,
} from "@greyboxed/contracts";

export function makeStaticBox(
  id: string,
  position: { readonly x: number; readonly y: number; readonly z: number },
  halfExtents: { readonly x: number; readonly y: number; readonly z: number },
  colorHex: number,
): StaticLevelObject {
  const extents = vec3Meters(halfExtents.x, halfExtents.y, halfExtents.z);
  return {
    id: entityId(id),
    position: vec3Meters(position.x, position.y, position.z),
    rotation: IDENTITY_QUAT,
    collider: { shape: "box", halfExtents: extents },
    visual: { shape: "box", halfExtents: extents, colorHex },
  };
}

export function makePropBox(
  id: string,
  position: { readonly x: number; readonly y: number; readonly z: number },
  halfExtent: number,
  colorHex: number,
  randomXz?: {
    readonly minX: number;
    readonly maxX: number;
    readonly minZ: number;
    readonly maxZ: number;
  },
): LevelPropSpawn {
  const halfExtents = vec3Meters(halfExtent, halfExtent, halfExtent);
  return {
    id: entityId(id),
    position: vec3Meters(position.x, position.y, position.z),
    ...(randomXz !== undefined ? { randomXz } : {}),
    collider: { shape: "box", halfExtents },
    visual: { shape: "box", halfExtents, colorHex },
  };
}

export function makeGroundFloor(halfExtent: number, colorHex: number): StaticLevelObject {
  return makeStaticBox(
    GROUND_ENTITY_ID,
    { x: 0, y: -(GROUND_THICKNESS / 2), z: 0 },
    { x: halfExtent, y: GROUND_THICKNESS / 2, z: halfExtent },
    colorHex,
  );
}
