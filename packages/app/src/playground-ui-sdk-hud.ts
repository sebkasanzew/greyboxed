import type { CameraPreset, ProjectedEntityPoint } from "@greyboxed/render-three";
import {
  formatSnapshotSummary,
  type PlaygroundAgent,
  runPlaygroundAgentDemo,
} from "./playground-ui-sdk-agent";
import {
  isSceneEntityElement,
  registerSceneEntityElement,
  type SceneEntityElement,
} from "./playground-ui-sdk-scene-primitive";

export async function registerUiSdkHudElements(): Promise<void> {
  await Promise.all([
    import("@ui-sdk/web/button"),
    import("@ui-sdk/web/segmented-control"),
    import("@ui-sdk/web/switch"),
  ]);
  registerSceneEntityElement();
}

export interface EntityBadgeConfig {
  readonly id: string;
  readonly label: string;
  readonly kind: "player" | "prop";
}

interface PlaygroundHudCallbacks {
  onPausedChange(paused: boolean, source: string): void;
  onCameraPresetChange(preset: CameraPreset, source: string): void;
  onReset(source: string): void;
  onEntitySelect(id: string | null, source: string): void;
}

interface EventDetailLike {
  readonly value?: unknown;
  readonly source?: unknown;
}

interface BadgeEntry {
  readonly wrapper: SceneEntityElement;
  readonly button: HTMLButtonElement;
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

function readDetail(event: Event): EventDetailLike {
  if (event instanceof CustomEvent && typeof event.detail === "object" && event.detail !== null) {
    return event.detail;
  }
  return {};
}

function readSource(detail: EventDetailLike): string {
  return typeof detail.source === "string" ? detail.source : "programmatic";
}

function isCameraPreset(value: unknown): value is CameraPreset {
  return value === "follow" || value === "top-down" || value === "close";
}

export class PlaygroundHud {
  private readonly panel: HTMLElement;
  private readonly overlay: HTMLElement;
  private readonly consolePre: HTMLPreElement;
  private readonly demoStatus: HTMLSpanElement;
  private readonly agent: PlaygroundAgent;
  private readonly badges = new Map<string, BadgeEntry>();
  private lastSnapshotJson = "";

  constructor(
    panel: HTMLElement,
    overlay: HTMLElement,
    agent: PlaygroundAgent,
    entities: readonly EntityBadgeConfig[],
    callbacks: PlaygroundHudCallbacks,
  ) {
    registerSceneEntityElement();
    this.panel = panel;
    this.overlay = overlay;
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
    this.mountEntityBadges(entities, callbacks);
    this.refreshSnapshot();
  }

  setSelectedEntity(selectedId: string | null): void {
    for (const [id, entry] of this.badges) {
      const selected = id === selectedId;
      entry.wrapper.selected = selected;
      entry.button.toggleAttribute("data-selected", selected);
    }
    this.refreshSnapshot();
  }

  updateBadgePosition(id: string, point: ProjectedEntityPoint | null): void {
    const entry = this.badges.get(id);
    if (entry === undefined) {
      return;
    }
    const visible = point !== null && point.visible;
    entry.button.hidden = !visible;
    if (visible) {
      entry.button.style.transform = `translate3d(${point.x.toFixed(1)}px, ${point.y.toFixed(1)}px, 0) translate(-50%, -100%)`;
    }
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
    this.overlay.innerHTML = "";
    this.badges.clear();
  }

  private wirePanelControls(callbacks: PlaygroundHudCallbacks): void {
    const pauseSwitch = this.requireElement("ui-switch");
    const cameraControl = this.requireElement("ui-segmented-control");
    const resetBtn = this.requireElement('[data-testid="reset-btn"]');
    const demoBtn = this.requireElement('[data-testid="agent-demo-btn"]');

    pauseSwitch.addEventListener("checkedchange", (event) => {
      const detail = readDetail(event);
      if (typeof detail.value === "boolean") {
        callbacks.onPausedChange(detail.value, readSource(detail));
        this.refreshSnapshot();
      }
    });
    cameraControl.addEventListener("valuechange", (event) => {
      const detail = readDetail(event);
      if (isCameraPreset(detail.value)) {
        callbacks.onCameraPresetChange(detail.value, readSource(detail));
        this.refreshSnapshot();
      }
    });
    resetBtn.addEventListener("action", (event) => {
      callbacks.onReset(readSource(readDetail(event)));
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

  private mountEntityBadges(
    entities: readonly EntityBadgeConfig[],
    callbacks: PlaygroundHudCallbacks,
  ): void {
    const doc = this.overlay.ownerDocument;
    for (const entity of entities) {
      const wrapper = doc.createElement("gb-scene-entity");
      wrapper.setAttribute("entity-id", entity.id);
      wrapper.setAttribute("kind", entity.kind);
      const button = doc.createElement("button");
      button.type = "button";
      button.className = "pg-entity-badge";
      button.setAttribute("aria-label", entity.id);
      button.dataset["entityKind"] = entity.kind;
      button.dataset["testid"] = `badge-${entity.id}`;
      const dot = doc.createElement("span");
      dot.className = "pg-dot";
      dot.setAttribute("aria-hidden", "true");
      const text = doc.createElement("span");
      text.textContent = entity.label;
      button.append(dot, text);
      wrapper.append(button);
      this.overlay.append(wrapper);

      if (!isSceneEntityElement(wrapper)) {
        throw new Error(`Failed to upgrade gb-scene-entity for ${entity.id}`);
      }
      wrapper.addEventListener("selectedchange", (event) => {
        const detail = readDetail(event);
        callbacks.onEntitySelect(detail.value === true ? entity.id : null, readSource(detail));
      });
      this.badges.set(entity.id, { wrapper, button });
    }
  }
}
