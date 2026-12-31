import {
  DEFAULT_LEVEL_CONFIG,
  parseClientEnv,
  type SimulationBridge,
  selectPrimaryPlayer,
} from "@greyboxed/contracts";
import type { EditorPlaygroundView } from "@greyboxed/render-three";
import { createSimulationBridge } from "./bridge";
import { KeyboardInputSource } from "./keyboard-input";
import type { SpatialLintFinding } from "./level-procedural-gen";
import {
  bindToolbarControls,
  bindViewportPointer,
  collectInspectorRefs,
  getTestCanvas,
  getTestEl,
} from "./playground-editor-bindings";
import {
  importJsonIntoState,
  nudgePlayerSpawnAxis,
  setSelectedBoxHalfExtent,
  setSelectedColorHex,
  setSelectedPositionAxis,
  setSelectedRadius,
} from "./playground-editor-mutations";
import {
  addObjectToState,
  applyPreset,
  createInitialEditorState,
  deleteSelected,
  duplicateSelected,
  type EditorDocumentState,
  evaluateDraft,
  nudgeSelectedPosition,
} from "./playground-editor-state";
import { formatEventLabel, updateTelemetryDom } from "./playground-editor-telemetry";
import { renderEditorSidebar } from "./playground-editor-ui";

interface EditorSpikeState {
  readonly mode: "edit" | "playtest";
  readonly selectedId: string | null;
  readonly objectCount: number;
  readonly propCount: number;
  readonly schemaValid: boolean;
  readonly lintFindings: readonly SpatialLintFinding[];
  readonly playtestTick: number;
  readonly playerPosition: { readonly x: number; readonly y: number; readonly z: number } | null;
  readonly exportedJson: string;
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

  let state: EditorDocumentState = createInitialEditorState();
  let mode: "edit" | "playtest" = "edit";
  let session: { readonly bridge: SimulationBridge; readonly input: KeyboardInputSource } | null =
    null;
  let playtestTick = 0;
  let playerPosition: { readonly x: number; readonly y: number; readonly z: number } | null = null;
  let lastEventText = "none";

  const { createEditorPlaygroundView } = await import("@greyboxed/render-three");
  const view: EditorPlaygroundView = await createEditorPlaygroundView({
    canvas,
    level: state.parsed ?? DEFAULT_LEVEL_CONFIG,
    backend: env.VITE_RENDER_BACKEND,
  });

  const publishWindowState = (): void => {
    window["__EDITOR_SPIKE_STATE__"] = {
      mode,
      selectedId: state.selectedId,
      objectCount: state.draft.staticObjects.length,
      propCount: state.draft.props.length,
      schemaValid: state.schemaValid,
      lintFindings: state.lintFindings,
      playtestTick,
      playerPosition,
      exportedJson: state.exportedJson,
    };
  };

  const syncUi = (syncScene = true): void => {
    if (syncScene && state.parsed !== null) {
      view.setLevel(state.parsed);
    }
    view.setSelectedId(state.selectedId);
    renderEditorSidebar(doc, refs, state, {
      onSelect: (id) => {
        state = { ...state, selectedId: id };
        syncUi(false);
      },
      onNudge: (axis, delta) => {
        state = nudgeSelectedPosition(state, axis, delta);
        syncUi(true);
      },
      onSetPos: (axis, value) => {
        state = setSelectedPositionAxis(state, axis, value);
        syncUi(true);
      },
      onSetBoxHalf: (axis, value) => {
        state = setSelectedBoxHalfExtent(state, axis, value);
        syncUi(true);
      },
      onSetRadius: (value) => {
        state = setSelectedRadius(state, value);
        syncUi(true);
      },
      onSetColor: (hex) => {
        state = setSelectedColorHex(state, hex);
        syncUi(true);
      },
    });
    refs.jsonTextarea.value = state.exportedJson;
    publishWindowState();
  };

  bindToolbarControls(doc, {
    onAdd: (kind) => {
      state = addObjectToState(state, kind);
      syncUi(true);
    },
    onDelete: () => {
      state = deleteSelected(state);
      syncUi(true);
    },
    onDuplicate: () => {
      state = duplicateSelected(state);
      syncUi(true);
    },
    onGridSnap: (snap) => {
      state = evaluateDraft(state.draft, state.selectedId, snap);
      syncUi(false);
    },
    onGenerate: (preset, seedNumber) => {
      state = applyPreset(state, preset, seedNumber);
      syncUi(true);
    },
    onSpawnNudgeY: (sign) => {
      state = nudgePlayerSpawnAxis(state, "y", sign * state.gridSnap);
      syncUi(true);
    },
    onExport: () => {
      refs.jsonTextarea.value = state.exportedJson;
      refs.jsonStatus.textContent = "Exported current LevelConfig JSON.";
    },
    onImport: () => {
      const result = importJsonIntoState(state, refs.jsonTextarea.value);
      state = result.state;
      refs.jsonStatus.textContent = result.error ?? "Imported LevelConfig JSON.";
      syncUi(result.error === null);
    },
  });

  const enterPlaytest = async (): Promise<void> => {
    if (state.parsed === null) {
      refs.jsonStatus.textContent = "Fix schema errors before playtesting.";
      return;
    }
    mode = "playtest";
    playtestTick = 0;
    lastEventText = "none";
    toggleBtn.textContent = "Stop Playtest (Edit)";
    const bridge = await createSimulationBridge("local", { level: state.draft });
    session = { bridge, input: new KeyboardInputSource(window) };
    view.setMode("playtest");
    publishWindowState();
  };

  const exitPlaytest = (): void => {
    mode = "edit";
    toggleBtn.textContent = "Playtest Level";
    session?.input.dispose();
    session?.bridge.dispose();
    session = null;
    view.setMode("edit");
    publishWindowState();
  };

  const toggleBtn = getTestEl(doc, "btn-toggle-playtest");
  toggleBtn.addEventListener("click", () => {
    if (mode === "edit") {
      void enterPlaytest();
    } else {
      exitPlaytest();
    }
  });

  bindViewportPointer(
    canvas,
    window,
    view,
    () => mode === "edit",
    (hit) => {
      state = { ...state, selectedId: hit };
      syncUi(false);
    },
  );

  const syncSize = (): void => {
    view.resize(Math.max(viewport.clientWidth, 1), Math.max(viewport.clientHeight, 1));
  };
  syncSize();
  new ResizeObserver(syncSize).observe(viewport);
  syncUi(false);

  const advancePlaytest = (dt: number): void => {
    if (session === null) {
      return;
    }
    const frame = session.bridge.advanceFrame(dt, session.input);
    playtestTick = frame.tick;
    const player = selectPrimaryPlayer(frame.entities);
    playerPosition = player ? { ...player.position } : null;
    lastEventText = formatEventLabel(frame) ?? lastEventText;
    view.applyPlaytestFrame(frame);
    updateTelemetryDom(refs, frame, lastEventText);
    publishWindowState();
  };

  let lastTimeMs = performance.now();
  const loop = (nowMs: number): void => {
    const dt = (nowMs - lastTimeMs) / 1000;
    lastTimeMs = nowMs;
    if (mode === "playtest") {
      advancePlaytest(dt);
    }
    view.render();
    window.requestAnimationFrame(loop);
  };
  window.requestAnimationFrame(loop);
}

void bootEditorPlayground();
