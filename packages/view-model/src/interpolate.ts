import {
  type EntityId,
  type EntitySnapshot,
  IDENTITY_QUAT,
  type PlayerRenderEntity,
  type Quat,
  type RenderEntityState,
  type RenderFrame,
  type SnapshotPair,
  type Vec3Meters,
  type Vec3MetersPerSecond,
  vec3Meters,
  vec3MetersPerSecond,
} from "@greyboxed/contracts";

const QUAT_DOT_THRESHOLD = 0.9995;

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

export function lerpVec3Meters(from: Vec3Meters, to: Vec3Meters, t: number): Vec3Meters {
  const alpha = clampAlpha(t);
  return vec3Meters(
    from.x + (to.x - from.x) * alpha,
    from.y + (to.y - from.y) * alpha,
    from.z + (to.z - from.z) * alpha,
  );
}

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
): RenderEntityState {
  const canInterpolate = previous !== undefined && previous.kind === current.kind;
  const position = canInterpolate
    ? lerpVec3Meters(previous.position, current.position, alpha)
    : current.position;
  const velocity = canInterpolate
    ? lerpVec3Velocity(previous.velocity, current.velocity, alpha)
    : current.velocity;
  const rotation = canInterpolate
    ? slerpQuat(previous.rotation, current.rotation, alpha)
    : current.rotation;

  if (current.kind === "player") {
    return {
      kind: "player",
      id: current.id,
      position,
      velocity,
      rotation,
      halfExtent: current.halfExtent,
      grounded: current.grounded,
    };
  }

  return {
    kind: "prop",
    id: current.id,
    position,
    velocity,
    rotation,
    halfExtent: current.halfExtent,
  };
}

export function interpolateSnapshots(pair: SnapshotPair, rawAlpha: number): RenderFrame {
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
    entities,
  };
}

export function selectPrimaryPlayer(frame: RenderFrame): PlayerRenderEntity | undefined {
  for (const entity of frame.entities) {
    if (entity.kind === "player") {
      return entity;
    }
  }
  return undefined;
}
