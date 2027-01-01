import { DEFAULT_LEVEL_CONFIG, parseClientEnv } from "@greyboxed/contracts";
import type { EditorMode, EditorPlaygroundView } from "@greyboxed/render-three";
import type { RoundTripReport } from "./level-gltf/browser-io";
import type { SpatialLintFinding } from "./level-spatial-lint";
import {
  bindGlbDropZone,
  bindToolbarControls,
  bindViewportPointer,
  collectDialogRefs,
  collectInspectorRefs,
  getTestCanvas,
  getTestEl,
  getTestInput,
  getTestSelect,
} from "./playground-editor-bindings";
import { createGlbActionHandlers } from "./playground-editor-glb";
import { copyTextWithFeedback, createGuidedDialogsController } from "./playground-editor-guides";
import {
  createInitialEditorState,
  type EditorDocumentState,
  loadBuiltinLevel,
  selectEntity,
} from "./playground-editor-state";
import { createPlaytestRunner, type PlaytestRunner } from "./playground-editor-telemetry";
import { populateLevelSelect, renderEditorSidebar } from "./playground-editor-ui";

interface EditorSpikeState {
  readonly mode: EditorMode;
  readonly levelId: string;
  readonly selectedId: string | null;
  readonly objectCount: number;
  readonly propCount: number;
  readonly triggerCount: number;
  readonly platformCount: number;
  readonly schemaValid: boolean;
  readonly lintFindings: readonly SpatialLintFinding[];
  readonly playtestTick: number;
  readonly playerPosition: { readonly x: number; readonly y: number; readonly z: number } | null;
  readonly exportedJson: string;
  readonly lastGlbReport: RoundTripReport | null;
}

declare global {
  interface Window {
    __EDITOR_SPIKE_STATE__?: EditorSpikeState;
  }
}

async function bootEditorPlayground(): Promise<void> {
  const doc = document;
  const env = parseClientEnv(import.meta.env);
  const canvas = getTestCanvas(doc, "editor-canvas");
  const viewport = getTestEl(doc, "editor-viewport");
  const refs = collectInspectorRefs(doc);
  const dialogRefs = collectDialogRefs(doc);
  const levelSelect = getTestSelect(doc, "select-level");

  let state: EditorDocumentState = createInitialEditorState();
  let mode: EditorMode = "inspect";
  let runner: PlaytestRunner | null = null;
  let playtestTick = 0;
  let playerPosition: { readonly x: number; readonly y: number; readonly z: number } | null = null;
  let lastGlbReport: RoundTripReport | null = null;

  populateLevelSelect(doc, levelSelect, state.draft.id);

  const { createEditorPlaygroundView } = await import("@greyboxed/render-three");
  const view: EditorPlaygroundView = await createEditorPlaygroundView({
    canvas,
    level: state.parsed ?? DEFAULT_LEVEL_CONFIG,
    backend: env.VITE_RENDER_BACKEND,
  });

  const publishWindowState = (): void => {
    const { staticObjects, props, triggerVolumes = [], kinematicPlatforms = [] } = state.draft;
    window["__EDITOR_SPIKE_STATE__"] = {
      mode,
      levelId: state.draft.id,
      selectedId: state.selectedId,
      objectCount: staticObjects.length,
      propCount: props.length,
      triggerCount: triggerVolumes.length,
      platformCount: kinematicPlatforms.length,
      schemaValid: state.schemaValid,
      lintFindings: state.lintFindings,
      playtestTick,
      playerPosition,
      exportedJson: state.exportedJson,
      lastGlbReport,
    };
  };

  const syncUi = (syncScene = true): void => {
    if (syncScene && state.parsed !== null) {
      view.setLevel(state.parsed);
    }
    view.setSelectedId(state.selectedId);
    renderEditorSidebar(doc, refs, state, (id) => {
      state = selectEntity(state, id);
      syncUi(false);
    });
    publishWindowState();
  };

  const dialogs = createGuidedDialogsController(doc, dialogRefs, {
    onDownloadGlb: () => void glbActions.exportGlb(),
    onRoundTrip: () => void glbActions.roundTrip(),
    onPickGlb: () => {
      getTestInput(doc, "input-import-glb").click();
    },
    onPickJson: () => {
      getTestInput(doc, "input-import-json").click();
    },
    onDropFile: (file) => void handleIncomingFile(file),
  });

  const glbActions = createGlbActionHandlers({
    getState: () => state,
    setState: (next) => {
      state = next;
    },
    setReport: (report) => {
      lastGlbReport = report;
    },
    setStatus: (text) => {
      refs.glbStatus.textContent = text;
      dialogs.setExportStatus(text);
      dialogs.setImportStatus(text);
    },
    syncUi,
    publish: publishWindowState,
  });

  const handleIncomingFile = async (file: File): Promise<void> => {
    if (file.name.toLowerCase().endsWith(".json")) {
      await glbActions.importJsonFile(file);
    } else {
      await glbActions.importGlb(file);
    }
    if (state.parsed !== null && state.sourceLabel !== `builtin:${levelSelect.value}`) {
      dialogs.closeAll();
    }
  };

  const enterPlaytest = async (): Promise<void> => {
    if (state.parsed === null) {
      refs.glbStatus.textContent = "Schema invalid: cannot playtest level.";
      return;
    }
    mode = "playtest";
    playtestTick = 0;
    toggleBtn.textContent = "Back to Inspect";
    runner = await createPlaytestRunner(state.draft, window, view, refs);
    view.setMode("playtest");
    publishWindowState();
  };

  const exitPlaytest = (): void => {
    mode = "inspect";
    toggleBtn.textContent = "Playtest";
    runner?.dispose();
    runner = null;
    view.setMode("inspect");
    publishWindowState();
  };

  bindToolbarControls(doc, {
    onSelectLevel: (levelId) => {
      if (mode === "playtest") exitPlaytest();
      state = loadBuiltinLevel(state, levelId);
      refs.glbStatus.textContent = `Loaded built-in level "${levelId}".`;
      syncUi(true);
    },
    onCameraPreset: (preset) => {
      view.setCameraPreset(preset);
    },
    onToggleOverlay: (partial) => {
      view.setDebugOverlays(partial);
    },
    onOpenImport: () => {
      dialogs.openImport(state.draft.id);
    },
    onOpenExport: () => {
      dialogs.openExport(state.draft.id);
    },
    onImportGlbFile: (file) => void handleIncomingFile(file),
    onImportJsonFile: (file) => void handleIncomingFile(file),
    onCopyJson: () => {
      void copyTextWithFeedback(state.exportedJson, refs.copyJsonBtn, "Copy JSON");
    },
  });

  bindGlbDropZone(viewport, (file) => void handleIncomingFile(file));

  const toggleBtn = getTestEl(doc, "btn-toggle-playtest");
  toggleBtn.addEventListener("click", () => {
    if (mode === "inspect") void enterPlaytest();
    else exitPlaytest();
  });

  bindViewportPointer(
    canvas,
    window,
    view,
    () => mode === "inspect",
    (hit) => {
      state = selectEntity(state, hit);
      syncUi(false);
    },
  );

  const syncSize = (): void => {
    view.resize(Math.max(viewport.clientWidth, 1), Math.max(viewport.clientHeight, 1));
  };
  syncSize();
  new ResizeObserver(syncSize).observe(viewport);
  syncUi(false);

  let lastTimeMs = performance.now();
  const loop = (nowMs: number): void => {
    const dt = (nowMs - lastTimeMs) / 1000;
    lastTimeMs = nowMs;
    if (mode === "playtest" && runner !== null) {
      const snap = runner.step(dt);
      playtestTick = snap.tick;
      playerPosition = snap.playerPosition;
      publishWindowState();
    }
    view.render();
    window.requestAnimationFrame(loop);
  };
  window.requestAnimationFrame(loop);
}

void bootEditorPlayground();
