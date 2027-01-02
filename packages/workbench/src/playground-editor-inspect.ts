import type { LevelConfigInput, Quat } from "@greyboxed/contracts";
import {
  DEFAULT_PLATFORM_COLOR_HEX,
  DEFAULT_PROP_COLOR_HEX,
  DEFAULT_STATIC_COLOR_HEX,
  formatNodeName,
  getDominantPlatformAxis,
  TRIGGER_COLORS_HEX,
} from "./level-gltf/convention";
import {
  type EditorDocumentState,
  type InspectedEntityKind,
  SPAWN_NODE_ID,
} from "./playground-editor-state";

type InputStatic = LevelConfigInput["staticObjects"][number];
type InputTrigger = NonNullable<LevelConfigInput["triggerVolumes"]>[number];
type InputPlatform = NonNullable<LevelConfigInput["kinematicPlatforms"]>[number];
type InputProp = LevelConfigInput["props"][number];
export type Vec3Like = { readonly x: number; readonly y: number; readonly z: number };
export type KvPair = readonly [string, string];

export interface InspectedEntity {
  readonly id: string;
  readonly kind: InspectedEntityKind;
  readonly category: string;
  readonly gltfName: string;
  readonly position: Vec3Like;
  readonly rotation?:
    | Quat
    | { readonly x: number; readonly y: number; readonly z: number; readonly w: number };
  readonly colliderSummary: string;
  readonly visualSummary: string;
  readonly details: readonly KvPair[];
  readonly customProperties: readonly KvPair[];
}

function toHexString(colorHex: number): string {
  return `#${colorHex.toString(16).padStart(6, "0")}`;
}

function formatNum(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(2);
}

function formatCollider(collider: InputStatic["collider"]): string {
  if (collider.shape === "box") {
    const h = collider.halfExtents;
    return `box half(${formatNum(h.x)}, ${formatNum(h.y)}, ${formatNum(h.z)})`;
  }
  if (collider.shape === "sphere") return `sphere r=${formatNum(collider.radius)}`;
  if (collider.shape === "capsule") {
    return `capsule r=${formatNum(collider.radius)}, hh=${formatNum(collider.halfHeight)}`;
  }
  const verts = Math.floor(collider.vertices.length / 3);
  const tris = Math.floor(collider.indices.length / 3);
  return `trimesh (${verts} verts, ${tris} tris)`;
}

function formatVisual(visual: InputStatic["visual"], fallbackHex: number): string {
  if (visual.shape === "glb") {
    const s = visual.scale ?? { x: 1, y: 1, z: 1 };
    return `glb ${visual.url} (scale ${formatNum(s.x)}, ${formatNum(s.y)}, ${formatNum(s.z)})`;
  }
  const hex = toHexString(visual.colorHex ?? fallbackHex);
  if (visual.shape === "box") {
    const h = visual.halfExtents;
    return `box ${hex} half(${formatNum(h.x)}, ${formatNum(h.y)}, ${formatNum(h.z)})`;
  }
  if (visual.shape === "sphere") return `sphere ${hex} r=${formatNum(visual.radius)}`;
  return `capsule ${hex} r=${formatNum(visual.radius)}, hh=${formatNum(visual.halfHeight)}`;
}

function resolveColorHex(visual: InputStatic["visual"], fallbackHex: number): number {
  return visual.shape === "glb" ? fallbackHex : (visual.colorHex ?? fallbackHex);
}

function inspectSpawn(position: Vec3Like): InspectedEntity {
  return {
    id: SPAWN_NODE_ID,
    kind: "spawn",
    category: "Player Spawn",
    gltfName: SPAWN_NODE_ID,
    position,
    colliderSummary: "n/a (spawn marker)",
    visualSummary: "Editor gizmo / cyan beacon in .glb",
    details: [],
    customProperties: [
      ["gb_kind", "spawn"],
      ["gb_id", "player"],
    ],
  };
}

function inspectStatic(obj: InputStatic): InspectedEntity {
  const color = resolveColorHex(obj.visual, DEFAULT_STATIC_COLOR_HEX);
  return {
    id: obj.id,
    kind: "static",
    category: "Static Collider",
    gltfName: formatNodeName("static", obj.id),
    position: obj.position,
    ...(obj.rotation !== undefined ? { rotation: obj.rotation } : {}),
    colliderSummary: formatCollider(obj.collider),
    visualSummary: formatVisual(obj.visual, DEFAULT_STATIC_COLOR_HEX),
    details: [],
    customProperties: [
      ["gb_kind", "static"],
      ["gb_id", obj.id],
      ["gb_collider", obj.collider.shape],
      ["gb_color", toHexString(color)],
    ],
  };
}

function inspectTrigger(trigger: InputTrigger): InspectedEntity {
  const hex = toHexString(TRIGGER_COLORS_HEX[trigger.kind]);
  return {
    id: trigger.id,
    kind: "trigger",
    category: `Trigger Volume (${trigger.kind})`,
    gltfName: formatNodeName("trigger", trigger.id, trigger.kind),
    position: trigger.position,
    ...(trigger.rotation !== undefined ? { rotation: trigger.rotation } : {}),
    colliderSummary: formatCollider(trigger.collider),
    visualSummary: `translucent ${hex}`,
    details: [["Trigger Kind", trigger.kind]],
    customProperties: [
      ["gb_kind", "trigger"],
      ["gb_id", trigger.id],
      ["gb_trigger_kind", trigger.kind],
      ["gb_collider", trigger.collider.shape],
      ["gb_color", hex],
    ],
  };
}

function inspectPlatform(plat: InputPlatform): InspectedEntity {
  const { axis, amplitude } = getDominantPlatformAxis(plat.travelOffset);
  const color = resolveColorHex(plat.visual, DEFAULT_PLATFORM_COLOR_HEX);
  const off = plat.travelOffset;
  return {
    id: plat.id,
    kind: "platform",
    category: "Kinematic Platform",
    gltfName: formatNodeName("platform", plat.id),
    position: plat.origin,
    colliderSummary: formatCollider(plat.collider),
    visualSummary: formatVisual(plat.visual, DEFAULT_PLATFORM_COLOR_HEX),
    details: [
      ["Travel Offset", `(${formatNum(off.x)}, ${formatNum(off.y)}, ${formatNum(off.z)}) m`],
      ["Period", `${plat.periodTicks} ticks`],
    ],
    customProperties: [
      ["gb_kind", "platform"],
      ["gb_id", plat.id],
      ["gb_collider", plat.collider.shape],
      ["gb_color", toHexString(color)],
      ["gb_platform_axis", axis],
      ["gb_platform_amplitude", String(amplitude)],
      ["gb_platform_period", String(plat.periodTicks)],
    ],
  };
}

function inspectProp(prop: InputProp): InspectedEntity {
  const color = resolveColorHex(prop.visual, DEFAULT_PROP_COLOR_HEX);
  const extras: [string, string][] = [
    ["gb_kind", "prop"],
    ["gb_id", prop.id],
    ["gb_collider", prop.collider.shape],
    ["gb_color", toHexString(color)],
  ];
  const details: KvPair[] = [];
  if (prop.visual.shape === "glb") extras.push(["gb_prop_url", prop.visual.url]);
  if (prop.randomXz !== undefined) {
    const r = prop.randomXz;
    extras.push(["gb_random_xz", JSON.stringify(r)]);
    details.push(["Random XZ", `x[${r.minX}..${r.maxX}] z[${r.minZ}..${r.maxZ}]`]);
  }
  return {
    id: prop.id,
    kind: "prop",
    category: prop.visual.shape === "glb" ? "Dynamic Prop (.glb)" : "Dynamic Prop",
    gltfName: formatNodeName("prop", prop.id),
    position: prop.position,
    colliderSummary: formatCollider(prop.collider),
    visualSummary: formatVisual(prop.visual, DEFAULT_PROP_COLOR_HEX),
    details,
    customProperties: extras,
  };
}

/** Resolves the currently selected entity in an {@link EditorDocumentState} for inspector display. */
export function resolveInspectedEntity(state: EditorDocumentState): InspectedEntity | null {
  const targetId = state.selectedId;
  if (targetId === null) return null;
  if (targetId === SPAWN_NODE_ID) {
    return inspectSpawn(state.draft.playerSpawn ?? { x: 0, y: 1.5, z: 0 });
  }
  const s = state.draft.staticObjects.find((obj) => obj.id === targetId);
  if (s !== undefined) return inspectStatic(s);
  const t = state.draft.triggerVolumes?.find((tr) => tr.id === targetId);
  if (t !== undefined) return inspectTrigger(t);
  const p = state.draft.kinematicPlatforms?.find((pl) => pl.id === targetId);
  if (p !== undefined) return inspectPlatform(p);
  const pr = state.draft.props.find((item) => item.id === targetId);
  return pr !== undefined ? inspectProp(pr) : null;
}
