import type { RollbackMetrics, RollbackSessionConfig } from "../src/rollback-session";
import { createUiSelect, type UiSelectOption } from "../src/ui/select-control";
import type { RollbackVerificationResult } from "./rollback-duel-bots";

const RTT_OPTIONS: readonly UiSelectOption[] = [
  { value: "0", label: "0 ms" },
  { value: "60", label: "60 ms" },
  { value: "120", label: "120 ms" },
  { value: "200", label: "200 ms" },
];
const JITTER_OPTIONS: readonly UiSelectOption[] = [
  { value: "0", label: "0 ms" },
  { value: "15", label: "15 ms" },
  { value: "35", label: "35 ms" },
];
const DELAY_OPTIONS: readonly UiSelectOption[] = [
  { value: "0", label: "0 ticks" },
  { value: "1", label: "1 tick" },
  { value: "2", label: "2 ticks" },
];
const INPUT_OPTIONS: readonly UiSelectOption[] = [
  { value: "bots", label: "2-Bot Duel" },
  { value: "manual", label: "Manual WASD+Space" },
];

function mountSelect(
  slotSelector: string,
  id: string,
  ariaLabel: string,
  options: readonly UiSelectOption[],
  initialValue: string,
) {
  const slot = requireElement(slotSelector, HTMLElement);
  const handle = createUiSelect(document, { id, ariaLabel, options, initialValue });
  slot.replaceChildren(handle.element);
  return handle;
}

type InputDriverMode = "bots" | "manual";

interface RollbackDuelControls {
  readonly canvas: HTMLCanvasElement;
  readConfig(): RollbackSessionConfig;
  readInputMode(): InputDriverMode;
  readGhostVisible(): boolean;
  updateTelemetry(metrics: RollbackMetrics, maxAbsCoordMeters: number): void;
  setVerifyStatus(message: string): void;
  renderVerifyTable(results: RollbackVerificationResult): void;
  setVerifyRunning(running: boolean): void;
  onConfigChange(handler: () => void): void;
  onGhostToggle(handler: (visible: boolean) => void): void;
  onReset(handler: () => void): void;
  onRunVerify(handler: () => void): void;
}

function requireElement<T extends HTMLElement>(selector: string, ctor: new () => T): T {
  const element = document.querySelector(selector);
  if (!(element instanceof ctor)) {
    throw new Error(`Missing or invalid element: ${selector}`);
  }
  return element;
}

function createTextCell(text: string, className?: string): HTMLTableCellElement {
  const cell = document.createElement("td");
  cell.textContent = text;
  if (className !== undefined) {
    cell.className = className;
  }
  return cell;
}

const VERIFY_TABLE_HEADERS = [
  "RTT ms",
  "Jitter ms",
  "Delay",
  "Rollbacks",
  "Max Depth",
  "Avg ms",
  "Snapshot B",
  "Desyncs",
  "Max Err m",
  "Max |XZ| m",
  "Bounds",
] as const;

function statusClass(ok: boolean): string {
  return ok ? "ok-cell" : "bad-cell";
}

function formatBoundsLabel(stayedInBounds: boolean): string {
  return stayedInBounds ? "IN" : "OUT";
}

function buildVerifyRow(row: RollbackVerificationResult[number]): HTMLTableRowElement {
  const tr = document.createElement("tr");
  const cells: readonly [string, string?][] = [
    [String(row.rttMs)],
    [String(row.jitterMs)],
    [`${row.inputDelayTicks}t`],
    [String(row.rollbackCount)],
    [String(row.maxRollbackDepth)],
    [row.avgRollbackMs.toFixed(2)],
    [String(row.bytesPerSnapshot)],
    [String(row.desyncCount), statusClass(row.desyncCount === 0)],
    [row.maxOracleErrorMeters.toFixed(3)],
    [row.maxAbsCoordMeters.toFixed(2)],
    [formatBoundsLabel(row.stayedInBounds), statusClass(row.stayedInBounds)],
  ];
  for (const [text, className] of cells) {
    tr.appendChild(createTextCell(text, className));
  }
  return tr;
}

function buildVerifyTable(results: RollbackVerificationResult): HTMLTableElement {
  const table = document.createElement("table");
  const thead = document.createElement("thead");
  const headRow = document.createElement("tr");
  for (const label of VERIFY_TABLE_HEADERS) {
    const th = document.createElement("th");
    th.textContent = label;
    headRow.appendChild(th);
  }
  thead.appendChild(headRow);
  const tbody = document.createElement("tbody");
  for (const row of results) {
    tbody.appendChild(buildVerifyRow(row));
  }
  table.append(thead, tbody);
  return table;
}

export function bindRollbackDuelControls(): RollbackDuelControls {
  const canvas = requireElement("#netcode-canvas", HTMLCanvasElement);
  const rttSelect = mountSelect("#ctrl-rtt-slot", "ctrl-rtt", "RTT", RTT_OPTIONS, "120");
  const jitterSelect = mountSelect(
    "#ctrl-jitter-slot",
    "ctrl-jitter",
    "Jitter",
    JITTER_OPTIONS,
    "15",
  );
  const delaySelect = mountSelect(
    "#ctrl-delay-slot",
    "ctrl-delay",
    "Input Delay",
    DELAY_OPTIONS,
    "1",
  );
  const inputSelect = mountSelect("#ctrl-input-slot", "ctrl-input", "Input", INPUT_OPTIONS, "bots");
  const ghostCheckbox = requireElement("#ctrl-ghost", HTMLInputElement);
  const resetBtn = requireElement("#btn-reset", HTMLButtonElement);
  const verifyBtn = requireElement("#btn-verify", HTMLButtonElement);

  const statTicks = requireElement("#stat-ticks", HTMLSpanElement);
  const statRollbacks = requireElement("#stat-rollbacks", HTMLSpanElement);
  const statDepth = requireElement("#stat-depth", HTMLSpanElement);
  const statMs = requireElement("#stat-ms", HTMLSpanElement);
  const statBytes = requireElement("#stat-bytes", HTMLSpanElement);
  const statDesyncs = requireElement("#stat-desyncs", HTMLSpanElement);
  const statErr = requireElement("#stat-err", HTMLSpanElement);
  const statBounds = requireElement("#stat-bounds", HTMLSpanElement);
  const verifyStatus = requireElement("#verify-status", HTMLDivElement);
  const verifyOutput = requireElement("#verify-output", HTMLDivElement);

  return {
    canvas,
    readConfig(): RollbackSessionConfig {
      return {
        rttMs: Number.parseInt(rttSelect.getValue(), 10),
        jitterMs: Number.parseInt(jitterSelect.getValue(), 10),
        inputDelayTicks: Number.parseInt(delaySelect.getValue(), 10),
        seed: 2026,
      };
    },
    readInputMode(): InputDriverMode {
      return inputSelect.getValue() === "manual" ? "manual" : "bots";
    },
    readGhostVisible(): boolean {
      return ghostCheckbox.checked;
    },
    updateTelemetry(metrics: RollbackMetrics, maxAbsCoordMeters: number): void {
      statTicks.textContent = `${metrics.tick} / ${metrics.confirmedTick}`;
      statRollbacks.textContent = String(metrics.rollbackCount);
      statDepth.textContent = `${metrics.maxRollbackDepth} ticks`;
      statMs.textContent = `${metrics.avgRollbackMs.toFixed(2)} ms`;
      statBytes.textContent = `${metrics.bytesPerSnapshot} B`;
      statDesyncs.textContent = String(metrics.desyncCount);
      statDesyncs.className = metrics.desyncCount === 0 ? "v ok" : "v bad";
      statErr.textContent = `${metrics.maxOracleErrorMeters.toFixed(3)} m`;
      statBounds.textContent = `${maxAbsCoordMeters.toFixed(2)} m`;
    },
    setVerifyStatus(message: string): void {
      verifyStatus.textContent = message;
    },
    renderVerifyTable(results: RollbackVerificationResult): void {
      verifyOutput.replaceChildren(buildVerifyTable(results));
    },
    setVerifyRunning(running: boolean): void {
      verifyBtn.disabled = running;
      verifyBtn.textContent = running ? "Verifying..." : "Run Latency Check";
    },
    onConfigChange(handler: () => void): void {
      rttSelect.onChange(() => handler());
      jitterSelect.onChange(() => handler());
      delaySelect.onChange(() => handler());
    },
    onGhostToggle(handler: (visible: boolean) => void): void {
      ghostCheckbox.addEventListener("change", () => handler(ghostCheckbox.checked));
    },
    onReset(handler: () => void): void {
      resetBtn.addEventListener("click", handler);
    },
    onRunVerify(handler: () => void): void {
      verifyBtn.addEventListener("click", handler);
    },
  };
}
