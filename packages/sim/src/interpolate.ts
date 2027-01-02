import {
  type EntityId,
  type EntitySnapshot,
  FIXED_TIMESTEP_SECONDS,
  IDENTITY_QUAT,
  type Quat,
  type RenderFrame,
  type Seconds,
  type SimulationEvent,
  type SnapshotPair,
  type Vec3Meters,
  type Vec3MetersPerSecond,
  vec3Meters,
  vec3MetersPerSecond,
} from "@greyboxed/contracts";

const QUAT_DOT_THRESHOLD = 0.9995;

/** Clamps interpolation factor `alpha` into `[0, 1]`, defaulting non-finite values to `1`. */
export function clampAlpha(alpha: number): number {
  if (!Number.isFinite(alpha)) {
    return 1;
  }
  if (alpha <= 0) {
    return 0;
  }
  if (alpha >= 1) {
    return 1;
  }
  return alpha;
}

/** Linearly interpolates two {@link Vec3Meters} positions by clamped factor `t`. */
export function lerpVec3Meters(from: Vec3Meters, to: Vec3Meters, t: number): Vec3Meters {
  const alpha = clampAlpha(t);
  return vec3Meters(
    from.x + (to.x - from.x) * alpha,
    from.y + (to.y - from.y) * alpha,
    from.z + (to.z - from.z) * alpha,
  );
}

/** Linearly interpolates two {@link Vec3MetersPerSecond} velocities by clamped factor `t`. */
export function lerpVec3Velocity(
  from: Vec3MetersPerSecond,
  to: Vec3MetersPerSecond,
  t: number,
): Vec3MetersPerSecond {
  const alpha = clampAlpha(t);
  return vec3MetersPerSecond(
    from.x + (to.x - from.x) * alpha,
    from.y + (to.y - from.y) * alpha,
    from.z + (to.z - from.z) * alpha,
  );
}

/** Shortest-arc spherical linear interpolation between two unit quaternions. */
export function slerpQuat(from: Quat, to: Quat, t: number): Quat {
  const alpha = clampAlpha(t);
  let targetX = to.x;
  let targetY = to.y;
  let targetZ = to.z;
  let targetW = to.w;

  let dot = from.x * targetX + from.y * targetY + from.z * targetZ + from.w * targetW;
  if (dot < 0) {
    dot = -dot;
    targetX = -targetX;
    targetY = -targetY;
    targetZ = -targetZ;
    targetW = -targetW;
  }

  let scaleFrom: number;
  let scaleTo: number;
  if (dot > QUAT_DOT_THRESHOLD) {
    scaleFrom = 1 - alpha;
    scaleTo = alpha;
  } else {
    const theta = Math.acos(Math.min(dot, 1));
    const sinTheta = Math.sin(theta);
    scaleFrom = Math.sin((1 - alpha) * theta) / sinTheta;
    scaleTo = Math.sin(alpha * theta) / sinTheta;
  }

  const x = from.x * scaleFrom + targetX * scaleTo;
  const y = from.y * scaleFrom + targetY * scaleTo;
  const z = from.z * scaleFrom + targetZ * scaleTo;
  const w = from.w * scaleFrom + targetW * scaleTo;
  const length = Math.hypot(x, y, z, w);

  if (length === 0) {
    return IDENTITY_QUAT;
  }

  return {
    x: x / length,
    y: y / length,
    z: z / length,
    w: w / length,
  };
}

function interpolateEntity(
  previous: EntitySnapshot | undefined,
  current: EntitySnapshot,
  alpha: number,
): EntitySnapshot {
  const canInterpolate = previous !== undefined && previous.state.kind === current.state.kind;
  if (!canInterpolate) {
    return current;
  }
  const { animation, ...rest } = current;
  return {
    ...rest,
    position: lerpVec3Meters(previous.position, current.position, alpha),
    velocity: lerpVec3Velocity(previous.velocity, current.velocity, alpha),
    rotation: slerpQuat(previous.rotation, current.rotation, alpha),
    ...(animation !== undefined ? { animation } : {}),
  };
}

/** Interpolates a {@link SnapshotPair} at `rawAlpha` into a {@link RenderFrame}. */
export function interpolateSnapshots(
  pair: SnapshotPair,
  rawAlpha: number,
  dtSeconds: Seconds = FIXED_TIMESTEP_SECONDS,
  events: readonly SimulationEvent[] = [],
): RenderFrame {
  const alpha = clampAlpha(rawAlpha);
  const shouldSnap = pair.current.tick <= pair.previous.tick;

  const previousById = new Map<EntityId, EntitySnapshot>();
  if (!shouldSnap) {
    for (const entity of pair.previous.entities) {
      previousById.set(entity.id, entity);
    }
  }

  const effectiveAlpha = shouldSnap ? 1 : alpha;
  const entities = pair.current.entities.map((entity) =>
    interpolateEntity(previousById.get(entity.id), entity, effectiveAlpha),
  );

  return {
    tick: pair.current.tick,
    alpha: effectiveAlpha,
    dtSeconds,
    entities,
    events,
  };
}
