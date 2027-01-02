import type * as THREE from "three";

export type SurfaceMatrix16 = readonly [
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
];

export function toMatrix16(elements: readonly number[]): SurfaceMatrix16 {
  const e = (index: number): number => {
    const value = elements[index] ?? 0;
    return Math.abs(value) < 1e-10 ? 0 : value;
  };
  return [
    e(0),
    e(1),
    e(2),
    e(3),
    e(4),
    e(5),
    e(6),
    e(7),
    e(8),
    e(9),
    e(10),
    e(11),
    e(12),
    e(13),
    e(14),
    e(15),
  ];
}

export function toDomMatrixInit(m: SurfaceMatrix16): DOMMatrixInit {
  return {
    m11: m[0],
    m12: m[1],
    m13: m[2],
    m14: m[3],
    m21: m[4],
    m22: m[5],
    m23: m[6],
    m24: m[7],
    m31: m[8],
    m32: m[9],
    m33: m[10],
    m34: m[11],
    m41: m[12],
    m42: m[13],
    m43: m[14],
    m44: m[15],
  };
}

export function formatCssNumber(value: number): string {
  const clean = Math.abs(value) < 1e-10 ? 0 : value;
  return clean.toFixed(8);
}

export function getCameraFovPx(camera: THREE.Camera, viewportHeight: number): number {
  const p5 = camera.projectionMatrix.elements[5];
  if (Number.isFinite(p5) && p5 > 0) {
    return (p5 * viewportHeight) / 2;
  }
  return viewportHeight;
}
