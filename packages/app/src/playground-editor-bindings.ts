import type { EditorPlaygroundView } from "@greyboxed/render-three";
import type { AddObjectKind, EditorPresetId } from "./playground-editor-state";
import type { InspectorRefs } from "./playground-editor-ui";

export function getTestEl(doc: Document, testId: string): HTMLElement {
  const el = doc.querySelector<HTMLElement>(`[data-testid="${testId}"]`);
  if (el === null) {
    throw new Error(`Missing required element [data-testid="${testId}"]`);
  }
  return el;
}

export function getTestCanvas(doc: Document, testId: string): HTMLCanvasElement {
  const el = getTestEl(doc, testId);
  if (!(el instanceof HTMLCanvasElement)) {
    throw new Error(`Expected <canvas> for [data-testid="${testId}"]`);
  }
  return el;
}

function getTestTextarea(doc: Document, testId: string): HTMLTextAreaElement {
  const el = getTestEl(doc, testId);
  if (!(el instanceof HTMLTextAreaElement)) {
    throw new Error(`Expected <textarea> for [data-testid="${testId}"]`);
  }
  return el;
}

function getTestSelect(doc: Document, testId: string): HTMLSelectElement {
  const el = getTestEl(doc, testId);
  if (!(el instanceof HTMLSelectElement)) {
    throw new Error(`Expected <select> for [data-testid="${testId}"]`);
  }
  return el;
}

function getTestInput(doc: Document, testId: string): HTMLInputElement {
  const el = getTestEl(doc, testId);
  if (!(el instanceof HTMLInputElement)) {
    throw new Error(`Expected <input> for [data-testid="${testId}"]`);
  }
  return el;
}

export function collectInspectorRefs(doc: Document): InspectorRefs {
  return {
    entityList: getTestEl(doc, "entity-list"),
    selectedBody: getTestEl(doc, "selected-body"),
    spawnReadout: getTestEl(doc, "spawn-readout"),
    lintBadge: getTestEl(doc, "lint-badge"),
    lintList: getTestEl(doc, "lint-list"),
    schemaBadge: getTestEl(doc, "schema-badge"),
    jsonTextarea: getTestTextarea(doc, "json-textarea"),
    jsonStatus: getTestEl(doc, "json-status"),
    glbStatus: getTestEl(doc, "glb-status"),
    telemetryTick: getTestEl(doc, "telemetry-tick"),
    telemetryPos: getTestEl(doc, "telemetry-pos"),
    telemetrySpeed: getTestEl(doc, "telemetry-speed"),
    telemetryGrounded: getTestEl(doc, "telemetry-grounded"),
    telemetryEvent: getTestEl(doc, "telemetry-event"),
  };
}

function isPreset(value: string): value is EditorPresetId {
  return (
    value === "courtyard" ||
    value === "spiral-tower" ||
    value === "parkour-gauntlet" ||
    value === "crate-courtyard"
  );
}

interface ToolbarHandlers {
  readonly onAdd: (kind: AddObjectKind) => void;
  readonly onDelete: () => void;
  readonly onDuplicate: () => void;
  readonly onGridSnap: (step: 0.5 | 1.0) => void;
  readonly onGenerate: (preset: EditorPresetId, seedNumber: number) => void;
  readonly onSpawnNudgeY: (deltaSign: 1 | -1) => void;
  readonly onExport: () => void;
  readonly onImport: () => void;
  readonly onExportGlb: () => void;
  readonly onImportGlbFile: (file: File) => void;
  readonly onRoundTripTest: () => void;
}

export function bindToolbarControls(doc: Document, handlers: ToolbarHandlers): void {
  const addBindings: readonly (readonly [string, AddObjectKind])[] = [
    ["btn-add-platform", "platform"],
    ["btn-add-pillar", "pillar"],
    ["btn-add-box", "box"],
    ["btn-add-sphere", "sphere"],
    ["btn-add-crate", "crate"],
  ];
  for (const [testId, kind] of addBindings) {
    getTestEl(doc, testId).addEventListener("click", () => {
      handlers.onAdd(kind);
    });
  }
  getTestEl(doc, "btn-delete").addEventListener("click", handlers.onDelete);
  getTestEl(doc, "btn-duplicate").addEventListener("click", handlers.onDuplicate);
  getTestSelect(doc, "select-grid-snap").addEventListener("change", (event) => {
    const snap =
      event.target instanceof HTMLSelectElement && event.target.value === "1" ? 1.0 : 0.5;
    handlers.onGridSnap(snap);
  });
  getTestEl(doc, "btn-generate").addEventListener("click", () => {
    const presetVal = getTestSelect(doc, "select-preset").value;
    const seedVal = Number.parseInt(getTestInput(doc, "input-seed").value, 10);
    if (isPreset(presetVal)) {
      handlers.onGenerate(presetVal, Number.isFinite(seedVal) ? seedVal : 1);
    }
  });
  getTestEl(doc, "btn-spawn-y-plus").addEventListener("click", () => {
    handlers.onSpawnNudgeY(1);
  });
  getTestEl(doc, "btn-spawn-y-minus").addEventListener("click", () => {
    handlers.onSpawnNudgeY(-1);
  });
  getTestEl(doc, "btn-export-json").addEventListener("click", handlers.onExport);
  getTestEl(doc, "btn-import-json").addEventListener("click", handlers.onImport);
  const glbInput = getTestInput(doc, "input-import-glb");
  getTestEl(doc, "btn-import-glb").addEventListener("click", () => {
    glbInput.click();
  });
  glbInput.addEventListener("change", () => {
    const file = glbInput.files?.[0];
    if (file !== undefined) {
      handlers.onImportGlbFile(file);
    }
    glbInput.value = "";
  });
  getTestEl(doc, "btn-export-glb").addEventListener("click", handlers.onExportGlb);
  getTestEl(doc, "btn-roundtrip-glb").addEventListener("click", handlers.onRoundTripTest);
}

export function bindGlbDropZone(viewport: HTMLElement, onFile: (file: File) => void): void {
  viewport.addEventListener("dragover", (e) => {
    e.preventDefault();
    viewport.classList.add("drag-over");
  });
  viewport.addEventListener("dragleave", () => {
    viewport.classList.remove("drag-over");
  });
  viewport.addEventListener("drop", (e) => {
    e.preventDefault();
    viewport.classList.remove("drag-over");
    const file = e.dataTransfer?.files[0];
    if (file !== undefined) {
      onFile(file);
    }
  });
}

export function bindViewportPointer(
  canvas: HTMLCanvasElement,
  win: Window,
  view: EditorPlaygroundView,
  isEditMode: () => boolean,
  onPick: (id: string | null) => void,
): void {
  let pointerDown = false;
  let pointerMoved = false;
  let lastX = 0;
  let lastY = 0;

  canvas.addEventListener("pointerdown", (e) => {
    pointerDown = true;
    pointerMoved = false;
    lastX = e.clientX;
    lastY = e.clientY;
  });
  win.addEventListener("pointermove", (e) => {
    if (!pointerDown || !isEditMode()) {
      return;
    }
    const dx = e.clientX - lastX;
    const dy = e.clientY - lastY;
    if (Math.hypot(dx, dy) > 2) {
      pointerMoved = true;
    }
    lastX = e.clientX;
    lastY = e.clientY;
    view.orbit(-dx * 0.008, dy * 0.006);
  });
  win.addEventListener("pointerup", (e) => {
    if (!pointerDown) {
      return;
    }
    pointerDown = false;
    if (!pointerMoved && isEditMode()) {
      const rect = canvas.getBoundingClientRect();
      const ndcX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const ndcY = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      onPick(view.pickObjectAtNdc(ndcX, ndcY));
    }
  });
  canvas.addEventListener(
    "wheel",
    (e) => {
      if (isEditMode()) {
        e.preventDefault();
        view.zoom(e.deltaY * 0.012);
      }
    },
    { passive: false },
  );
}
