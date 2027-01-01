import type { Quat, TriggerKind } from "@greyboxed/contracts";

type FlatColliderKind = "box" | "sphere" | "capsule" | "trimesh";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function readString(record: Record<string, unknown>, key: string): string | undefined {
  const raw = record[key];
  if (typeof raw !== "string") {
    return undefined;
  }
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

export function readNumber(record: Record<string, unknown>, key: string): number | undefined {
  const raw = record[key];
  return typeof raw === "number" && Number.isFinite(raw) ? raw : undefined;
}

export function readBoolean(record: Record<string, unknown>, key: string): boolean | undefined {
  const value = record[key];
  return typeof value === "boolean" ? value : undefined;
}

export function readRecord(
  record: Record<string, unknown>,
  key: string,
): Record<string, unknown> | undefined {
  const value = record[key];
  return isRecord(value) ? value : undefined;
}

export function roundClean(value: number): number {
  if (!Number.isFinite(value) || Math.abs(value) < 1e-6) {
    return 0;
  }
  return Math.round(value * 100_000) / 100_000;
}

export function normalizeQuat(x: number, y: number, z: number, w: number): Quat {
  const len = Math.hypot(x, y, z, w);
  if (!Number.isFinite(len) || len < 1e-8) {
    return { x: 0, y: 0, z: 0, w: 1 };
  }
  const inv = 1 / len;
  return {
    x: roundClean(x * inv),
    y: roundClean(y * inv),
    z: roundClean(z * inv),
    w: roundClean(w * inv),
  };
}

export function sanitizeEntityId(raw: string, fallback: string): string {
  const cleaned = raw
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return cleaned.length > 0 ? cleaned : fallback;
}

export function parseColorHex(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 0xff_ff_ff) {
    return value;
  }
  if (typeof value !== "string") {
    return undefined;
  }
  const cleaned = value.trim().replace(/^(#|0x)/i, "");
  if (!/^[0-9a-f]{6}$/i.test(cleaned)) {
    return undefined;
  }
  return Number.parseInt(cleaned, 16);
}

export function parseVec3Like(
  value: unknown,
): { readonly x: number; readonly y: number; readonly z: number } | undefined {
  if (Array.isArray(value) && value.length === 3) {
    const [x, y, z] = value;
    if (
      typeof x === "number" &&
      typeof y === "number" &&
      typeof z === "number" &&
      Number.isFinite(x) &&
      Number.isFinite(y) &&
      Number.isFinite(z)
    ) {
      return { x: roundClean(x), y: roundClean(y), z: roundClean(z) };
    }
    return undefined;
  }
  if (!isRecord(value)) {
    return undefined;
  }
  const x = readNumber(value, "x");
  const y = readNumber(value, "y");
  const z = readNumber(value, "z");
  if (x === undefined || y === undefined || z === undefined) {
    return undefined;
  }
  return { x: roundClean(x), y: roundClean(y), z: roundClean(z) };
}

export function parseRandomXz(value: unknown):
  | {
      readonly minX: number;
      readonly maxX: number;
      readonly minZ: number;
      readonly maxZ: number;
    }
  | undefined {
  let candidate: unknown = value;
  if (typeof value === "string") {
    try {
      candidate = JSON.parse(value);
    } catch {
      return undefined;
    }
  }
  if (Array.isArray(candidate) && candidate.length === 4) {
    const [minX, maxX, minZ, maxZ] = candidate;
    if (
      typeof minX === "number" &&
      typeof maxX === "number" &&
      typeof minZ === "number" &&
      typeof maxZ === "number" &&
      maxX > minX &&
      maxZ > minZ
    ) {
      return { minX, maxX, minZ, maxZ };
    }
    return undefined;
  }
  if (!isRecord(candidate)) {
    return undefined;
  }
  const minX = readNumber(candidate, "minX");
  const maxX = readNumber(candidate, "maxX");
  const minZ = readNumber(candidate, "minZ");
  const maxZ = readNumber(candidate, "maxZ");
  if (
    minX === undefined ||
    maxX === undefined ||
    minZ === undefined ||
    maxZ === undefined ||
    maxX <= minX ||
    maxZ <= minZ
  ) {
    return undefined;
  }
  return { minX, maxX, minZ, maxZ };
}

export function isTriggerKind(value: unknown): value is TriggerKind {
  return value === "goal" || value === "hazard" || value === "checkpoint";
}

export function isFlatColliderKind(value: unknown): value is FlatColliderKind {
  return value === "box" || value === "sphere" || value === "capsule" || value === "trimesh";
}
