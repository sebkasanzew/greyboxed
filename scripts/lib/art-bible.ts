import { readFile } from "node:fs/promises";
import path from "node:path";
import {
  isRecord,
  parseJsonUnknown,
  readNumber,
  readRecord,
  readString,
  readStringArray,
} from "./json-guards.ts";

export type AssetRole = "prop" | "level";
type LodKey = "lod0" | "lod1" | "lod2";
export type ColliderMode = "box" | "trimesh" | "preserve" | "none";

interface LodBudget {
  readonly maxTriangles: number;
  readonly maxDrawCalls: number;
}

interface RoleBudget {
  readonly maxTextureSize: number;
  readonly maxColliderTriangles: number;
  readonly lods: Record<LodKey, LodBudget>;
}

export interface ArtBible {
  readonly version: 1;
  readonly coordinateSystem: {
    readonly up: "Y";
    readonly forward: "-Z";
    readonly handedness: "right";
    readonly units: "meters";
    readonly pivot: "bottom-center";
  };
  readonly style: {
    readonly promptPrefix: string;
    readonly negativePrompt: string;
    readonly paletteHex: readonly string[];
  };
  readonly pivotMinYToleranceMeters: number;
  readonly requireCollider: boolean;
  readonly budgets: Record<AssetRole, RoleBudget>;
}

interface AssetPathInfo {
  readonly role: AssetRole;
  readonly assetId: string;
  readonly lod: LodKey;
  readonly isLod0: boolean;
  readonly relativePosix: string;
}

export interface AssetSidecarMetadata {
  readonly targetHeightMeters?: number;
  readonly targetWidthMeters?: number;
  readonly targetDepthMeters?: number;
  readonly colliderMode?: ColliderMode;
  readonly lods?: readonly ("lod1" | "lod2")[];
  readonly spawns?: readonly {
    readonly name?: string;
    readonly x: number;
    readonly y: number;
    readonly z: number;
  }[];
}

const ART_BIBLE_PATH = path.resolve("assets/art-bible.json");

function parseLodBudget(raw: unknown, label: string): LodBudget {
  if (!isRecord(raw)) throw new Error(`Invalid LOD budget: ${label}`);
  const maxTriangles = readNumber(raw, "maxTriangles");
  const maxDrawCalls = readNumber(raw, "maxDrawCalls");
  if (maxTriangles === undefined || maxDrawCalls === undefined) {
    throw new Error(`Missing maxTriangles/maxDrawCalls in ${label}`);
  }
  return { maxTriangles, maxDrawCalls };
}

function parseRoleBudget(raw: unknown, role: AssetRole): RoleBudget {
  if (!isRecord(raw)) throw new Error(`Invalid role budget: ${role}`);
  const maxTextureSize = readNumber(raw, "maxTextureSize");
  const maxColliderTriangles = readNumber(raw, "maxColliderTriangles");
  const lodsRec = readRecord(raw, "lods");
  if (maxTextureSize === undefined || maxColliderTriangles === undefined || !lodsRec) {
    throw new Error(`Incomplete role budget for ${role}`);
  }
  return {
    maxTextureSize,
    maxColliderTriangles,
    lods: {
      lod0: parseLodBudget(lodsRec["lod0"], `${role}.lod0`),
      lod1: parseLodBudget(lodsRec["lod1"], `${role}.lod1`),
      lod2: parseLodBudget(lodsRec["lod2"], `${role}.lod2`),
    },
  };
}

export async function loadArtBible(filePath = ART_BIBLE_PATH): Promise<ArtBible> {
  const parsed = parseJsonUnknown(await readFile(filePath, "utf8"));
  if (!isRecord(parsed) || parsed["version"] !== 1) {
    throw new Error(`Invalid art-bible.json at ${filePath}`);
  }
  const style = readRecord(parsed, "style");
  const budgets = readRecord(parsed, "budgets");
  const pivotTol = readNumber(parsed, "pivotMinYToleranceMeters");
  if (!style || !budgets || pivotTol === undefined) {
    throw new Error(`Incomplete art-bible.json at ${filePath}`);
  }
  return {
    version: 1,
    coordinateSystem: {
      up: "Y",
      forward: "-Z",
      handedness: "right",
      units: "meters",
      pivot: "bottom-center",
    },
    style: {
      promptPrefix: readString(style, "promptPrefix") ?? "",
      negativePrompt: readString(style, "negativePrompt") ?? "",
      paletteHex: readStringArray(style, "paletteHex") ?? [],
    },
    pivotMinYToleranceMeters: pivotTol,
    requireCollider: parsed["requireCollider"] !== false,
    budgets: {
      prop: parseRoleBudget(budgets["prop"], "prop"),
      level: parseRoleBudget(budgets["level"], "level"),
    },
  };
}

function isColliderMode(value: unknown): value is ColliderMode {
  return value === "box" || value === "trimesh" || value === "preserve" || value === "none";
}

function parseSpawns(raw: unknown): AssetSidecarMetadata["spawns"] {
  if (!Array.isArray(raw)) return undefined;
  const parsed = raw.flatMap((item) => {
    if (!isRecord(item)) return [];
    const x = readNumber(item, "x");
    const y = readNumber(item, "y");
    const z = readNumber(item, "z");
    if (x === undefined || y === undefined || z === undefined) return [];
    const name = readString(item, "name");
    return [{ ...(name ? { name } : {}), x, y, z }];
  });
  return parsed.length > 0 ? parsed : undefined;
}

export function extractSidecarFields(parsed: Record<string, unknown>): AssetSidecarMetadata {
  const targetHeightMeters = readNumber(parsed, "targetHeightMeters");
  const targetWidthMeters = readNumber(parsed, "targetWidthMeters");
  const targetDepthMeters = readNumber(parsed, "targetDepthMeters");
  const colliderMode = isColliderMode(parsed["colliderMode"]) ? parsed["colliderMode"] : undefined;
  const rawLods = readStringArray(parsed, "lods");
  const lods = rawLods?.filter(
    (item): item is "lod1" | "lod2" => item === "lod1" || item === "lod2",
  );
  const spawns = parseSpawns(parsed["spawns"]);
  return {
    ...(targetHeightMeters !== undefined ? { targetHeightMeters } : {}),
    ...(targetWidthMeters !== undefined ? { targetWidthMeters } : {}),
    ...(targetDepthMeters !== undefined ? { targetDepthMeters } : {}),
    ...(colliderMode ? { colliderMode } : {}),
    ...(lods && lods.length > 0 ? { lods } : {}),
    ...(spawns ? { spawns } : {}),
  };
}

export function parseSidecarMetadata(rawJson: string): AssetSidecarMetadata {
  const parsed = parseJsonUnknown(rawJson);
  return isRecord(parsed) ? extractSidecarFields(parsed) : {};
}

export function parseAssetPathInfo(relativePath: string): AssetPathInfo {
  const relativePosix = relativePath.split(path.sep).join("/");
  const segments = relativePosix.split("/");
  const role: AssetRole = segments[0] === "levels" ? "level" : "prop";
  const lodMatch = /\.lod([12])\.glb$/i.exec(relativePosix);
  const lod: LodKey = lodMatch?.[1] === "1" ? "lod1" : lodMatch?.[1] === "2" ? "lod2" : "lod0";
  const withoutExt = relativePosix.replace(/(\.lod[12])?\.glb$/i, "");
  const rawId =
    segments.length >= 3 && (segments[0] === "levels" || segments[0] === "props")
      ? (segments[1] ?? withoutExt)
      : withoutExt.replace(/^(levels|props)\//, "");
  const assetId = rawId.replace(/[^a-zA-Z0-9_-]/g, "-");
  return { role, assetId, lod, isLod0: lod === "lod0", relativePosix };
}

export function getLodBudget(bible: ArtBible, role: AssetRole, lod: LodKey): LodBudget {
  return bible.budgets[role].lods[lod];
}

export function defaultColliderModeForRole(role: AssetRole): ColliderMode {
  return role === "level" ? "preserve" : "box";
}

export function lodFilePath(lod0Path: string, lod: "lod1" | "lod2"): string {
  return lod0Path.replace(/\.glb$/i, `.${lod}.glb`);
}
