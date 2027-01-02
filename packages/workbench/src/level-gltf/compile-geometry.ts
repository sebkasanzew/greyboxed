import type { Mesh, Node } from "@gltf-transform/core";
import {
  ColliderShapeSchema,
  type ColliderShapeSpec,
  meters,
  type VisualSpec,
  VisualSpecSchema,
  vec3Meters,
} from "@greyboxed/contracts";
import {
  computeLocalBounds,
  DEFAULT_PLATFORM_COLOR_HEX,
  DEFAULT_PROP_COLOR_HEX,
  DEFAULT_STATIC_COLOR_HEX,
  type NodeClassification,
} from "./convention";
import { isFlatColliderKind, parseColorHex, readString, roundClean } from "./extras-parse";
import { scaleCollider, scaleVisual } from "./scale";

function appendPrimitivePositionsAndIndices(
  pos: NonNullable<ReturnType<ReturnType<Mesh["listPrimitives"]>[number]["getAttribute"]>>,
  prim: ReturnType<Mesh["listPrimitives"]>[number],
  scale: readonly [number, number, number],
  vertices: number[],
  indices: number[],
  offset: number,
): number {
  const pt: [number, number, number] = [0, 0, 0];
  const count = pos.getCount();
  for (let i = 0; i < count; i += 1) {
    pos.getElement(i, pt);
    vertices.push(
      roundClean(pt[0] * scale[0]),
      roundClean(pt[1] * scale[1]),
      roundClean(pt[2] * scale[2]),
    );
  }
  const idx = prim.getIndices()?.getArray();
  if (idx !== null && idx !== undefined) {
    for (const v of idx) indices.push(offset + v);
  } else {
    for (let i = 0; i < count; i += 1) indices.push(offset + i);
  }
  return offset + count;
}

function extractMeshTrimesh(
  mesh: Mesh,
  sx: number,
  sy: number,
  sz: number,
): ColliderShapeSpec | null {
  const vertices: number[] = [];
  const indices: number[] = [];
  let offset = 0;
  for (const prim of mesh.listPrimitives()) {
    const pos = prim.getAttribute("POSITION");
    if (pos === null) continue;
    offset = appendPrimitivePositionsAndIndices(pos, prim, [sx, sy, sz], vertices, indices, offset);
  }
  return vertices.length >= 9 && indices.length >= 3
    ? { shape: "trimesh", vertices, indices }
    : null;
}

function defaultColorForKind(kind: NodeClassification["kind"]): number {
  if (kind === "platform") return DEFAULT_PLATFORM_COLOR_HEX;
  if (kind === "prop") return DEFAULT_PROP_COLOR_HEX;
  return DEFAULT_STATIC_COLOR_HEX;
}

function linearToSrgb(channel: number): number {
  const clamped = Math.min(1, Math.max(0, channel));
  const s = clamped <= 0.0031308 ? clamped * 12.92 : 1.055 * clamped ** (1 / 2.4) - 0.055;
  return Math.round(s * 255);
}

function readMaterialColorHex(mesh: Mesh | null): number | undefined {
  const factor = mesh?.listPrimitives()[0]?.getMaterial()?.getBaseColorFactor();
  if (!factor) return undefined;
  return (linearToSrgb(factor[0]) << 16) | (linearToSrgb(factor[1]) << 8) | linearToSrgb(factor[2]);
}

function computeMeshHalfExtents(
  mesh: Mesh | null,
  scale: { readonly x: number; readonly y: number; readonly z: number },
): readonly [number, number, number] {
  const sx = Math.max(Math.abs(scale.x), 1e-4);
  const sy = Math.max(Math.abs(scale.y), 1e-4);
  const sz = Math.max(Math.abs(scale.z), 1e-4);
  const size = (mesh !== null ? computeLocalBounds(mesh) : null)?.size ?? [1, 1, 1];
  return [
    Math.max(roundClean((size[0] / 2) * sx), 0.05),
    Math.max(roundClean((size[1] / 2) * sy), 0.05),
    Math.max(roundClean((size[2] / 2) * sz), 0.05),
  ];
}

function colliderFromBounds(
  mesh: Mesh | null,
  preferredShape: "box" | "sphere" | "capsule" | "trimesh",
  scale: { readonly x: number; readonly y: number; readonly z: number },
): ColliderShapeSpec {
  if (mesh !== null && preferredShape === "trimesh") {
    const trimesh = extractMeshTrimesh(
      mesh,
      Math.max(Math.abs(scale.x), 1e-4),
      Math.max(Math.abs(scale.y), 1e-4),
      Math.max(Math.abs(scale.z), 1e-4),
    );
    if (trimesh !== null) return trimesh;
  }
  const [hx, hy, hz] = computeMeshHalfExtents(mesh, scale);
  if (preferredShape === "sphere") {
    return { shape: "sphere", radius: meters(Math.max(hx, hy, hz)) };
  }
  if (preferredShape === "capsule") {
    const radius = Math.max(hx, hz);
    return {
      shape: "capsule",
      halfHeight: meters(Math.max(roundClean(hy - radius), 0.05)),
      radius: meters(radius),
    };
  }
  return { shape: "box", halfExtents: vec3Meters(hx, hy, hz) };
}

export function resolveCollider(
  node: Node,
  cls: NodeClassification,
  scale: { readonly x: number; readonly y: number; readonly z: number },
  warnings: string[],
): ColliderShapeSpec {
  const explicitRaw = cls.gbExtras?.["collider"];
  if (explicitRaw !== undefined) {
    const parsed = ColliderShapeSchema.safeParse(explicitRaw);
    if (!parsed.success) {
      throw new Error(
        `Invalid extras.greyboxed.collider on node "${node.getName()}": ${parsed.error.issues.map((i) => i.message).join("; ")}`,
      );
    }
    if (
      parsed.data.shape === "box" &&
      (parsed.data.halfExtents.x <= 0 ||
        parsed.data.halfExtents.y <= 0 ||
        parsed.data.halfExtents.z <= 0)
    ) {
      throw new Error(
        `Invalid extras.greyboxed.collider on node "${node.getName()}": box halfExtents must be positive.`,
      );
    }
    return scaleCollider(parsed.data, scale.x, scale.y, scale.z);
  }
  const flatCollider = readString(cls.rawExtras, "gb_collider");
  if (flatCollider !== undefined && !isFlatColliderKind(flatCollider)) {
    warnings.push(
      `Node "${node.getName()}" has unknown gb_collider "${flatCollider}"; defaulting to box.`,
    );
  }
  const preferred = isFlatColliderKind(flatCollider) ? flatCollider : "box";
  return colliderFromBounds(node.getMesh(), preferred, scale);
}

function visualFromCollider(collider: ColliderShapeSpec, colorHex: number): VisualSpec {
  if (collider.shape === "sphere") {
    return { shape: "sphere", radius: collider.radius, colorHex };
  }
  if (collider.shape === "capsule") {
    return {
      shape: "capsule",
      halfHeight: collider.halfHeight,
      radius: collider.radius,
      colorHex,
    };
  }
  if (collider.shape === "box") {
    return { shape: "box", halfExtents: collider.halfExtents, colorHex };
  }
  // VisualSpec does not have a trimesh primitive; compute bounding box for preview rendering.
  let maxX = 0.05;
  let maxY = 0.05;
  let maxZ = 0.05;
  for (let i = 0; i + 2 < collider.vertices.length; i += 3) {
    maxX = Math.max(maxX, Math.abs(collider.vertices[i] ?? 0));
    maxY = Math.max(maxY, Math.abs(collider.vertices[i + 1] ?? 0));
    maxZ = Math.max(maxZ, Math.abs(collider.vertices[i + 2] ?? 0));
  }
  return {
    shape: "box",
    halfExtents: vec3Meters(roundClean(maxX), roundClean(maxY), roundClean(maxZ)),
    colorHex,
  };
}

export function resolveVisual(
  node: Node,
  cls: NodeClassification,
  collider: ColliderShapeSpec,
  scale: { readonly x: number; readonly y: number; readonly z: number },
): VisualSpec {
  const explicitRaw = cls.gbExtras?.["visual"];
  if (explicitRaw !== undefined) {
    const parsed = VisualSpecSchema.safeParse(explicitRaw);
    if (!parsed.success) {
      throw new Error(
        `Invalid extras.greyboxed.visual on node "${node.getName()}": ${parsed.error.issues.map((i) => i.message).join("; ")}`,
      );
    }
    return scaleVisual(parsed.data, scale.x, scale.y, scale.z);
  }
  const propUrl = readString(cls.rawExtras, "gb_prop_url");
  if (cls.kind === "prop" && propUrl !== undefined) {
    const parsed = VisualSpecSchema.safeParse({
      shape: "glb",
      url: propUrl,
      scale: { x: Math.abs(scale.x), y: Math.abs(scale.y), z: Math.abs(scale.z) },
    });
    if (!parsed.success) {
      throw new Error(
        `Invalid gb_prop_url on node "${node.getName()}": ${parsed.error.issues.map((i) => i.message).join("; ")}`,
      );
    }
    return parsed.data;
  }
  const colorHex =
    parseColorHex(cls.rawExtras["gb_color"]) ??
    readMaterialColorHex(node.getMesh()) ??
    defaultColorForKind(cls.kind);
  return visualFromCollider(collider, colorHex);
}
