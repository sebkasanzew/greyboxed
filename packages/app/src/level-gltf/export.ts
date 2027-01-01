import { type Buffer, Document, type Scene } from "@gltf-transform/core";
import type {
  KinematicPlatformSpec,
  LevelConfig,
  LevelPropSpawn,
  StaticLevelObject,
  TriggerVolume,
  VisualSpec,
} from "@greyboxed/contracts";
import {
  DEFAULT_PLATFORM_COLOR_HEX,
  DEFAULT_PROP_COLOR_HEX,
  DEFAULT_STATIC_COLOR_HEX,
  formatNodeName,
  LEVEL_GLTF_VERSION,
  TRIGGER_COLORS_HEX,
} from "./convention";
import { buildColliderMesh } from "./geometry-builders";
import { colorHexToLinearRgb, MaterialPalette } from "./geometry-materials";
import { buildSpawnBeaconMesh } from "./geometry-trimesh";

const SPAWN_COLOR_HEX = 0x22d3ee;

function toHexString(colorHex: number): string {
  return `#${colorHex.toString(16).padStart(6, "0")}`;
}

function visualColorHex(visual: VisualSpec, fallback: number): number {
  return visual.shape === "glb" ? fallback : visual.colorHex;
}

function dominantAxis(offset: { readonly x: number; readonly y: number; readonly z: number }): {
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

function buildTriggerEmissive(colorHex: number): readonly [number, number, number] {
  const [r, g, b] = colorHexToLinearRgb(colorHex);
  return [r * 0.35, g * 0.35, b * 0.35];
}

function attachStaticNode(
  doc: Document,
  scene: Scene,
  buffer: Buffer,
  palette: MaterialPalette,
  obj: StaticLevelObject,
): void {
  const name = formatNodeName("static", obj.id);
  const colorHex = visualColorHex(obj.visual, DEFAULT_STATIC_COLOR_HEX);
  const mat = palette.get(colorHex, { roughness: 0.78 });
  const mesh = buildColliderMesh(doc, buffer, name, obj.collider, mat);
  const node = doc
    .createNode(name)
    .setMesh(mesh)
    .setTranslation([obj.position.x, obj.position.y, obj.position.z])
    .setRotation([obj.rotation.x, obj.rotation.y, obj.rotation.z, obj.rotation.w])
    .setExtras({
      gb_kind: "static",
      gb_id: obj.id,
      gb_collider: obj.collider.shape,
      gb_color: toHexString(colorHex),
      greyboxed: {
        kind: "static",
        id: obj.id,
        collider: obj.collider,
        visual: obj.visual,
      },
    });
  scene.addChild(node);
}

function attachTriggerNode(
  doc: Document,
  scene: Scene,
  buffer: Buffer,
  palette: MaterialPalette,
  trigger: TriggerVolume,
): void {
  const name = formatNodeName("trigger", trigger.id, trigger.kind);
  const colorHex = TRIGGER_COLORS_HEX[trigger.kind];
  const mat = palette.get(colorHex, {
    alpha: 0.35,
    roughness: 0.3,
    doubleSided: true,
    emissiveFactor: buildTriggerEmissive(colorHex),
  });
  const mesh = buildColliderMesh(doc, buffer, name, trigger.collider, mat);
  const node = doc
    .createNode(name)
    .setMesh(mesh)
    .setTranslation([trigger.position.x, trigger.position.y, trigger.position.z])
    .setRotation([trigger.rotation.x, trigger.rotation.y, trigger.rotation.z, trigger.rotation.w])
    .setExtras({
      gb_kind: "trigger",
      gb_id: trigger.id,
      gb_trigger_kind: trigger.kind,
      gb_collider: trigger.collider.shape,
      gb_color: toHexString(colorHex),
      greyboxed: {
        kind: "trigger",
        id: trigger.id,
        triggerKind: trigger.kind,
        collider: trigger.collider,
      },
    });
  scene.addChild(node);
}

function attachPlatformNode(
  doc: Document,
  scene: Scene,
  buffer: Buffer,
  palette: MaterialPalette,
  plat: KinematicPlatformSpec,
): void {
  const name = formatNodeName("platform", plat.id);
  const colorHex = visualColorHex(plat.visual, DEFAULT_PLATFORM_COLOR_HEX);
  const mat = palette.get(colorHex, { roughness: 0.45 });
  const mesh = buildColliderMesh(doc, buffer, name, plat.collider, mat);
  const { axis, amplitude } = dominantAxis(plat.travelOffset);
  const node = doc
    .createNode(name)
    .setMesh(mesh)
    .setTranslation([plat.origin.x, plat.origin.y, plat.origin.z])
    .setExtras({
      gb_kind: "platform",
      gb_id: plat.id,
      gb_collider: plat.collider.shape,
      gb_color: toHexString(colorHex),
      gb_platform_axis: axis,
      gb_platform_amplitude: amplitude,
      gb_platform_period: plat.periodTicks,
      greyboxed: {
        kind: "platform",
        id: plat.id,
        travelOffset: plat.travelOffset,
        periodTicks: plat.periodTicks,
        collider: plat.collider,
        visual: plat.visual,
      },
    });
  scene.addChild(node);
}

function attachPropNode(
  doc: Document,
  scene: Scene,
  buffer: Buffer,
  palette: MaterialPalette,
  prop: LevelPropSpawn,
): void {
  const name = formatNodeName("prop", prop.id);
  const colorHex = visualColorHex(prop.visual, DEFAULT_PROP_COLOR_HEX);
  const mat = palette.get(colorHex, { roughness: 0.55 });
  const mesh = buildColliderMesh(doc, buffer, name, prop.collider, mat);
  const flatExtras: Record<string, unknown> = {
    gb_kind: "prop",
    gb_id: prop.id,
    gb_collider: prop.collider.shape,
    gb_color: toHexString(colorHex),
  };
  if (prop.visual.shape === "glb") {
    flatExtras["gb_prop_url"] = prop.visual.url;
  }
  if (prop.randomXz !== undefined) {
    flatExtras["gb_random_xz"] = JSON.stringify(prop.randomXz);
  }
  const node = doc
    .createNode(name)
    .setMesh(mesh)
    .setTranslation([prop.position.x, prop.position.y, prop.position.z])
    .setExtras({
      ...flatExtras,
      greyboxed: {
        kind: "prop",
        id: prop.id,
        ...(prop.randomXz !== undefined ? { randomXz: prop.randomXz } : {}),
        collider: prop.collider,
        visual: prop.visual,
      },
    });
  scene.addChild(node);
}

export function exportLevelDocument(level: LevelConfig): Document {
  const doc = new Document();
  doc.getRoot().getAsset().generator = "greyboxed-level-exporter/1.0";
  const buffer = doc.createBuffer("level");
  const scene = doc.createScene(level.id);
  doc.getRoot().setDefaultScene(scene);

  scene.setExtras({
    gb_id: level.id,
    gb_ground_half_extent: level.groundHalfExtent,
    gb_gravity_y: level.gravityY,
    greyboxed: {
      version: LEVEL_GLTF_VERSION,
      id: level.id,
      groundHalfExtent: level.groundHalfExtent,
      gravityY: level.gravityY,
    },
  });

  const palette = new MaterialPalette(doc);

  const spawnRgb = colorHexToLinearRgb(SPAWN_COLOR_HEX);
  const spawnMat = palette.get(SPAWN_COLOR_HEX, {
    roughness: 0.25,
    emissiveFactor: [spawnRgb[0] * 0.45, spawnRgb[1] * 0.45, spawnRgb[2] * 0.45],
  });
  const spawnMesh = buildSpawnBeaconMesh(doc, buffer, "SPAWN_PLAYER", spawnMat);
  const spawnNode = doc
    .createNode(formatNodeName("spawn", "player"))
    .setMesh(spawnMesh)
    .setTranslation([level.playerSpawn.x, level.playerSpawn.y, level.playerSpawn.z])
    .setExtras({
      gb_kind: "spawn",
      gb_id: "player",
      greyboxed: { kind: "spawn" },
    });
  scene.addChild(spawnNode);

  for (const obj of level.staticObjects) {
    attachStaticNode(doc, scene, buffer, palette, obj);
  }
  for (const trigger of level.triggerVolumes) {
    attachTriggerNode(doc, scene, buffer, palette, trigger);
  }
  for (const plat of level.kinematicPlatforms) {
    attachPlatformNode(doc, scene, buffer, palette, plat);
  }
  for (const prop of level.props) {
    attachPropNode(doc, scene, buffer, palette, prop);
  }

  return doc;
}
