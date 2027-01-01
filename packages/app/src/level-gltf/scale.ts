import { type ColliderShapeSpec, meters, type VisualSpec, vec3Meters } from "@greyboxed/contracts";
import { roundClean } from "./extras-parse";

export function scaleCollider(
  collider: ColliderShapeSpec,
  sx: number,
  sy: number,
  sz: number,
): ColliderShapeSpec {
  const ax = Math.max(Math.abs(sx), 1e-4);
  const ay = Math.max(Math.abs(sy), 1e-4);
  const az = Math.max(Math.abs(sz), 1e-4);
  if (collider.shape === "box") {
    return {
      shape: "box",
      halfExtents: vec3Meters(
        roundClean(collider.halfExtents.x * ax),
        roundClean(collider.halfExtents.y * ay),
        roundClean(collider.halfExtents.z * az),
      ),
    };
  }
  if (collider.shape === "sphere") {
    return { shape: "sphere", radius: meters(roundClean(collider.radius * Math.max(ax, ay, az))) };
  }
  if (collider.shape === "capsule") {
    return {
      shape: "capsule",
      halfHeight: meters(roundClean(collider.halfHeight * ay)),
      radius: meters(roundClean(collider.radius * Math.max(ax, az))),
    };
  }
  const vertices: number[] = [];
  for (let i = 0; i < collider.vertices.length; i += 3) {
    vertices.push(
      roundClean((collider.vertices[i] ?? 0) * ax),
      roundClean((collider.vertices[i + 1] ?? 0) * ay),
      roundClean((collider.vertices[i + 2] ?? 0) * az),
    );
  }
  return { shape: "trimesh", vertices, indices: [...collider.indices] };
}

export function scaleVisual(visual: VisualSpec, sx: number, sy: number, sz: number): VisualSpec {
  const ax = Math.max(Math.abs(sx), 1e-4);
  const ay = Math.max(Math.abs(sy), 1e-4);
  const az = Math.max(Math.abs(sz), 1e-4);
  if (visual.shape === "box") {
    return {
      ...visual,
      halfExtents: vec3Meters(
        roundClean(visual.halfExtents.x * ax),
        roundClean(visual.halfExtents.y * ay),
        roundClean(visual.halfExtents.z * az),
      ),
    };
  }
  if (visual.shape === "sphere") {
    return { ...visual, radius: meters(roundClean(visual.radius * Math.max(ax, ay, az))) };
  }
  if (visual.shape === "capsule") {
    return {
      ...visual,
      halfHeight: meters(roundClean(visual.halfHeight * ay)),
      radius: meters(roundClean(visual.radius * Math.max(ax, az))),
    };
  }
  return {
    ...visual,
    scale: vec3Meters(
      roundClean(visual.scale.x * ax),
      roundClean(visual.scale.y * ay),
      roundClean(visual.scale.z * az),
    ),
  };
}
