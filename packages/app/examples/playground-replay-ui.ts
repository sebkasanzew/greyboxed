import { el, makeTable } from "./playground-replay-tables";

export {
  renderEntityDeltas,
  renderEventMarkers,
  renderHashSummary,
  renderMetrics,
} from "./playground-replay-tables";

interface ReplayUiElements {
  readonly canvas: HTMLCanvasElement;
  readonly btnDemo: HTMLButtonElement;
  readonly btnRecord: HTMLButtonElement;
  readonly inputImportA: HTMLInputElement;
  readonly inputImportB: HTMLInputElement;
  readonly btnExportA: HTMLButtonElement;
  readonly btnClearB: HTMLButtonElement;
  readonly btnStart: HTMLButtonElement;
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

function makeButton(
  label: string,
  testId?: string,
  className = "ri-btn",
  ariaLabel?: string,
): HTMLButtonElement {
  const btn = el("button", className, label);
  btn.type = "button";
  if (testId !== undefined) btn.dataset["testid"] = testId;
  if (ariaLabel !== undefined) btn.setAttribute("aria-label", ariaLabel);
  return btn;
}

function makeBackLink(label: string, href: string, testId: string): HTMLAnchorElement {
  const link = el("a", "ri-btn ri-btn-ghost", label);
  link.href = href;
  link.dataset["testid"] = testId;
  return link;
}

function makeFileButton(label: string): { labelEl: HTMLLabelElement; input: HTMLInputElement } {
  const labelEl = el("label", "ri-btn", label);
  const input = el("input");
  input.type = "file";
  input.accept = ".json,application/json";
  labelEl.append(input);
  return { labelEl, input };
}

function makeLegendItem(color: string, label: string): HTMLElement {
  const item = el("span", "ri-legend-item");
  const dot = el("i", "ri-dot");
  dot.style.background = color;
  item.append(dot, label);
  return item;
}

function buildHeader(): {
  header: HTMLElement;
  btnDemo: HTMLButtonElement;
  btnRecord: HTMLButtonElement;
  inputImportA: HTMLInputElement;
  inputImportB: HTMLInputElement;
  btnExportA: HTMLButtonElement;
  btnClearB: HTMLButtonElement;
} {
  const header = el("header", "ri-header");
  const left = el("div", "ri-header-left");
  left.append(
    makeBackLink("← Back to Game", "/", "link-back-game"),
    makeBackLink("← Dev Workbench", "/?dev=1", "link-back-workbench"),
    el("span", "ri-divider"),
    el("h1", "ri-title", "Replay Inspector"),
  );
  const btnDemo = makeButton("Load Demo (180t, div @75)", "btn-load-demo", "ri-btn ri-btn-primary");
  const btnRecord = makeButton("Live Record", "btn-live-record");
  const importA = makeFileButton("Import A");
  const importB = makeFileButton("Import B");
  const btnExportA = makeButton("Export A");
  const btnClearB = makeButton("Clear B");
  const actions = el("div", "ri-header-actions");
  actions.append(btnDemo, btnRecord, importA.labelEl, importB.labelEl, btnExportA, btnClearB);
  header.append(left, actions);
  return {
    header,
    btnDemo,
    btnRecord,
    inputImportA: importA.input,
    inputImportB: importB.input,
    btnExportA,
    btnClearB,
  };
}

export function buildReplayUi(root: HTMLElement): ReplayUiElements {
  root.replaceChildren();
  const hdr = buildHeader();
  const errorText = el("div", "ri-error-banner");
  errorText.hidden = true;

  const viewport = el("div", "ri-viewport");
  const canvas = el("canvas");
  canvas.dataset["testid"] = "replay-canvas";
  const legend = el("div", "ri-float-pill ri-legend");
  legend.append(
    makeLegendItem("var(--gb-accent)", "Run A (Solid)"),
    makeLegendItem("var(--gb-ghost)", "Run B Ghost (Wire)"),
    makeLegendItem("var(--gb-err)", "Divergence"),
  );
  viewport.append(canvas, legend, el("div", "ri-float-pill ri-orbit-hint", "Drag to orbit"));

  const dock = el("div", "ri-dock");
  const btnStart = makeButton("|◀", "btn-jump-start", "ri-btn ri-btn-icon", "Jump to tick 0");
  const btnPrev = makeButton("◀ -1", "btn-prev-tick", "ri-btn", "Previous tick");
  const btnPlay = makeButton("Play", "btn-play-pause", "ri-btn ri-btn-primary");
  const btnNext = makeButton("+1 ▶", "btn-next-tick", "ri-btn", "Next tick");
  const btnJumpDiv = makeButton(
    "Jump to Divergence",
    "btn-jump-divergence",
    "ri-btn ri-btn-danger",
  );
  const controls = el("div", "ri-transport-controls");
  controls.append(btnStart, btnPrev, btnPlay, btnNext, btnJumpDiv);

  const scrubber = el("input", "ri-scrubber");
  scrubber.type = "range";
  scrubber.min = "0";
  scrubber.max = "0";
  scrubber.value = "0";
  scrubber.dataset["testid"] = "replay-scrubber";
  scrubber.setAttribute("aria-label", "Replay tick scrubber");

  const tickLabel = el("span", "ri-pill-mono", "0 / 0");
  tickLabel.dataset["testid"] = "replay-tick";
  const statusBadge = el("span", "ri-badge solo", "SOLO");
  statusBadge.dataset["testid"] = "replay-status";

  const transport = el("div", "ri-transport");
  transport.append(controls, scrubber, tickLabel, statusBadge);

  const eventStrip = el("div", "ri-strip");
  eventStrip.dataset["testid"] = "event-marker-strip";
  const activeEvents = el("div", "ri-events-text", "Events: none");
  const eventsRow = el("div", "ri-events-row");
  eventsRow.append(eventStrip, activeEvents);

  const hashTable = makeTable(["Tick", "Hash A", "Hash B", "Status", "First Div"]);
  const entityTable = makeTable(["Entity", "Pos A (x,y,z)", "Pos B (x,y,z)", "Δ (m)", "Δ Spd"]);
  const inspectorCard = el("div", "ri-card");
  inspectorCard.append(
    el("span", "ri-section-label", "Tick Diff & Entity Deltas"),
    hashTable.table,
    entityTable.table,
  );
  const metricsCard = el("div", "ri-card");
  const metricsBody = el("div");
  metricsCard.append(el("span", "ri-section-label", "Cache vs Re-Sim Metrics"), metricsBody);
  const panels = el("div", "ri-panels");
  panels.append(inspectorCard, metricsCard);

  dock.append(transport, eventsRow, panels);
  root.append(hdr.header, errorText, viewport, dock);

  return {
    canvas,
    btnDemo: hdr.btnDemo,
    btnRecord: hdr.btnRecord,
    inputImportA: hdr.inputImportA,
    inputImportB: hdr.inputImportB,
    btnExportA: hdr.btnExportA,
    btnClearB: hdr.btnClearB,
    btnStart,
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
    hashSummaryBody: hashTable.tbody,
    entityDeltaBody: entityTable.tbody,
    metricsBody,
  };
}
