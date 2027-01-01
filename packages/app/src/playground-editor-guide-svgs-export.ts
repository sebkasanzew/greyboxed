import {
  addCallout,
  addPanelBar,
  addRect,
  addText,
  createSvgFrame,
} from "./playground-editor-svg-kit";

const OUTLINER_NODES: readonly (readonly [string, string])[] = [
  ["SPAWN_PLAYER", "#22d3ee"],
  ["COL_ground", "#94a3b8"],
  ["COL_goal-dais", "#94a3b8"],
  ["TRIG_goal_summit", "#34d399"],
  ["PLAT_elevator", "#38bdf8"],
  ["PROP_crate-hero", "#fbbf24"],
];

function drawOutlinerRows(
  doc: Document,
  svg: SVGSVGElement,
  x: number,
  y: number,
  w: number,
  selectedIndex: number,
): void {
  for (const [i, [name, color]] of OUTLINER_NODES.entries()) {
    const rowY = y + i * 17;
    const isSelected = i === selectedIndex;
    if (isSelected) {
      addRect(doc, svg, x + 4, rowY - 10, w - 8, 15, "#1e3a5f", { stroke: "#f97316", rx: 2 });
    }
    addRect(doc, svg, x + 8, rowY - 5.5, 6, 6, color, { rx: 1 });
    addText(doc, svg, x + 19, rowY + 0.5, name, {
      fill: isSelected ? "#fde68a" : "#cbd5e1",
      size: 9.2,
    });
  }
}

function drawKeyValueRows(
  doc: Document,
  svg: SVGSVGElement,
  x: number,
  startY: number,
  keyW: number,
  valW: number,
  rowStep: number,
  rows: readonly (readonly [string, string])[],
  valColor: string,
): void {
  for (const [i, [k, v]] of rows.entries()) {
    const rowY = startY + i * rowStep;
    addRect(doc, svg, x, rowY - 11, keyW, 17, "#0f172a", { stroke: "#334155", rx: 2 });
    addText(doc, svg, x + 6, rowY + 1, k, { fill: "#7dd3fc", size: 9.2 });
    addRect(doc, svg, x + keyW + 6, rowY - 11, valW, 17, "#0f172a", { stroke: "#475569", rx: 2 });
    addText(doc, svg, x + keyW + 12, rowY + 1, v, { fill: valColor, size: 9.2 });
  }
}

function buildBlenderImportSvg(doc: Document): SVGSVGElement {
  const svg = createSvgFrame(doc, 600, 198, "Blender 5 import and Custom Properties guide");
  addRect(doc, svg, 0, 0, 600, 24, "#1e293b", { rx: 0 });
  addText(doc, svg, 12, 16, "File  →  Import  →  glTF 2.0 (.glb/.gltf)", {
    fill: "#fde68a",
    size: 10,
    weight: "700",
  });
  addCallout(doc, svg, 278, 12, "1");

  addRect(doc, svg, 10, 34, 195, 154, "#161b22", { stroke: "#334155" });
  addPanelBar(doc, svg, 10, 34, 195, "OUTLINER (Scene Collection)");
  drawOutlinerRows(doc, svg, 12, 72, 191, 4);
  addCallout(doc, svg, 198, 44, "2", "#38bdf8");

  addRect(doc, svg, 215, 34, 30, 154, "#111827", { stroke: "#334155" });
  for (let i = 0; i < 6; i += 1) {
    const isObjTab = i === 2;
    addRect(doc, svg, 221, 44 + i * 22, 18, 16, isObjTab ? "#ea580c" : "#334155", { rx: 3 });
  }
  addRect(doc, svg, 225, 92, 10, 8, "none", { stroke: "#fff", rx: 1, sw: 1.4 });
  addCallout(doc, svg, 230, 106, "3", "#f97316");

  addRect(doc, svg, 250, 34, 340, 154, "#161b22", { stroke: "#ea580c", sw: 1.2 });
  addPanelBar(doc, svg, 250, 34, 340, "Object Properties  ▸  Custom Properties", "#fb923c");
  drawKeyValueRows(
    doc,
    svg,
    260,
    72,
    146,
    166,
    21,
    [
      ["gb_kind", '"platform"'],
      ["gb_collider", '"box"'],
      ["gb_platform_axis", '"y"'],
      ["gb_platform_amplitude", "1.4"],
      ["gb_platform_period", "180"],
    ],
    "#fde68a",
  );
  addText(doc, svg, 260, 180, "Tip: Select any node to copy its exact gb_* keys from Inspector.", {
    fill: "#94a3b8",
    size: 8.8,
  });
  return svg;
}

function buildGodotImportSvg(doc: Document): SVGSVGElement {
  const svg = createSvgFrame(doc, 600, 198, "Godot 4 (4.8) import and Node Metadata guide");
  addRect(doc, svg, 0, 0, 600, 24, "#1e293b", { rx: 0 });
  addText(doc, svg, 12, 16, "FileSystem: res://levels/courtyard.glb  →  New Inherited Scene", {
    fill: "#fde68a",
    size: 10,
    weight: "700",
  });
  addCallout(doc, svg, 430, 12, "1");

  addRect(doc, svg, 10, 34, 215, 154, "#161b22", { stroke: "#334155" });
  addPanelBar(doc, svg, 10, 34, 215, "SCENE TREE (Node3D)");
  drawOutlinerRows(doc, svg, 12, 72, 211, 3);
  addCallout(doc, svg, 215, 44, "2", "#38bdf8");

  addRect(doc, svg, 236, 34, 354, 154, "#161b22", { stroke: "#478cbf", sw: 1.2 });
  addPanelBar(doc, svg, 236, 34, 354, "INSPECTOR  ▸  Node  ▸  Metadata", "#7dd3fc");
  drawKeyValueRows(
    doc,
    svg,
    246,
    74,
    138,
    188,
    22,
    [
      ["gb_kind", '"trigger"'],
      ["gb_trigger_kind", '"goal"'],
      ["gb_collider", '"box"'],
      ["gb_color", '"#10b981"'],
    ],
    "#6ee7b7",
  );
  addRect(doc, svg, 246, 156, 118, 22, "#0c4a6e", { stroke: "#38bdf8", rx: 3 });
  addText(doc, svg, 305, 171, "+ Add Metadata", {
    fill: "#e0f2fe",
    size: 9.2,
    weight: "700",
    anchor: "middle",
  });
  addCallout(doc, svg, 578, 44, "3", "#478cbf");
  return svg;
}

function buildUe5ImportSvg(doc: Document): SVGSVGElement {
  const svg = createSvgFrame(doc, 600, 198, "Unreal Engine 5 (5.9) Interchange glTF import guide");
  addRect(doc, svg, 0, 0, 600, 24, "#1e293b", { rx: 0 });
  addText(doc, svg, 12, 16, "Content Drawer → Import → Courtyard.glb (Interchange / glTF)", {
    fill: "#fde68a",
    size: 10,
    weight: "700",
  });
  addCallout(doc, svg, 440, 12, "1");

  addRect(doc, svg, 10, 34, 215, 154, "#161b22", { stroke: "#334155" });
  addPanelBar(doc, svg, 10, 34, 215, "WORLD OUTLINER (Actors)");
  drawOutlinerRows(doc, svg, 12, 72, 211, 1);
  addCallout(doc, svg, 215, 44, "2", "#38bdf8");

  addRect(doc, svg, 236, 34, 354, 154, "#161b22", { stroke: "#a855f7", sw: 1.2 });
  addPanelBar(doc, svg, 236, 34, 354, "DETAILS  ▸  Scale & Actor Notes", "#d8b4fe");
  addText(doc, svg, 248, 72, "Scale: 100 cm (UE5)  =  1.0 m (glTF / greyboxed)", {
    fill: "#fde68a",
    size: 10,
    weight: "700",
  });
  addText(doc, svg, 248, 94, "• Place imported meshes at (0, 0, 0) in your Level.", {
    fill: "#cbd5e1",
    size: 9.5,
  });
  addText(doc, svg, 248, 113, "• Preserve exact actor labels: COL_*, TRIG_goal_*,", {
    fill: "#cbd5e1",
    size: 9.5,
  });
  addText(doc, svg, 258, 128, "PLAT_*, PROP_*, and SPAWN_PLAYER.", {
    fill: "#7dd3fc",
    size: 9.5,
    weight: "700",
  });
  addText(doc, svg, 248, 149, "• Note: UE5 glTF exporters may drop custom extras;", {
    fill: "#fca5a5",
    size: 9.2,
  });
  addText(doc, svg, 258, 165, "prefixes still compile colliders, triggers & spawn!", {
    fill: "#cbd5e1",
    size: 9.2,
  });
  addCallout(doc, svg, 578, 44, "3", "#a855f7");
  return svg;
}

export const EXPORT_GUIDE_CONTENT = {
  blender: {
    steps: [
      "Open Blender 5 (5.3 / 5.2 LTS) and choose File → Import → glTF 2.0 (.glb/.gltf).",
      "In the Outliner, move/scale SPAWN_PLAYER, COL_*, TRIG_*, PLAT_*, and PROP_* nodes freely (1 unit = 1 m).",
      "Open Object Properties (orange square) → Custom Properties to inspect or edit gb_* keys.",
    ],
    buildSvg: buildBlenderImportSvg,
  },
  godot: {
    steps: [
      "Drop the exported .glb into res://levels/ inside your Godot 4 (4.8) project.",
      "Right-click the .glb → New Inherited Scene to inspect the Node3D hierarchy.",
      "Map glTF extras to Node Metadata via GLTFDocumentExtension._import_node (see docs/LEVEL-AUTHORING.md) to edit gb_* in Inspector.",
    ],
    buildSvg: buildGodotImportSvg,
  },
  ue5: {
    steps: [
      "Open Content Drawer → Import and pick the exported .glb (UE 5.9 Interchange / glTF).",
      "Place the imported meshes in your Level at origin (100 cm in UE5 = 1 m in greyboxed).",
      "Keep exact actor names in Outliner: SPAWN_PLAYER, COL_*, TRIG_*, PLAT_*, PROP_*.",
    ],
    buildSvg: buildUe5ImportSvg,
  },
} as const;
