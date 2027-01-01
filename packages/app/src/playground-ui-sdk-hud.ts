import type { CameraPreset } from "@greyboxed/render-three";
import { formatSnapshotSummary, runPlaygroundAgentDemo } from "./playground-ui-sdk-agent";
import type { AppUiAgent } from "./ui/agent-bridge";
import { readEventDetail, readEventSource } from "./ui/scene-entity-primitive";

interface PlaygroundHudCallbacks {
  onPausedChange(paused: boolean, source: string): void;
  onCameraPresetChange(preset: CameraPreset, source: string): void;
  onReset(source: string): void;
}

const HUD_MARKUP = `
  <div class="pg-header">
    <h1>@ui-sdk 2D + 3D Playground</h1>
    <p class="pg-subtitle">Shared agent.snapshot() / agent.act() over HUD &amp; 3D entities</p>
  </div>
  <label class="pg-control-row">
    <span>Simulation Paused</span>
    <ui-switch class="pg-switch" data-testid="pause-switch">
      <ui-switch-thumb class="pg-switch-thumb"></ui-switch-thumb>
    </ui-switch>
  </label>
  <div class="pg-label-stack">
    <span>Camera View Preset</span>
    <ui-segmented-control
      class="pg-seg"
      aria-label="Camera View Preset"
      default-value="follow"
      data-testid="camera-control"
    >
      <ui-segmented-control-indicator class="pg-seg-indicator"></ui-segmented-control-indicator>
      <ui-segmented-control-item class="pg-seg-item" value="follow">Follow Orbit</ui-segmented-control-item>
      <ui-segmented-control-item class="pg-seg-item" value="top-down">Top-Down Overview</ui-segmented-control-item>
      <ui-segmented-control-item class="pg-seg-item" value="close">Close Inspection</ui-segmented-control-item>
    </ui-segmented-control>
  </div>
  <div class="pg-actions">
    <ui-button data-testid="reset-btn">
      <button type="button" class="pg-btn">Reset Simulation</button>
    </ui-button>
    <ui-button data-testid="agent-demo-btn">
      <button type="button" class="pg-btn pg-btn-accent">Run Agent Demo (agent.act)</button>
    </ui-button>
  </div>
  <div class="pg-console-head">
    <span>Agent Bridge Console</span>
    <span data-testid="demo-status">ready</span>
  </div>
  <pre class="pg-console" data-testid="agent-snapshot-json"></pre>
`;

function isCameraPreset(value: unknown): value is CameraPreset {
  return value === "follow" || value === "top-down" || value === "close";
}

export class PlaygroundHud {
  private readonly panel: HTMLElement;
  private readonly consolePre: HTMLPreElement;
  private readonly demoStatus: HTMLSpanElement;
  private readonly agent: AppUiAgent;
  private lastSnapshotJson = "";

  constructor(panel: HTMLElement, agent: AppUiAgent, callbacks: PlaygroundHudCallbacks) {
    this.panel = panel;
    this.agent = agent;
    panel.innerHTML = HUD_MARKUP;

    const consolePre = panel.querySelector("pre");
    const demoStatus = panel.querySelector('[data-testid="demo-status"]');
    if (!(consolePre instanceof HTMLPreElement) || !(demoStatus instanceof HTMLSpanElement)) {
      throw new Error("Failed to mount playground HUD console");
    }
    this.consolePre = consolePre;
    this.demoStatus = demoStatus;

    this.wirePanelControls(callbacks);
    this.refreshSnapshot();
  }

  refreshSnapshot(): void {
    const formatted = formatSnapshotSummary(this.agent.snapshot());
    if (formatted !== this.lastSnapshotJson) {
      this.lastSnapshotJson = formatted;
      this.consolePre.textContent = formatted;
    }
  }

  dispose(): void {
    this.panel.innerHTML = "";
  }

  private wirePanelControls(callbacks: PlaygroundHudCallbacks): void {
    const pauseSwitch = this.requireElement("ui-switch");
    const cameraControl = this.requireElement("ui-segmented-control");
    const resetBtn = this.requireElement('[data-testid="reset-btn"]');
    const demoBtn = this.requireElement('[data-testid="agent-demo-btn"]');

    pauseSwitch.addEventListener("checkedchange", (event) => {
      const detail = readEventDetail(event);
      if (typeof detail.value === "boolean") {
        callbacks.onPausedChange(detail.value, readEventSource(detail));
        this.refreshSnapshot();
      }
    });
    cameraControl.addEventListener("valuechange", (event) => {
      const detail = readEventDetail(event);
      if (isCameraPreset(detail.value)) {
        callbacks.onCameraPresetChange(detail.value, readEventSource(detail));
        this.refreshSnapshot();
      }
    });
    resetBtn.addEventListener("action", (event) => {
      callbacks.onReset(readEventSource(readEventDetail(event)));
      this.refreshSnapshot();
    });
    demoBtn.addEventListener("action", () => {
      this.demoStatus.textContent = "running...";
      void runPlaygroundAgentDemo(this.agent).then((summary) => {
        this.demoStatus.textContent = summary;
        this.refreshSnapshot();
      });
    });
  }

  private requireElement(selector: string): Element {
    const el = this.panel.querySelector(selector);
    if (el === null) {
      throw new Error(`Missing playground HUD element: ${selector}`);
    }
    return el;
  }
}
