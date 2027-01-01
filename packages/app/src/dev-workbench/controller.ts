import type { LevelConfig, LevelConfigInput, RenderFrame } from "@greyboxed/contracts";
import type { DebugOverlays, ThreeRenderViewPort, ViewMode } from "@greyboxed/render-three";
import type { DevAudioBridge } from "../bootstrap-dev";
import type { RoundTripReport } from "../level-gltf/browser-io";
import { createGlbActionHandlers } from "../playground-editor-glb";
import {
  type EditorDocumentState,
  evaluateDraft,
  levelToDraft,
  loadBuiltinLevel,
  selectEntity,
} from "../playground-editor-state";
import type { ReplayControllerPort } from "../replay-helpers";
import { deriveInteractiveEntities, SceneEntityOverlay } from "../ui/scene-entity-overlay";
import type {
  DevWorkbenchUiAdapter,
  DevWorkbenchUiHandle,
  ExternalToolId,
  WorkbenchActions,
  WorkbenchSnapshot,
} from "../ui/workbench-port";
import {
  bindInspectPointerAndDrop,
  createPerfToggleController,
  type PerfToggleHandle,
  readPreferredTool,
  savePreferredTool,
  writeClipboardText,
} from "./controller-helpers";
import {
  buildWorkbenchSnapshot,
  downloadActiveReplay,
  loadReplayFileIntoPort,
  publishSpikeState,
  routeImportedFile,
} from "./controller-state";

export interface DevWorkbenchHost extends ReplayControllerPort {
  readonly root: HTMLElement;
  readonly canvas: HTMLCanvasElement;
  readonly view: ThreeRenderViewPort;
  readonly runtime: string;
  readonly audio: DevAudioBridge;
  readonly getCurrentLevel: () => LevelConfig;
  readonly getActiveInputSource?: () => string;
  readonly loadLevel: (level: LevelConfigInput) => Promise<LevelConfig>;
  readonly onModeChange: (mode: ViewMode) => void;
  readonly onClose: () => void;
}

export class DevWorkbenchController {
  private readonly host: DevWorkbenchHost;
  private readonly container: HTMLDivElement;
  private readonly overlayEl: HTMLDivElement;
  private readonly entityOverlay: SceneEntityOverlay;
  private readonly uiHandle: DevWorkbenchUiHandle;
  private readonly perfToggle: PerfToggleHandle;
  private readonly unbindPointerAndDrop: () => void;

  private mode: ViewMode = "inspect";
  private overlays: DebugOverlays = { grid: true, spawn: true, triggers: true };
  private state: EditorDocumentState;
  private preferredTool: ExternalToolId = readPreferredTool();
  private statusMessage = "Drop a .glb onto the viewport or use Import/Export.";
  private exportStatus = "Includes color-coded meshes + gb_* custom properties.";
  private importStatus = "Viewport drag-and-drop stays active anytime.";
  private lastGlbReport: RoundTripReport | null = null;
  private latestFrame: RenderFrame | null = null;
  private lastEventText = "none";

  constructor(host: DevWorkbenchHost, adapter: DevWorkbenchUiAdapter) {
    this.host = host;
    const doc = host.root.ownerDocument;
    const level = host.getCurrentLevel();
    this.state = evaluateDraft(levelToDraft(level), null, `builtin:${level.id}`);

    this.overlayEl = doc.createElement("div");
    this.overlayEl.className = "scene-entity-overlay";
    this.overlayEl.setAttribute("aria-label", "3D entity controls");
    this.overlayEl.hidden = true;
    this.container = doc.createElement("div");
    this.container.className = "gb-workbench";
    this.container.dataset["testid"] = "dev-workbench";
    host.root.append(this.overlayEl, this.container);

    this.entityOverlay = new SceneEntityOverlay(this.overlayEl, host.view, {
      canvas: host.canvas,
      entities: deriveInteractiveEntities(level),
    });

    const glb = createGlbActionHandlers({
      getState: () => this.state,
      setState: (next) => {
        this.state = next;
      },
      setReport: (report) => {
        this.lastGlbReport = report;
      },
      setStatus: (text) => {
        this.statusMessage = text;
        this.exportStatus = text;
        this.importStatus = text;
      },
      syncUi: (syncScene) => {
        void this.commitState(syncScene);
      },
      publish: () => {
        this.pushSnapshot();
      },
    });

    const push = (): void => this.pushSnapshot();
    const getReplay = (): RenderFrame | null => (this.mode === "inspect" ? this.latestFrame : null);
    this.perfToggle = createPerfToggleController(host.view, this.container, push, getReplay);
    const actions = this.createActions(glb);
    host.view.setDebugOverlays(this.overlays);
    this.mode = "inspect";
    this.overlayEl.hidden = true;
    host.view.setViewMode("inspect");
    host.onModeChange("inspect");
    this.uiHandle = adapter.mount(this.container, this.snapshot(), actions);
    this.unbindPointerAndDrop = bindInspectPointerAndDrop({
      canvas: host.canvas,
      container: this.container,
      win: doc.defaultView ?? window,
      view: host.view,
      getMode: () => this.mode,
      onPick: (id) => {
        this.state = selectEntity(this.state, id);
        host.view.setInspectSelectedId(this.state.selectedId);
        this.pushSnapshot();
      },
      onDropFile: (file) => void actions.importFile(file),
    });
    publishSpikeState(this.state, this.mode, this.latestFrame, this.lastGlbReport);
  }

  onLevelChanged(level: LevelConfig): void {
    this.lastEventText = "none";
    this.entityOverlay.setEntities(deriveInteractiveEntities(level));
    if (this.state.draft.id !== level.id) {
      this.state = evaluateDraft(levelToDraft(level), null, `builtin:${level.id}`);
    }
    this.host.view.setInspectSelectedId(this.state.selectedId);
    this.pushSnapshot();
  }

  onAudioChanged(): void {
    this.pushSnapshot();
  }

  onFrame(frame: RenderFrame, width: number, height: number): void {
    this.latestFrame = frame;
    const latest = frame.events.at(-1);
    if (latest !== undefined) this.lastEventText = `${latest.type}@${latest.tick}`;
    if (this.mode === "playtest") this.entityOverlay.updatePositions(width, height);
    this.pushSnapshot();
  }

  setMode(nextMode: ViewMode): void {
    this.mode = nextMode;
    this.overlayEl.hidden = nextMode !== "playtest";
    this.host.view.setViewMode(nextMode);
    this.host.onModeChange(nextMode);
    this.pushSnapshot();
  }

  notifyReplayChanged(): void {
    this.pushSnapshot();
  }

  dispose(): void {
    this.perfToggle.dispose();
    this.unbindPointerAndDrop();
    this.entityOverlay.dispose();
    this.uiHandle.dispose();
    this.overlayEl.remove();
    this.container.remove();
    delete window["__EDITOR_SPIKE_STATE__"];
  }

  private createActions(glb: ReturnType<typeof createGlbActionHandlers>): WorkbenchActions {
    const { host } = this;
    return {
      selectLevel: (levelId) => {
        this.state = loadBuiltinLevel(this.state, levelId);
        this.statusMessage = `Loaded built-in level "${levelId}".`;
        void this.commitState(true);
      },
      setMode: (nextMode) => this.setMode(nextMode),
      setCameraPreset: (preset) => host.view.setInspectCameraPreset(preset),
      setOverlay: (partial) => {
        this.overlays = { ...this.overlays, ...partial };
        host.view.setDebugOverlays(this.overlays);
        this.pushSnapshot();
      },
      setPerfEnabled: (enabled) => this.perfToggle.setEnabled(enabled),
      setAudioMuted: (muted) => host.audio.setMuted(muted),
      testAudio: () => {
        void host.audio.testSpatialSweep();
      },
      selectEntity: (id) => {
        this.state = selectEntity(this.state, id);
        host.view.setInspectSelectedId(this.state.selectedId);
        this.pushSnapshot();
      },
      setPreferredTool: (tool) => {
        this.preferredTool = tool;
        savePreferredTool(tool);
        this.pushSnapshot();
      },
      downloadGlb: () => glb.exportGlb(),
      runRoundTripSelfTest: () => glb.roundTrip(),
      importFile: (file) => routeImportedFile(file, host, glb.importJsonFile, glb.importGlb),
      startReplayRecording: () => host.startRecording(),
      stopReplayRecording: () => void host.stopRecording(),
      loadReplayFile: (file) => loadReplayFileIntoPort(host, file),
      playLoadedReplay: () => host.playLoadedReplay(),
      stopReplayPlayback: () => host.stopReplayPlayback(),
      downloadReplay: () => downloadActiveReplay(host),
      copyJson: () => writeClipboardText(this.state.exportedJson),
      copyCli: (cmd) => writeClipboardText(cmd),
      closeWorkbench: () => host.onClose(),
    };
  }

  private async commitState(syncScene: boolean): Promise<void> {
    if (syncScene && this.state.parsed !== null) {
      await this.host.loadLevel(this.state.parsed);
    }
    this.host.view.setInspectSelectedId(this.state.selectedId);
    this.pushSnapshot();
  }

  private snapshot(): WorkbenchSnapshot {
    return buildWorkbenchSnapshot({
      mode: this.mode,
      state: this.state,
      statusMessage: this.statusMessage,
      overlays: this.overlays,
      perfEnabled: this.perfToggle.isEnabled(),
      audio: this.host.audio.getStatus(),
      latestFrame: this.latestFrame,
      lastEventText: this.lastEventText,
      activeInput: this.host.getActiveInputSource?.() ?? "keyboard",
      backend: this.host.view.backend,
      runtime: this.host.runtime,
      preferredTool: this.preferredTool,
      exportStatus: this.exportStatus,
      importStatus: this.importStatus,
      lastGlbReport: this.lastGlbReport,
      replay: this.host.getReplayState(),
    });
  }

  private pushSnapshot(): void {
    this.uiHandle.update(this.snapshot());
    publishSpikeState(this.state, this.mode, this.latestFrame, this.lastGlbReport);
  }
}
