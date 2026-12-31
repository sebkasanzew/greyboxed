import {
  type LevelConfig,
  type RenderFrame,
  type SimulationEvent,
  selectPrimaryPlayer,
} from "@greyboxed/contracts";
import { readEventDetail, readEventSource } from "./ui/scene-entity-primitive";

interface HudStatus {
  readonly backend: string;
  readonly runtime: string;
  readonly levelId: string;
  readonly ticksPerSecond: number;
  readonly frame: RenderFrame;
}

interface DebugHudOptions {
  readonly levels: readonly LevelConfig[];
  readonly initialLevelId: string;
  readonly onLevelSelect: (levelId: string, source: string) => void;
  readonly onPausedChange: (paused: boolean, source: string) => void;
  readonly onReset: (source: string) => void;
}

interface SegmentedControlElement extends Element {
  value?: string | null;
}

const ROWS = [
  ["backend", "Backend"],
  ["runtime", "Sim runtime"],
  ["level", "Level"],
  ["tps", "Ticks/s"],
  ["ticks", "Tick"],
  ["pos", "Position"],
  ["grounded", "Grounded"],
  ["event", "Last event"],
] as const;

type RowKey = (typeof ROWS)[number][0];

const SIMPLE_EVENT_LABELS: Readonly<
  Record<Exclude<SimulationEvent["type"], "trigger_entered" | "trigger_exited">, string>
> = {
  jumped: "jumped",
  landed: "landed",
  collided: "hit",
  interacted: "interact",
  world_reset: "reset",
};

const LEVEL_LABELS: Readonly<Record<string, string>> = {
  "greybox-level": "Greybox",
  "stepping-stones": "Steps",
  "courtyard-pillars": "Courtyard",
};

function formatEvent(event: SimulationEvent): string {
  if (event.type === "trigger_entered") {
    return `enter:${event.triggerKind}@${String(event.tick)}`;
  }
  if (event.type === "trigger_exited") {
    return `exit:${event.triggerKind}@${String(event.tick)}`;
  }
  return `${SIMPLE_EVENT_LABELS[event.type]}@${String(event.tick)}`;
}

function formatLevelLabel(levelId: string): string {
  return LEVEL_LABELS[levelId] ?? levelId.split("-")[0] ?? levelId;
}

function isSegmentedControl(el: Element): el is SegmentedControlElement {
  return el.tagName.toLowerCase() === "ui-segmented-control" && "value" in el;
}

export class DebugHud {
  private readonly container: HTMLDivElement;
  private readonly values = new Map<RowKey, HTMLSpanElement>();
  private readonly levelControl: SegmentedControlElement | null;
  private currentLevelId: string;
  private lastEventLabel = "none";

  constructor(root: HTMLElement, options: DebugHudOptions) {
    const doc = root.ownerDocument;
    this.currentLevelId = options.initialLevelId;
    this.container = doc.createElement("div");
    this.container.className = "hud";

    for (const [key, label] of ROWS) {
      const row = doc.createElement("div");
      row.className = "hud-row";
      const name = doc.createElement("span");
      name.className = "hud-key";
      name.textContent = label;
      const value = doc.createElement("span");
      value.className = "hud-value";
      value.dataset["testid"] = `hud-${key}`;
      row.append(name, value);
      this.container.append(row);
      this.values.set(key, value);
    }

    const controls = this.buildControls(doc, options);
    this.container.append(controls);
    const controlEl = controls.querySelector("ui-segmented-control");
    this.levelControl = controlEl !== null && isSegmentedControl(controlEl) ? controlEl : null;

    const legend = doc.createElement("div");
    legend.className = "hud-legend";
    legend.textContent =
      "WASD Move · Q/E/Drag Look · Space Jump · F Interact · R Reset · 1/2/3 Levels";
    this.container.append(legend);
    root.append(this.container);
  }

  update(status: HudStatus): void {
    const player = selectPrimaryPlayer(status.frame.entities);
    const newestEvent = status.frame.events.at(-1);
    if (newestEvent !== undefined) {
      this.lastEventLabel = formatEvent(newestEvent);
    }

    this.set("backend", status.backend);
    this.set("runtime", status.runtime);
    this.set("level", status.levelId);
    this.set("tps", status.ticksPerSecond.toFixed(0));
    this.set("ticks", String(status.frame.tick));
    this.set("event", this.lastEventLabel);
    if (player !== undefined) {
      const { x, y, z } = player.position;
      this.set("pos", `${x.toFixed(2)}, ${y.toFixed(2)}, ${z.toFixed(2)}`);
      this.set("grounded", player.state.grounded ? "yes" : "no");
    }
  }

  setLevelId(levelId: string): void {
    this.currentLevelId = levelId;
    this.set("level", levelId);
    if (this.levelControl !== null && this.levelControl.value !== levelId) {
      this.levelControl.value = levelId;
    }
  }

  resetLastEvent(): void {
    this.lastEventLabel = "none";
    this.set("event", "none");
  }

  dispose(): void {
    this.container.remove();
  }

  private buildControls(doc: Document, options: DebugHudOptions): HTMLDivElement {
    const wrap = doc.createElement("div");
    wrap.className = "hud-controls";

    const pauseRow = doc.createElement("label");
    pauseRow.className = "hud-control-row";
    const pauseLabel = doc.createElement("span");
    pauseLabel.textContent = "Simulation Paused";
    const pauseSwitch = doc.createElement("ui-switch");
    pauseSwitch.className = "hud-switch";
    pauseSwitch.dataset["testid"] = "hud-pause-switch";
    const thumb = doc.createElement("ui-switch-thumb");
    thumb.className = "hud-switch-thumb";
    pauseSwitch.append(thumb);
    pauseRow.append(pauseLabel, pauseSwitch);

    const levelStack = doc.createElement("div");
    levelStack.className = "hud-level-stack";
    const levelLabel = doc.createElement("span");
    levelLabel.className = "hud-key";
    levelLabel.textContent = "Level Select";
    const seg = doc.createElement("ui-segmented-control");
    seg.className = "hud-seg";
    seg.setAttribute("aria-label", "Level Select");
    seg.setAttribute("default-value", options.initialLevelId);
    seg.dataset["testid"] = "hud-level-control";
    const indicator = doc.createElement("ui-segmented-control-indicator");
    indicator.className = "hud-seg-indicator";
    seg.append(indicator);
    for (const level of options.levels) {
      const item = doc.createElement("ui-segmented-control-item");
      item.className = "hud-seg-item";
      item.setAttribute("value", level.id);
      item.textContent = formatLevelLabel(level.id);
      seg.append(item);
    }
    levelStack.append(levelLabel, seg);

    const resetWrapper = doc.createElement("ui-button");
    resetWrapper.dataset["testid"] = "hud-reset-btn";
    const resetButton = doc.createElement("button");
    resetButton.type = "button";
    resetButton.className = "hud-btn";
    resetButton.textContent = "Reset Level";
    resetWrapper.append(resetButton);

    pauseSwitch.addEventListener("checkedchange", (event) => {
      const detail = readEventDetail(event);
      if (typeof detail.value === "boolean") {
        options.onPausedChange(detail.value, readEventSource(detail));
      }
    });
    seg.addEventListener("valuechange", (event) => {
      const detail = readEventDetail(event);
      if (typeof detail.value === "string" && detail.value !== this.currentLevelId) {
        this.currentLevelId = detail.value;
        options.onLevelSelect(detail.value, readEventSource(detail));
      }
    });
    resetWrapper.addEventListener("action", (event) => {
      options.onReset(readEventSource(readEventDetail(event)));
    });

    wrap.append(levelStack, pauseRow, resetWrapper);
    return wrap;
  }

  private set(key: RowKey, text: string): void {
    const element = this.values.get(key);
    if (element !== undefined && element.textContent !== text) {
      element.textContent = text;
    }
  }
}
