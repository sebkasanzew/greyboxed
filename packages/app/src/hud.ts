import { type RenderFrame, type SimulationEvent, selectPrimaryPlayer } from "@greyboxed/contracts";

interface HudStatus {
  readonly backend: string;
  readonly runtime: string;
  readonly levelId: string;
  readonly ticksPerSecond: number;
  readonly frame: RenderFrame;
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
  world_reset: "reset",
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

export class DebugHud {
  private readonly container: HTMLDivElement;
  private readonly values = new Map<RowKey, HTMLSpanElement>();
  private lastEventLabel = "none";

  constructor(root: HTMLElement) {
    const doc = root.ownerDocument;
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

    const legend = doc.createElement("div");
    legend.className = "hud-legend";
    legend.textContent = "WASD Move · Q/E/Drag Look · Space Jump · R Reset · 1/2/3 Levels";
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

  resetLastEvent(): void {
    this.lastEventLabel = "none";
    this.set("event", "none");
  }

  dispose(): void {
    this.container.remove();
  }

  private set(key: RowKey, text: string): void {
    const element = this.values.get(key);
    if (element !== undefined && element.textContent !== text) {
      element.textContent = text;
    }
  }
}
