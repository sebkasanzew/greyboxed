declare const metersBrand: unique symbol;
declare const secondsBrand: unique symbol;
declare const radiansBrand: unique symbol;
declare const metersPerSecondBrand: unique symbol;
declare const tickBrand: unique symbol;
declare const entityIdBrand: unique symbol;
declare const seedBrand: unique symbol;

export type Meters = number & { readonly [metersBrand]: true };
export type Seconds = number & { readonly [secondsBrand]: true };
export type Radians = number & { readonly [radiansBrand]: true };
export type MetersPerSecond = number & { readonly [metersPerSecondBrand]: true };
export type Tick = number & { readonly [tickBrand]: true };
export type EntityId = string & { readonly [entityIdBrand]: true };
export type Seed = number & { readonly [seedBrand]: true };

export interface Vec3Meters {
  readonly x: Meters;
  readonly y: Meters;
  readonly z: Meters;
}

export interface Vec3MetersPerSecond {
  readonly x: MetersPerSecond;
  readonly y: MetersPerSecond;
  readonly z: MetersPerSecond;
}

export interface Quat {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly w: number;
}

function assertFinite(value: number, label: string): number {
  if (!Number.isFinite(value)) {
    throw new RangeError(`${label} must be a finite number, received ${String(value)}`);
  }
  return value;
}

/** Validates that `value` is finite and brands it as {@link Meters}. */
export function meters(value: number): Meters {
  return assertFinite(value, "Meters") as Meters;
}

/** Validates that `value` is finite and brands it as {@link Seconds}. */
export function seconds(value: number): Seconds {
  return assertFinite(value, "Seconds") as Seconds;
}

/** Validates that `value` is finite and brands it as {@link Radians}. */
export function radians(value: number): Radians {
  return assertFinite(value, "Radians") as Radians;
}

/** Validates that `value` is finite and brands it as {@link MetersPerSecond}. */
export function metersPerSecond(value: number): MetersPerSecond {
  return assertFinite(value, "MetersPerSecond") as MetersPerSecond;
}

/** Validates that `value` is a non-negative safe integer and brands it as {@link Tick}. */
export function tick(value: number): Tick {
  if (!Number.isInteger(value) || value < 0 || !Number.isSafeInteger(value)) {
    throw new RangeError(`Tick must be a non-negative safe integer, received ${String(value)}`);
  }
  return value as Tick;
}

/** Trims `value`, asserts it is non-empty, and brands it as {@link EntityId}. */
export function entityId(value: string): EntityId {
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    throw new RangeError("EntityId must be a non-empty string");
  }
  return trimmed as EntityId;
}

/** Validates that `value` is a uint32 integer and brands it as {@link Seed}. */
export function seed(value: number): Seed {
  if (!Number.isInteger(value) || value < 0 || value > 0xffff_ffff) {
    throw new RangeError(`Seed must be a uint32 integer, received ${String(value)}`);
  }
  return value as Seed;
}

/** Constructs a branded {@link Vec3Meters} from plain numeric coordinates. */
export function vec3Meters(x: number, y: number, z: number): Vec3Meters {
  return { x: meters(x), y: meters(y), z: meters(z) };
}

/** Constructs a branded {@link Vec3MetersPerSecond} from plain numeric components. */
export function vec3MetersPerSecond(x: number, y: number, z: number): Vec3MetersPerSecond {
  return {
    x: metersPerSecond(x),
    y: metersPerSecond(y),
    z: metersPerSecond(z),
  };
}

/** Converts a Y-axis yaw angle in radians into a unit {@link Quat}. */
export function yawToQuat(yaw: Radians): Quat {
  const half = yaw * 0.5;
  return {
    x: 0,
    y: Math.sin(half),
    z: 0,
    w: Math.cos(half),
  };
}

export const IDENTITY_QUAT: Quat = { x: 0, y: 0, z: 0, w: 1 };
