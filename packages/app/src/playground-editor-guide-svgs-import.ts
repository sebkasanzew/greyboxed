import {
  addCallout,
  addCheckbox,
  addPanelBar,
  addRect,
  addText,
  createSvgFrame,
} from "./playground-editor-svg-kit";

function buildBlenderExportSvg(doc: Document): SVGSVGElement {
  const svg = createSvgFrame(doc, 600, 224, "Blender 5 Export glTF 2.0 required settings");
  addRect(doc, svg, 0, 0, 600, 24, "#1e293b", { rx: 0 });
  addText(doc, svg, 12, 16, "File  →  Export  →  glTF 2.0 (.glb/.gltf)   [Right Sidebar]", {
    fill: "#fde68a",
    size: 10,
    weight: "700",
  });

  // Left checklist summary
  addRect(doc, svg, 10, 34, 240, 180, "#161b22", { stroke: "#334155" });
  addPanelBar(doc, svg, 10, 34, 240, "REQUIRED CHECKLIST (1–4)");
  const notes: readonly (readonly [string, string, string, string])[] = [
    ["1", "Format: glTF Binary (.glb)", "Single self-contained file", "#38bdf8"],
    ["2", "Custom Properties ON", "OFF by default in Blender 5", "#f59e0b"],
    ["3", "+Y Up ON", "Matches Three.js & Rapier", "#f59e0b"],
    ["4", "Apply Modifiers ON", "Bakes Mirror / Array / Bevel", "#38bdf8"],
  ];
  for (const [i, [num, title, subtitle, color]] of notes.entries()) {
    const ny = 74 + i * 34;
    addCallout(doc, svg, 28, ny, num, color);
    addText(doc, svg, 44, ny - 1, title, { fill: "#f8fafc", size: 9.8, weight: "700" });
    addText(doc, svg, 44, ny + 12, subtitle, { fill: "#94a3b8", size: 8.8 });
  }

  // Right-hand Blender Export glTF 2.0 settings sidebar mockup
  addRect(doc, svg, 264, 34, 326, 180, "#1b1f27", { stroke: "#475569", sw: 1.2 });
  addPanelBar(doc, svg, 264, 34, 326, "Blender Export glTF 2.0 — Settings", "#fb923c");

  addText(doc, svg, 276, 72, "Format", { fill: "#94a3b8", size: 9.5 });
  addRect(doc, svg, 336, 59, 212, 19, "#0f172a", { stroke: "#38bdf8", rx: 3, sw: 1.2 });
  addText(doc, svg, 344, 72, "glTF Binary (.glb)  ▾", {
    fill: "#e0f2fe",
    size: 9.8,
    weight: "700",
  });
  addCallout(doc, svg, 570, 68, "1", "#38bdf8");

  addText(doc, svg, 276, 98, "▾ Include  ▸  Data", { fill: "#cbd5e1", size: 9.4, weight: "700" });
  addCheckbox(doc, svg, 294, 114, "Custom Properties", true, "#f59e0b");
  addCallout(doc, svg, 570, 112, "2");

  addText(doc, svg, 276, 141, "▾ Transform", { fill: "#cbd5e1", size: 9.4, weight: "700" });
  addCheckbox(doc, svg, 294, 157, "+Y Up", true, "#f59e0b");
  addCallout(doc, svg, 570, 155, "3");

  addText(doc, svg, 276, 182, "▾ Data  ▸  Mesh", { fill: "#cbd5e1", size: 9.4, weight: "700" });
  addCheckbox(doc, svg, 294, 198, "Apply Modifiers", true, "#38bdf8");
  addCallout(doc, svg, 570, 196, "4", "#38bdf8");
  return svg;
}

function buildGodotExportSvg(doc: Document): SVGSVGElement {
  const svg = createSvgFrame(doc, 600, 224, "Godot 4 (4.8) Export As glTF 2.0 Scene guide");
  addRect(doc, svg, 0, 0, 600, 24, "#1e293b", { rx: 0 });
  addText(doc, svg, 12, 16, "Scene  →  Export As…  →  glTF 2.0 Scene…  (*.glb)", {
    fill: "#fde68a",
    size: 10,
    weight: "700",
  });

  addRect(doc, svg, 10, 34, 295, 180, "#161b22", { stroke: "#478cbf", sw: 1.2 });
  addPanelBar(doc, svg, 10, 34, 295, "EXPORT GLTF 2.0 DIALOG", "#7dd3fc");
  addText(doc, svg, 22, 74, "Path:", { fill: "#94a3b8", size: 9.5 });
  addRect(doc, svg, 58, 61, 224, 19, "#0f172a", { stroke: "#38bdf8", rx: 3 });
  addText(doc, svg, 65, 74, "res://levels/my-level.glb", { fill: "#e0f2fe", size: 9.4 });
  addCallout(doc, svg, 291, 70, "1", "#38bdf8");

  addCheckbox(doc, svg, 26, 105, "Binary format (.glb)", true, "#f59e0b");
  addCheckbox(doc, svg, 26, 130, "Export Visible Only", false);
  addCheckbox(doc, svg, 26, 155, "Export Node Metadata (gb_*)", true, "#f59e0b");
  addCallout(doc, svg, 291, 103, "2");
  addCallout(doc, svg, 291, 153, "3");

  addRect(doc, svg, 184, 180, 108, 22, "#0284c7", { stroke: "#38bdf8", rx: 3 });
  addText(doc, svg, 238, 195, "Save (.glb)", {
    fill: "#f8fafc",
    size: 9.8,
    weight: "700",
    anchor: "middle",
  });

  addRect(doc, svg, 318, 34, 272, 180, "#161b22", { stroke: "#334155" });
  addPanelBar(doc, svg, 318, 34, 272, "NAMING & METADATA CHECKLIST");
  const lines: readonly string[] = [
    "• SPAWN_PLAYER — player spawn point",
    "• COL_<id> — static collider mesh",
    "• TRIG_goal_<id> — goal volume",
    "• TRIG_hazard_<id> — hazard volume",
    "• TRIG_checkpoint_<id> — checkpoint",
    "• PLAT_<id> — moving platform",
    "• PROP_<id> — dynamic prop / .glb",
  ];
  for (let i = 0; i < lines.length; i += 1) {
    addText(doc, svg, 330, 74 + i * 20, lines[i] ?? "", { fill: "#cbd5e1", size: 9.4 });
  }
  return svg;
}

function buildUe5ExportSvg(doc: Document): SVGSVGElement {
  const svg = createSvgFrame(doc, 600, 224, "Unreal Engine 5 (5.9) glTF Exporter dialog guide");
  addRect(doc, svg, 0, 0, 600, 24, "#1e293b", { rx: 0 });
  addText(doc, svg, 12, 16, "Edit → Plugins → glTF Exporter  |  File → Export Selected → .glb", {
    fill: "#fde68a",
    size: 9.8,
    weight: "700",
  });

  addRect(doc, svg, 10, 34, 300, 180, "#161b22", { stroke: "#a855f7", sw: 1.2 });
  addPanelBar(doc, svg, 10, 34, 300, "GLTF EXPORT OPTIONS (UE5)", "#d8b4fe");
  addText(doc, svg, 22, 74, "Format:", { fill: "#94a3b8", size: 9.5 });
  addRect(doc, svg, 74, 61, 210, 19, "#0f172a", { stroke: "#38bdf8", rx: 3 });
  addText(doc, svg, 82, 74, "glTF Binary (.glb)", {
    fill: "#e0f2fe",
    size: 9.6,
    weight: "700",
  });
  addCallout(doc, svg, 296, 70, "1", "#38bdf8");

  addCheckbox(doc, svg, 26, 104, "Uniform Scale: 0.01 (100cm→1m)", true, "#f59e0b");
  addCheckbox(doc, svg, 26, 130, "Export Selected Actors Only", true);
  addCheckbox(doc, svg, 26, 156, "Use +Y Up Coordinate System", true, "#f59e0b");
  addCallout(doc, svg, 296, 102, "2");
  addCallout(doc, svg, 296, 154, "3");

  addText(doc, svg, 22, 191, "Plugin: enable 'glTF Exporter' in Edit → Plugins & restart.", {
    fill: "#94a3b8",
    size: 8.8,
  });

  addRect(doc, svg, 322, 34, 268, 180, "#161b22", { stroke: "#334155" });
  addPanelBar(doc, svg, 322, 34, 268, "ACTOR PREFIX CHECKLIST");
  const lines: readonly string[] = [
    "• Name actors cleanly in Outliner:",
    "  SPAWN_PLAYER, COL_*, TRIG_goal_*,",
    "  TRIG_hazard_*, TRIG_checkpoint_*,",
    "  PLAT_*, PROP_*.",
    "• UE5 converts cm→m automatically",
    "  via glTF Exporter.",
    "• Drop the .glb here to inspect &",
    "  playtest with live Rapier physics.",
  ];
  for (let i = 0; i < lines.length; i += 1) {
    addText(doc, svg, 334, 72 + i * 17.5, lines[i] ?? "", { fill: "#cbd5e1", size: 9.2 });
  }
  return svg;
}

export const IMPORT_GUIDE_CONTENT = {
  blender: {
    steps: [
      "Choose File → Export → glTF 2.0 (.glb/.gltf) and select Format: glTF Binary (.glb).",
      "REQUIRED: enable Include → Data → Custom Properties (off by default in Blender 5) so gb_* and extras survive.",
      "REQUIRED: enable Transform → +Y Up and Data → Mesh → Apply Modifiers.",
    ],
    buildSvg: buildBlenderExportSvg,
  },
  godot: {
    steps: [
      "Choose Scene → Export As… → glTF 2.0 Scene… in Godot 4 (4.8) and save with a .glb extension.",
      "Keep Binary format (.glb); to write node metadata into glTF extras, register GLTFDocumentExtension._export_node (see docs/LEVEL-AUTHORING.md).",
      "Confirm node prefixes (SPAWN_PLAYER, COL_*, TRIG_*, PLAT_*, PROP_*) before exporting — prefixes work out-of-the-box.",
    ],
    buildSvg: buildGodotExportSvg,
  },
  ue5: {
    steps: [
      "Enable Edit → Plugins → glTF Exporter and restart Unreal Engine 5 (5.9) if prompted.",
      "Select your level actors and run File → Export Selected… (or Export All…) with Save as type *.glb.",
      "Adjust glTF Export Options (100 cm → 1 m scale, +Y Up) and keep prefix labels exact.",
    ],
    buildSvg: buildUe5ExportSvg,
  },
} as const;
