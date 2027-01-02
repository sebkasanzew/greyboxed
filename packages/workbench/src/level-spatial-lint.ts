import type { ColliderShapeSpec, LevelConfig } from "@greyboxed/contracts";

export type SpatialLintSeverity = "error" | "warning";

export type SpatialLintCode =
  "spawn-out-of-bounds" | "object-underground" | "duplicate-id" | "unreachable-step-gap";

export interface SpatialLintFinding {
  readonly code: SpatialLintCode;
  readonly severity: SpatialLintSeverity;
  readonly entityId?: string;
  readonly message: string;
}

const MAX_REACHABLE_STEP_GAP_METERS = 2.2;

function colliderVerticalBounds(
  posY: number,
  collider: ColliderShapeSpec,
): { minY: number; maxY: number } {
  if (collider.shape === "box") {
    return { minY: posY - collider.halfExtents.y, maxY: posY + collider.halfExtents.y };
  }
  if (collider.shape === "sphere") {
    return { minY: posY - collider.radius, maxY: posY + collider.radius };
  }
  if (collider.shape === "capsule") {
    const extent = collider.halfHeight + collider.radius;
    return { minY: posY - extent, maxY: posY + extent };
  }
  let minOffset = Number.POSITIVE_INFINITY;
  let maxOffset = Number.NEGATIVE_INFINITY;
  for (let i = 1; i < collider.vertices.length; i += 3) {
    const y = collider.vertices[i];
    if (y !== undefined) {
      minOffset = Math.min(minOffset, y);
      maxOffset = Math.max(maxOffset, y);
    }
  }
  if (!Number.isFinite(minOffset) || !Number.isFinite(maxOffset)) {
    return { minY: posY, maxY: posY };
  }
  return { minY: posY + minOffset, maxY: posY + maxOffset };
}

/** Checks a {@link LevelConfig} for out-of-bounds spawns, duplicate IDs, underground props, and tall step gaps. */
export function lintLevelSpatialHealth(level: LevelConfig): readonly SpatialLintFinding[] {
  const findings: SpatialLintFinding[] = [];
  const spawn = level.playerSpawn;
  const limit = level.groundHalfExtent;

  if (Math.abs(spawn.x) > limit || Math.abs(spawn.z) > limit || spawn.y < 0) {
    findings.push({
      code: "spawn-out-of-bounds",
      severity: "error",
      message: `playerSpawn (${spawn.x.toFixed(1)}, ${spawn.y.toFixed(1)}, ${spawn.z.toFixed(1)}) is outside playable bounds ±${limit}m or below ground.`,
    });
  }

  const seenIds = new Set<string>();
  const allObjects = [...level.staticObjects, ...level.props];
  for (const obj of allObjects) {
    if (seenIds.has(obj.id)) {
      findings.push({
        code: "duplicate-id",
        severity: "error",
        entityId: obj.id,
        message: `Duplicate entity ID "${obj.id}" across staticObjects/props.`,
      });
    } else {
      seenIds.add(obj.id);
    }
    const bounds = colliderVerticalBounds(obj.position.y, obj.collider);
    if (bounds.minY < -1) {
      findings.push({
        code: "object-underground",
        severity: "warning",
        entityId: obj.id,
        message: `Object "${obj.id}" extends underground (minY=${bounds.minY.toFixed(2)}m < -1m).`,
      });
    }
  }

  const platformTops = level.staticObjects
    .map((obj) => colliderVerticalBounds(obj.position.y, obj.collider).maxY)
    .toSorted((a, b) => a - b);

  for (let i = 1; i < platformTops.length; i += 1) {
    const prevTop = platformTops[i - 1];
    const nextTop = platformTops[i];
    if (
      prevTop !== undefined &&
      nextTop !== undefined &&
      nextTop - prevTop > MAX_REACHABLE_STEP_GAP_METERS
    ) {
      findings.push({
        code: "unreachable-step-gap",
        severity: "warning",
        message: `Vertical gap of ${(nextTop - prevTop).toFixed(2)}m between ${prevTop.toFixed(2)}m and ${nextTop.toFixed(2)}m exceeds ${MAX_REACHABLE_STEP_GAP_METERS}m.`,
      });
    }
  }

  return findings;
}
