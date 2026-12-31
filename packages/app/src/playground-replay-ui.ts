import type { SimulationEvent, Vec3Meters } from "@greyboxed/contracts";
import type { EntityDelta, ReplayCacheMetrics } from "./replay-session";

interface ReplayUiElements {
  readonly canvas: HTMLCanvasElement;
  readonly btnDemo: HTMLButtonElement;
  readonly btnRecord: HTMLButtonElement;
  readonly inputImportA: HTMLInputElement;
  readonly inputImportB: HTMLInputElement;
  readonly btnExportA: HTMLButtonElement;
  readonly btnClearB: HTMLButtonElement;
  readonly btnPrev: HTMLButtonElement;
  readonly btnPlay: HTMLButtonElement;
  readonly btnNext: HTMLButtonElement;
  readonly btnJumpDiv: HTMLButtonElement;
  readonly scrubber: HTMLInputElement;
  readonly tickLabel: HTMLElement;
  readonly statusBadge: HTMLElement;
  readonly eventStrip: HTMLElement;
  readonly activeEvents: HTMLElement;
  readonly errorText: HTMLElement;
  readonly hashSummaryBody: HTMLElement;
  readonly entityDeltaBody: HTMLElement;
  readonly metricsBody: HTMLElement;
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className !== undefined) {
    node.className = className;
  }
  if (text !== undefined) {
    node.textContent = text;
  }
  return node;
}

function makeButton(label: string, testId?: string, className?: string): HTMLButtonElement {
  const btn = el("button", className, label);
  btn.type = "button";
  if (testId !== undefined) {
    btn.dataset["testid"] = testId;
  }
  return btn;
}

function makeFileButton(label: string): { labelEl: HTMLLabelElement; input: HTMLInputElement } {
  const labelEl = el("label", "btn", label);
  const input = el("input");
  input.type = "file";
  input.accept = ".json,application/json";
  labelEl.append(input);
  return { labelEl, input };
}

function formatVec3(vec: Vec3Meters | null): string {
  if (vec === null) {
    return "—";
  }
  return `${vec.x.toFixed(2)}, ${vec.y.toFixed(2)}, ${vec.z.toFixed(2)}`;
}

export function buildReplayUi(root: HTMLElement): ReplayUiElements {
  root.replaceChildren();
  const header = el("header");
  header.append(el("h1", undefined, "Replay Inspector & Ghost Diff Spike"));

  const btnDemo = makeButton("Load Demo (180t, div @75)", "btn-load-demo", "primary");
  const btnRecord = makeButton("Live Record", "btn-live-record");
  const importA = makeFileButton("Import A");
  const importB = makeFileButton("Import B");
  const btnExportA = makeButton("Export A");
  const btnClearB = makeButton("Clear B");
  const errorText = el("span", "error");
  header.append(
    btnDemo,
    btnRecord,
    importA.labelEl,
    importB.labelEl,
    btnExportA,
    btnClearB,
    errorText,
  );

  const viewport = el("div", "viewport");
  const canvas = el("canvas");
  canvas.dataset["testid"] = "replay-canvas";
  const legend = el("div", "legend");
  legend.innerHTML =
    '<span><i class="dot" style="background:#22d3ee"></i>Run A (Solid)</span>' +
    '<span><i class="dot" style="background:#e879f9"></i>Run B Ghost (Wire)</span>' +
    '<span><i class="dot" style="background:#f43f5e"></i>Divergence</span>';
  viewport.append(canvas, legend);

  const dock = el("div", "dock");
  const transport = el("div", "transport");
  const btnPrev = makeButton("-1 Tick", "btn-prev-tick");
  const btnPlay = makeButton("Play", "btn-play-pause");
  const btnNext = makeButton("+1 Tick", "btn-next-tick");
  const btnJumpDiv = makeButton("Jump to First Divergence", "btn-jump-divergence", "danger");
  const scrubber = el("input");
  scrubber.type = "range";
  scrubber.min = "0";
  scrubber.max = "0";
  scrubber.value = "0";
  scrubber.dataset["testid"] = "replay-scrubber";
  const tickLabel = el("span", undefined, "Tick 0 / 0");
  tickLabel.dataset["testid"] = "replay-tick";
  const statusBadge = el("span", "badge solo", "SOLO");
  statusBadge.dataset["testid"] = "replay-status";
  transport.append(btnPrev, btnPlay, btnNext, btnJumpDiv, scrubber, tickLabel, statusBadge);

  const eventStrip = el("div", "strip");
  eventStrip.dataset["testid"] = "event-marker-strip";
  const activeEvents = el("div", undefined, "Events: none");

  const panels = el("div", "panels");
  const inspectorCard = el("div", "card");
  const hashTable = el("table");
  hashTable.innerHTML =
    "<thead><tr><th>Tick</th><th>Hash A</th><th>Hash B</th><th>Status</th><th>First Div</th></tr></thead>";
  const hashSummaryBody = el("tbody");
  hashTable.append(hashSummaryBody);

  const entityTable = el("table");
  entityTable.innerHTML =
    "<thead><tr><th>Entity</th><th>Pos A (x,y,z)</th><th>Pos B (x,y,z)</th><th>Δ (m)</th><th>Δ Spd</th></tr></thead>";
  const entityDeltaBody = el("tbody");
  entityTable.append(entityDeltaBody);
  inspectorCard.append(hashTable, entityTable);

  const metricsCard = el("div", "card");
  const metricsBody = el("div");
  metricsCard.append(el("strong", undefined, "Cache vs Re-Sim Metrics"), metricsBody);
  panels.append(inspectorCard, metricsCard);

  dock.append(transport, eventStrip, activeEvents, panels);
  root.append(header, viewport, dock);

  return {
    canvas,
    btnDemo,
    btnRecord,
    inputImportA: importA.input,
    inputImportB: importB.input,
    btnExportA,
    btnClearB,
    btnPrev,
    btnPlay,
    btnNext,
    btnJumpDiv,
    scrubber,
    tickLabel,
    statusBadge,
    eventStrip,
    activeEvents,
    errorText,
    hashSummaryBody,
    entityDeltaBody,
    metricsBody,
  };
}

export function renderEventMarkers(
  container: HTMLElement,
  events: readonly SimulationEvent[],
  maxTick: number,
  onSelectTick: (targetTick: number) => void,
): void {
  container.replaceChildren();
  const denom = Math.max(1, maxTick);
  for (const ev of events) {
    const marker = el("button", `marker ${ev.type}`);
    marker.type = "button";
    marker.style.left = `${(ev.tick / denom) * 100}%`;
    marker.title = `${ev.type} @ tick ${String(ev.tick)}`;
    marker.addEventListener("click", () => onSelectTick(ev.tick));
    container.append(marker);
  }
}

function makeRow(values: readonly string[]): HTMLTableRowElement {
  const row = el("tr");
  for (const value of values) {
    row.append(el("td", undefined, value));
  }
  return row;
}

function formatNum(value: number | null, digits: number): string {
  return value === null ? "—" : value.toFixed(digits);
}

export function renderHashSummary(
  tbody: HTMLElement,
  tick: number,
  hashA: string,
  hashB: string,
  status: string,
  firstDivergentTick: number | null,
): void {
  const firstLabel = firstDivergentTick === null ? "none" : String(firstDivergentTick);
  tbody.replaceChildren(makeRow([String(tick), hashA || "—", hashB || "—", status, firstLabel]));
}

export function renderEntityDeltas(tbody: HTMLElement, deltas: readonly EntityDelta[]): void {
  tbody.replaceChildren(
    ...deltas.map((d) =>
      makeRow([
        d.id,
        formatVec3(d.posA),
        formatVec3(d.posB),
        formatNum(d.deltaMeters, 4),
        formatNum(d.deltaSpeed, 3),
      ]),
    ),
  );
}

export function renderMetrics(container: HTMLElement, metrics: ReplayCacheMetrics): void {
  container.replaceChildren();
  const rows: readonly [string, string][] = [
    ["fullBuildMs", `${metrics.fullBuildMs.toFixed(2)} ms`],
    ["perTickStepMs", `${metrics.perTickStepMs.toFixed(4)} ms/tick`],
    ["snapshotJsonBytes/tick", `${metrics.snapshotJsonBytesPerTick.toFixed(0)} B`],
    ["totalSnapshotJsonBytes", `${(metrics.totalSnapshotJsonBytes / 1024).toFixed(1)} KiB`],
    ["keyframeSeekMs (mid resim)", `${metrics.keyframeSeekMs.toFixed(2)} ms`],
    ["est. 60t-window seek", `${metrics.estimatedKeyframeWindowSeekMs.toFixed(2)} ms`],
  ];
  for (const [k, v] of rows) {
    const line = el("div", "kv");
    line.append(el("span", undefined, k), el("span", undefined, v));
    container.append(line);
  }
}
