import type { Document, Mesh, Node } from "@gltf-transform/core";
import { type Quat, type TriggerKind, type Vec3Meters, vec3Meters } from "@greyboxed/contracts";
import {
  isTriggerKind,
  normalizeQuat,
  readNumber,
  readRecord,
  readString,
  roundClean,
  sanitizeEntityId,
} from "./extras-parse";

export const LEVEL_GLTF_VERSION = 1;
export const DEFAULT_PLATFORM_PERIOD_TICKS = 180;
export const DEFAULT_STATIC_COLOR_HEX = 0x475569;
export const DEFAULT_PROP_COLOR_HEX = 0xf59e0b;
export const DEFAULT_PLATFORM_COLOR_HEX = 0x0ea5e9;

export const TRIGGER_COLORS_HEX: Readonly<Record<TriggerKind, number>> = {
  goal: 0x10b981,
  hazard: 0xef4444,
  checkpoint: 0x38bdf8,
};

const NODE_PREFIX = {
  spawn: "SPAWN_PLAYER",
  static: "COL_",
  trigger: "TRIG_",
  platform: "PLAT_",
  prop: "PROP_",
} as const;

type LevelNodeKind = "spawn" | "static" | "trigger" | "platform" | "prop";

interface GreyboxedSceneExtras {
  readonly version: number;
  readonly id?: string;
  readonly groundHalfExtent?: number;
  readonly gravityY?: number;
}

export interface NodeClassification {
  readonly kind: LevelNodeKind;
  readonly id: string;
  readonly triggerKind?: TriggerKind;
  readonly gbExtras: Record<string, unknown> | undefined;
  readonly rawExtras: Record<string, unknown>;
}

interface WorldTransform {
  readonly position: Vec3Meters;
  readonly rotation: Quat;
  readonly scale: { readonly x: number; readonly y: number; readonly z: number };
}

interface LocalBounds {
  readonly min: readonly [number, number, number];
  readonly max: readonly [number, number, number];
  readonly center: readonly [number, number, number];
  readonly size: readonly [number, number, number];
}

function isLevelNodeKind(value: unknown): value is LevelNodeKind {
  return (
    value === "spawn" ||
    value === "static" ||
    value === "trigger" ||
    value === "platform" ||
    value === "prop"
  );
}

export function readSceneMetadata(doc: Document): GreyboxedSceneExtras {
  const scene = doc.getRoot().getDefaultScene() ?? doc.getRoot().listScenes()[0];
  const rawExtras = scene?.getExtras() ?? {};
  const gb = readRecord(rawExtras, "greyboxed");
  const id = (gb ? readString(gb, "id") : undefined) ?? readString(rawExtras, "gb_id");
  const groundHalfExtent =
    (gb ? readNumber(gb, "groundHalfExtent") : undefined) ??
    readNumber(rawExtras, "gb_ground_half_extent");
  const gravityY =
    (gb ? readNumber(gb, "gravityY") : undefined) ?? readNumber(rawExtras, "gb_gravity_y");
  const version = (gb ? readNumber(gb, "version") : undefined) ?? LEVEL_GLTF_VERSION;
  return {
    version,
    ...(id !== undefined ? { id } : {}),
    ...(groundHalfExtent !== undefined ? { groundHalfExtent } : {}),
    ...(gravityY !== undefined ? { gravityY } : {}),
  };
}

function parseTriggerFromName(rest: string): { readonly kind?: TriggerKind; readonly id: string } {
  for (const kind of ["goal", "hazard", "checkpoint"] as const) {
    const prefix = `${kind}_`;
    if (rest.toLowerCase().startsWith(prefix)) {
      return { kind, id: sanitizeEntityId(rest.slice(prefix.length), kind) };
    }
    if (rest.toLowerCase() === kind) {
      return { kind, id: kind };
    }
  }
  return { id: sanitizeEntityId(rest, "trigger") };
}

function classifyByPrefix(name: string): {
  readonly kind: LevelNodeKind;
  readonly id?: string;
  readonly triggerKind?: TriggerKind;
} | null {
  if (name === NODE_PREFIX.spawn || name.startsWith(`${NODE_PREFIX.spawn}_`)) {
    return { kind: "spawn" };
  }
  if (name.startsWith(NODE_PREFIX.static)) {
    return { kind: "static", id: name.slice(NODE_PREFIX.static.length) };
  }
  if (name.startsWith(NODE_PREFIX.trigger)) {
    const parsed = parseTriggerFromName(name.slice(NODE_PREFIX.trigger.length));
    return { kind: "trigger", id: parsed.id, ...(parsed.kind ? { triggerKind: parsed.kind } : {}) };
  }
  if (name.startsWith(NODE_PREFIX.platform)) {
    return { kind: "platform", id: name.slice(NODE_PREFIX.platform.length) };
  }
  if (name.startsWith(NODE_PREFIX.prop)) {
    return { kind: "prop", id: name.slice(NODE_PREFIX.prop.length) };
  }
  return null;
}

export function classifyNode(node: Node, fallbackIndex: number): NodeClassification | null {
  const name = node.getName().trim();
  const rawExtras = node.getExtras();
  const gbExtras = readRecord(rawExtras, "greyboxed");
  const explicitKind =
    (gbExtras ? readString(gbExtras, "kind") : undefined) ?? readString(rawExtras, "gb_kind");
  const explicitId =
    (gbExtras ? readString(gbExtras, "id") : undefined) ?? readString(rawExtras, "gb_id");
  const explicitTriggerKind =
    (gbExtras ? readString(gbExtras, "triggerKind") : undefined) ??
    readString(rawExtras, "gb_trigger_kind");

  const prefixMatch = classifyByPrefix(name);
  const kind = isLevelNodeKind(explicitKind) ? explicitKind : (prefixMatch?.kind ?? null);
  if (kind === null) {
    return null;
  }

  const triggerKind = isTriggerKind(explicitTriggerKind)
    ? explicitTriggerKind
    : prefixMatch?.triggerKind;
  const id = sanitizeEntityId(explicitId ?? prefixMatch?.id ?? name, `${kind}-${fallbackIndex}`);
  return {
    kind,
    id,
    ...(triggerKind !== undefined ? { triggerKind } : {}),
    gbExtras,
    rawExtras,
  };
}

export function formatNodeName(kind: LevelNodeKind, id: string, triggerKind?: TriggerKind): string {
  if (kind === "spawn") {
    return NODE_PREFIX.spawn;
  }
  if (kind === "trigger") {
    return `${NODE_PREFIX.trigger}${triggerKind ?? "goal"}_${id}`;
  }
  return `${NODE_PREFIX[kind]}${id}`;
}

export function getDominantPlatformAxis(offset: {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}): {
  readonly axis: "x" | "y" | "z";
  readonly amplitude: number;
} {
  const ax = Math.abs(offset.x);
  const ay = Math.abs(offset.y);
  const az = Math.abs(offset.z);
  if (ax >= ay && ax >= az) return { axis: "x", amplitude: offset.x };
  if (az >= ax && az >= ay) return { axis: "z", amplitude: offset.z };
  return { axis: "y", amplitude: offset.y };
}

export function readWorldTransform(node: Node): WorldTransform {
  const t = node.getWorldTranslation();
  const r = node.getWorldRotation();
  const s = node.getWorldScale();
  return {
    position: vec3Meters(roundClean(t[0]), roundClean(t[1]), roundClean(t[2])),
    rotation: normalizeQuat(r[0], r[1], r[2], r[3]),
    scale: { x: roundClean(s[0]), y: roundClean(s[1]), z: roundClean(s[2]) },
  };
}

export function computeLocalBounds(mesh: Mesh): LocalBounds | null {
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let minZ = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  let maxZ = Number.NEGATIVE_INFINITY;
  const pt: [number, number, number] = [0, 0, 0];
  let found = false;

  for (const prim of mesh.listPrimitives()) {
    const pos = prim.getAttribute("POSITION");
    if (pos === null) continue;
    for (let i = 0; i < pos.getCount(); i += 1) {
      pos.getElement(i, pt);
      minX = Math.min(minX, pt[0]);
      minY = Math.min(minY, pt[1]);
      minZ = Math.min(minZ, pt[2]);
      maxX = Math.max(maxX, pt[0]);
      maxY = Math.max(maxY, pt[1]);
      maxZ = Math.max(maxZ, pt[2]);
      found = true;
    }
  }
  if (!found) {
    return null;
  }
  return {
    min: [minX, minY, minZ],
    max: [maxX, maxY, maxZ],
    center: [(minX + maxX) / 2, (minY + maxY) / 2, (minZ + maxZ) / 2],
    size: [maxX - minX, maxY - minY, maxZ - minZ],
  };
}
