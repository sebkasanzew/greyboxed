import type { Buffer, Document, Material, Mesh } from "@gltf-transform/core";
import type { ColliderShapeSpec } from "@greyboxed/contracts";
import { finalizeMesh } from "./geometry-materials";
import { buildTrimeshMesh } from "./geometry-trimesh";

function buildGridIndices(ringCount: number, lonSegs: number): number[] {
  const indices: number[] = [];
  const stride = lonSegs + 1;
  for (let r = 0; r < ringCount - 1; r += 1) {
    for (let lon = 0; lon < lonSegs; lon += 1) {
      const a = r * stride + lon;
      const b = a + stride;
      indices.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  return indices;
}

/** Builds a glTF box `Mesh` with outward normals and half-extents `(hx, hy, hz)`. */
export function buildBoxMesh(
  doc: Document,
  buffer: Buffer,
  name: string,
  hx: number,
  hy: number,
  hz: number,
  material: Material,
): Mesh {
  const faces: readonly {
    readonly n: readonly [number, number, number];
    readonly v: readonly (readonly [number, number, number])[];
  }[] = [
    {
      n: [0, 0, 1],
      v: [
        [-hx, -hy, hz],
        [hx, -hy, hz],
        [hx, hy, hz],
        [-hx, hy, hz],
      ],
    },
    {
      n: [0, 0, -1],
      v: [
        [hx, -hy, -hz],
        [-hx, -hy, -hz],
        [-hx, hy, -hz],
        [hx, hy, -hz],
      ],
    },
    {
      n: [1, 0, 0],
      v: [
        [hx, -hy, hz],
        [hx, -hy, -hz],
        [hx, hy, -hz],
        [hx, hy, hz],
      ],
    },
    {
      n: [-1, 0, 0],
      v: [
        [-hx, -hy, -hz],
        [-hx, -hy, hz],
        [-hx, hy, hz],
        [-hx, hy, -hz],
      ],
    },
    {
      n: [0, 1, 0],
      v: [
        [-hx, hy, hz],
        [hx, hy, hz],
        [hx, hy, -hz],
        [-hx, hy, -hz],
      ],
    },
    {
      n: [0, -1, 0],
      v: [
        [-hx, -hy, -hz],
        [hx, -hy, -hz],
        [hx, -hy, hz],
        [-hx, -hy, hz],
      ],
    },
  ];
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  faces.forEach((face, fIdx) => {
    const base = fIdx * 4;
    for (const [x, y, z] of face.v) {
      positions.push(x, y, z);
      normals.push(...face.n);
    }
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  });
  return finalizeMesh(
    doc,
    buffer,
    name,
    new Float32Array(positions),
    new Float32Array(normals),
    new Uint16Array(indices),
    material,
  );
}

function buildSphereMesh(
  doc: Document,
  buffer: Buffer,
  name: string,
  radius: number,
  material: Material,
): Mesh {
  const latSegs = 12;
  const lonSegs = 16;
  const positions: number[] = [];
  const normals: number[] = [];
  for (let lat = 0; lat <= latSegs; lat += 1) {
    const theta = (lat * Math.PI) / latSegs;
    const sinT = Math.sin(theta);
    const cosT = Math.cos(theta);
    for (let lon = 0; lon <= lonSegs; lon += 1) {
      const phi = (lon * 2 * Math.PI) / lonSegs;
      const nx = sinT * Math.cos(phi);
      const nz = sinT * Math.sin(phi);
      positions.push(nx * radius, cosT * radius, nz * radius);
      normals.push(nx, cosT, nz);
    }
  }
  return finalizeMesh(
    doc,
    buffer,
    name,
    new Float32Array(positions),
    new Float32Array(normals),
    new Uint16Array(buildGridIndices(latSegs + 1, lonSegs)),
    material,
  );
}

function buildCapsuleMesh(
  doc: Document,
  buffer: Buffer,
  name: string,
  halfHeight: number,
  radius: number,
  material: Material,
): Mesh {
  const hemiSegs = 6;
  const lonSegs = 16;
  const rings: { y: number; r: number; ny: number; nr: number }[] = [];
  for (let i = 0; i <= hemiSegs; i += 1) {
    const a = (i / hemiSegs) * (Math.PI / 2);
    rings.push({
      y: halfHeight + Math.cos(a) * radius,
      r: Math.sin(a) * radius,
      ny: Math.cos(a),
      nr: Math.sin(a),
    });
  }
  for (let i = 0; i <= hemiSegs; i += 1) {
    const a = (i / hemiSegs) * (Math.PI / 2);
    rings.push({
      y: -halfHeight - Math.sin(a) * radius,
      r: Math.cos(a) * radius,
      ny: -Math.sin(a),
      nr: Math.cos(a),
    });
  }
  const positions: number[] = [];
  const normals: number[] = [];
  for (const ring of rings) {
    for (let lon = 0; lon <= lonSegs; lon += 1) {
      const phi = (lon * 2 * Math.PI) / lonSegs;
      const cx = Math.cos(phi);
      const sz = Math.sin(phi);
      const inv = 1 / (Math.hypot(ring.nr * cx, ring.ny, ring.nr * sz) || 1);
      positions.push(ring.r * cx, ring.y, ring.r * sz);
      normals.push(ring.nr * cx * inv, ring.ny * inv, ring.nr * sz * inv);
    }
  }
  return finalizeMesh(
    doc,
    buffer,
    name,
    new Float32Array(positions),
    new Float32Array(normals),
    new Uint16Array(buildGridIndices(rings.length, lonSegs)),
    material,
  );
}

export function buildColliderMesh(
  doc: Document,
  buffer: Buffer,
  name: string,
  collider: ColliderShapeSpec,
  material: Material,
): Mesh {
  if (collider.shape === "box") {
    const { x, y, z } = collider.halfExtents;
    return buildBoxMesh(doc, buffer, name, x, y, z, material);
  }
  if (collider.shape === "sphere") {
    return buildSphereMesh(doc, buffer, name, collider.radius, material);
  }
  if (collider.shape === "capsule") {
    return buildCapsuleMesh(doc, buffer, name, collider.halfHeight, collider.radius, material);
  }
  return buildTrimeshMesh(doc, buffer, name, collider.vertices, collider.indices, material);
}
