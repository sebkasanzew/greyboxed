import type { Document, Node } from "@gltf-transform/core";
import {
  DEFAULT_GRAVITY_Y,
  entityId,
  type KinematicPlatformSpec,
  LEVEL_GROUND_HALF_EXTENT,
  type LevelConfig,
  LevelConfigSchema,
  type LevelPropSpawn,
  PLAYER_SPAWN_Y,
  type StaticLevelObject,
  type TriggerVolume,
  vec3Meters,
} from "@greyboxed/contracts";
import { buildArtDocument } from "./art-document";
import { resolveCollider, resolveVisual } from "./compile-geometry";
import {
  classifyNode,
  DEFAULT_PLATFORM_PERIOD_TICKS,
  type NodeClassification,
  readSceneMetadata,
  readWorldTransform,
} from "./convention";
import { parseRandomXz, parseVec3Like, readBoolean, readNumber, readString } from "./extras-parse";

export interface CompileLevelOptions {
  readonly levelId?: string;
}

export interface CompiledLevelResult {
  readonly level: LevelConfig;
  readonly warnings: readonly string[];
  readonly artDocument?: Document;
}

function collectSceneNodes(doc: Document): Node[] {
  const scene = doc.getRoot().getDefaultScene() ?? doc.getRoot().listScenes()[0];
  if (!scene) {
    throw new Error("glTF document contains no scenes to compile into a LevelConfig.");
  }
  const collected: Node[] = [];
  const visit = (node: Node): void => {
    collected.push(node);
    for (const child of node.listChildren()) {
      visit(child);
    }
  };
  for (const child of scene.listChildren()) {
    visit(child);
  }
  if (collected.length === 0) {
    throw new Error(
      "glTF default scene is empty; expected COL_*, TRIG_*, PLAT_*, PROP_*, or SPAWN_PLAYER nodes.",
    );
  }
  return collected;
}

function buildTravelOffsetFromFlat(
  rawExtras: Record<string, unknown>,
  warnings: string[],
  nodeName: string,
): { readonly x: number; readonly y: number; readonly z: number } {
  const axis = (readString(rawExtras, "gb_platform_axis") ?? "y").toLowerCase();
  const amplitude = readNumber(rawExtras, "gb_platform_amplitude") ?? 2;
  if (axis === "x") return { x: amplitude, y: 0, z: 0 };
  if (axis === "z") return { x: 0, y: 0, z: amplitude };
  if (axis !== "y") {
    warnings.push(`Node "${nodeName}" has unknown gb_platform_axis "${axis}"; defaulting to "y".`);
  }
  return { x: 0, y: amplitude, z: 0 };
}

function compilePlatformNode(
  node: Node,
  cls: NodeClassification,
  warnings: string[],
): KinematicPlatformSpec {
  const world = readWorldTransform(node);
  const collider = resolveCollider(node, cls, world.scale, warnings);
  const visual = resolveVisual(node, cls, collider, world.scale);
  const explicitOffset = parseVec3Like(cls.gbExtras?.["travelOffset"]);
  const travelOffset =
    explicitOffset ?? buildTravelOffsetFromFlat(cls.rawExtras, warnings, node.getName());
  const rawPeriod =
    readNumber(cls.gbExtras ?? {}, "periodTicks") ??
    readNumber(cls.rawExtras, "gb_platform_period") ??
    DEFAULT_PLATFORM_PERIOD_TICKS;
  const periodTicks = Math.max(2, Math.round(rawPeriod));
  return {
    id: entityId(cls.id),
    origin: world.position,
    travelOffset: vec3Meters(travelOffset.x, travelOffset.y, travelOffset.z),
    periodTicks,
    collider,
    visual,
  };
}

function compilePropNode(node: Node, cls: NodeClassification, warnings: string[]): LevelPropSpawn {
  const world = readWorldTransform(node);
  const collider = resolveCollider(node, cls, world.scale, warnings);
  const visual = resolveVisual(node, cls, collider, world.scale);
  const rawRandomXz = cls.gbExtras?.["randomXz"] ?? cls.rawExtras["gb_random_xz"];
  const randomXz = rawRandomXz !== undefined ? parseRandomXz(rawRandomXz) : undefined;
  if (rawRandomXz !== undefined && randomXz === undefined) {
    warnings.push(`Node "${node.getName()}" has invalid gb_random_xz; ignoring randomXz.`);
  }
  return {
    id: entityId(cls.id),
    position: world.position,
    ...(randomXz !== undefined ? { randomXz } : {}),
    collider,
    visual,
  };
}

function compileTriggerNode(
  node: Node,
  cls: NodeClassification,
  warnings: string[],
): TriggerVolume {
  const world = readWorldTransform(node);
  const collider = resolveCollider(node, cls, world.scale, warnings);
  if (cls.triggerKind === undefined) {
    warnings.push(
      `Trigger node "${node.getName()}" missing goal/hazard/checkpoint suffix or gb_trigger_kind; defaulting to "goal".`,
    );
  }
  const triggerOnce = readBoolean(cls.rawExtras, "gb_trigger_once");
  if (triggerOnce !== undefined) {
    warnings.push(
      `Trigger node "${node.getName()}" specifies gb_trigger_once=${String(triggerOnce)}, which LevelConfig ignores.`,
    );
  }
  return {
    id: entityId(cls.id),
    kind: cls.triggerKind ?? "goal",
    position: world.position,
    rotation: world.rotation,
    collider,
  };
}

function compileStaticNode(
  node: Node,
  cls: NodeClassification,
  warnings: string[],
): StaticLevelObject {
  const world = readWorldTransform(node);
  const collider = resolveCollider(node, cls, world.scale, warnings);
  const visual = resolveVisual(node, cls, collider, world.scale);
  return {
    id: entityId(cls.id),
    position: world.position,
    rotation: world.rotation,
    collider,
    visual,
  };
}

/** Compiles a glTF-Transform level `Document` into a validated {@link CompiledLevelResult}. */
export function compileLevelDocument(
  doc: Document,
  options: CompileLevelOptions = {},
): CompiledLevelResult {
  const warnings: string[] = [];
  const meta = readSceneMetadata(doc);
  const nodes = collectSceneNodes(doc);

  const staticObjects: StaticLevelObject[] = [];
  const props: LevelPropSpawn[] = [];
  const triggerVolumes: TriggerVolume[] = [];
  const kinematicPlatforms: KinematicPlatformSpec[] = [];
  const artNodes: Node[] = [];
  let playerSpawn: { x: number; y: number; z: number } | null = null;

  nodes.forEach((node, index) => {
    const cls = classifyNode(node, index);
    if (cls === null) {
      if (node.getMesh() !== null) {
        artNodes.push(node);
      }
      return;
    }
    if (cls.kind === "spawn") {
      const world = readWorldTransform(node);
      playerSpawn = { ...world.position };
    } else if (cls.kind === "static") {
      staticObjects.push(compileStaticNode(node, cls, warnings));
    } else if (cls.kind === "trigger") {
      triggerVolumes.push(compileTriggerNode(node, cls, warnings));
    } else if (cls.kind === "platform") {
      kinematicPlatforms.push(compilePlatformNode(node, cls, warnings));
    } else {
      props.push(compilePropNode(node, cls, warnings));
    }
  });

  if (playerSpawn === null) {
    warnings.push("No SPAWN_PLAYER node found; using default playerSpawn.");
  }

  const parsed = LevelConfigSchema.safeParse({
    id: options.levelId ?? meta.id ?? "compiled-level",
    groundHalfExtent: meta.groundHalfExtent ?? LEVEL_GROUND_HALF_EXTENT,
    gravityY: meta.gravityY ?? DEFAULT_GRAVITY_Y,
    playerSpawn: playerSpawn ?? { x: 0, y: PLAYER_SPAWN_Y, z: 0 },
    staticObjects,
    props,
    triggerVolumes,
    kinematicPlatforms,
  });

  if (!parsed.success) {
    const detail = parsed.error.issues
      .map((issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`)
      .join("; ");
    throw new Error(`Compiled glTF level failed LevelConfigSchema validation: ${detail}`);
  }

  const artDocument = buildArtDocument(artNodes);
  return {
    level: parsed.data,
    warnings,
    ...(artDocument !== undefined ? { artDocument } : {}),
  };
}
