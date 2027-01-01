import type {
  EditorCameraPreset,
  EditorDebugOverlays,
  EditorPlaygroundView,
} from "@greyboxed/render-three";
import type { GuidedDialogRefs } from "./playground-editor-guides";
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

function getTestDialog(doc: Document, testId: string): HTMLDialogElement {
  const el = getTestEl(doc, testId);
  if (!(el instanceof HTMLDialogElement)) {
    throw new Error(`Expected <dialog> for [data-testid="${testId}"]`);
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

export function getTestSelect(doc: Document, testId: string): HTMLSelectElement {
  const el = getTestEl(doc, testId);
  if (!(el instanceof HTMLSelectElement)) {
    throw new Error(`Expected <select> for [data-testid="${testId}"]`);
  }
  return el;
}

export function getTestInput(doc: Document, testId: string): HTMLInputElement {
  const el = getTestEl(doc, testId);
  if (!(el instanceof HTMLInputElement)) {
    throw new Error(`Expected <input> for [data-testid="${testId}"]`);
  }
  return el;
}

export function collectInspectorRefs(doc: Document): InspectorRefs {
  return {
    sourceReadout: getTestEl(doc, "source-readout"),
    countsGrid: getTestEl(doc, "counts-grid"),
    entityList: getTestEl(doc, "entity-list"),
    selectedBody: getTestEl(doc, "selected-body"),
    lintBadge: getTestEl(doc, "lint-badge"),
    lintList: getTestEl(doc, "lint-list"),
    schemaBadge: getTestEl(doc, "schema-badge"),
    jsonTextarea: getTestTextarea(doc, "json-textarea"),
    copyJsonBtn: getTestEl(doc, "btn-copy-json"),
    glbStatus: getTestEl(doc, "glb-status"),
    telemetryTick: getTestEl(doc, "telemetry-tick"),
    telemetryPos: getTestEl(doc, "telemetry-pos"),
    telemetrySpeed: getTestEl(doc, "telemetry-speed"),
    telemetryGrounded: getTestEl(doc, "telemetry-grounded"),
    telemetryEvent: getTestEl(doc, "telemetry-event"),
  };
}

export function collectDialogRefs(doc: Document): GuidedDialogRefs {
  return {
    exportDialog: getTestDialog(doc, "dialog-export-glb"),
    importDialog: getTestDialog(doc, "dialog-import-glb"),
    exportTabs: getTestEl(doc, "export-tool-tabs"),
    importTabs: getTestEl(doc, "import-tool-tabs"),
    exportGuideBody: getTestEl(doc, "export-guide-body"),
    importGuideBody: getTestEl(doc, "import-guide-body"),
    exportCli: getTestEl(doc, "export-cli-cmd"),
    importCli: getTestEl(doc, "import-cli-cmd"),
    exportCopyCliBtn: getTestEl(doc, "btn-copy-export-cli"),
    importCopyCliBtn: getTestEl(doc, "btn-copy-import-cli"),
    exportDownloadBtn: getTestEl(doc, "btn-download-glb"),
    exportRoundTripBtn: getTestEl(doc, "btn-roundtrip-glb"),
    exportStatus: getTestEl(doc, "export-dialog-status"),
    importStatus: getTestEl(doc, "import-dialog-status"),
    importDropzone: getTestEl(doc, "import-dropzone"),
    importFileBtn: getTestEl(doc, "btn-choose-glb"),
    importJsonBtn: getTestEl(doc, "btn-choose-json"),
  };
}

interface ToolbarHandlers {
  readonly onSelectLevel: (levelId: string) => void;
  readonly onCameraPreset: (preset: EditorCameraPreset) => void;
  readonly onToggleOverlay: (partial: Partial<EditorDebugOverlays>) => void;
  readonly onOpenImport: () => void;
  readonly onOpenExport: () => void;
  readonly onImportGlbFile: (file: File) => void;
  readonly onImportJsonFile: (file: File) => void;
  readonly onCopyJson: () => void;
}

export function bindToolbarControls(doc: Document, handlers: ToolbarHandlers): void {
  const select = getTestSelect(doc, "select-level");
  select.addEventListener("change", () => {
    handlers.onSelectLevel(select.value);
  });

  const presets: readonly (readonly [string, EditorCameraPreset])[] = [
    ["btn-cam-orbit", "orbit"],
    ["btn-cam-topdown", "top-down"],
    ["btn-cam-focus", "focus"],
  ];
  for (const [testId, preset] of presets) {
    getTestEl(doc, testId).addEventListener("click", () => {
      handlers.onCameraPreset(preset);
    });
  }

  const overlays: readonly (readonly [string, keyof EditorDebugOverlays])[] = [
    ["toggle-grid", "grid"],
    ["toggle-spawn", "spawn"],
    ["toggle-triggers", "triggers"],
  ];
  for (const [testId, key] of overlays) {
    const checkbox = getTestInput(doc, testId);
    checkbox.addEventListener("change", () => {
      handlers.onToggleOverlay({ [key]: checkbox.checked });
    });
  }

  getTestEl(doc, "btn-open-import").addEventListener("click", handlers.onOpenImport);
  getTestEl(doc, "btn-open-export").addEventListener("click", handlers.onOpenExport);
  getTestEl(doc, "btn-copy-json").addEventListener("click", handlers.onCopyJson);

  const glbInput = getTestInput(doc, "input-import-glb");
  glbInput.addEventListener("change", () => {
    const file = glbInput.files?.[0];
    if (file !== undefined) handlers.onImportGlbFile(file);
    glbInput.value = "";
  });

  const jsonInput = getTestInput(doc, "input-import-json");
  jsonInput.addEventListener("change", () => {
    const file = jsonInput.files?.[0];
    if (file !== undefined) handlers.onImportJsonFile(file);
    jsonInput.value = "";
  });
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
    if (file !== undefined) onFile(file);
  });
}

export function bindViewportPointer(
  canvas: HTMLCanvasElement,
  win: Window,
  view: EditorPlaygroundView,
  isInspectMode: () => boolean,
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
    if (!pointerDown || !isInspectMode()) return;
    const dx = e.clientX - lastX;
    const dy = e.clientY - lastY;
    if (Math.hypot(dx, dy) > 2) pointerMoved = true;
    lastX = e.clientX;
    lastY = e.clientY;
    view.orbit(-dx * 0.008, dy * 0.006);
  });
  win.addEventListener("pointerup", (e) => {
    if (!pointerDown) return;
    pointerDown = false;
    if (!pointerMoved && isInspectMode()) {
      const rect = canvas.getBoundingClientRect();
      const ndcX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const ndcY = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      onPick(view.pickObjectAtNdc(ndcX, ndcY));
    }
  });
  canvas.addEventListener(
    "wheel",
    (e) => {
      if (isInspectMode()) {
        e.preventDefault();
        view.zoom(e.deltaY * 0.012);
      }
    },
    { passive: false },
  );
}
