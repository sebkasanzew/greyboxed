import type { NetcodeMetrics, NetcodeMode, NetcodeSessionConfig } from "./rollback-duel-bots";
import type { LatencyMatrixResult } from "./rollback-matrix";

type InputDriverMode = "bots" | "manual";

interface NetcodePlaygroundControls {
  readonly canvas: HTMLCanvasElement;
  readConfig(): NetcodeSessionConfig;
  readInputMode(): InputDriverMode;
  readGhostVisible(): boolean;
  updateTelemetry(metrics: NetcodeMetrics): void;
  setMatrixStatus(message: string): void;
  renderMatrixTable(results: LatencyMatrixResult): void;
  setMatrixRunning(running: boolean): void;
  onConfigChange(handler: () => void): void;
  onGhostToggle(handler: (visible: boolean) => void): void;
  onReset(handler: () => void): void;
  onRunMatrix(handler: () => void): void;
}

function requireElement<T extends HTMLElement>(selector: string, ctor: new () => T): T {
  const element = document.querySelector(selector);
  if (!(element instanceof ctor)) {
    throw new Error(`Missing or invalid element: ${selector}`);
  }
  return element;
}

function parseNetcodeMode(value: string): NetcodeMode {
  if (value === "naive-predict" || value === "lockstep") {
    return value;
  }
  return "rollback";
}

function createTextCell(text: string, className?: string): HTMLTableCellElement {
  const cell = document.createElement("td");
  cell.textContent = text;
  if (className !== undefined) {
    cell.className = className;
  }
  return cell;
}

function buildMatrixTable(results: LatencyMatrixResult): HTMLTableElement {
  const table = document.createElement("table");
  const thead = document.createElement("thead");
  const headRow = document.createElement("tr");
  const headers = [
    "Mode",
    "RTT ms",
    "Jitter ms",
    "Delay",
    "Rollbacks",
    "Max Depth",
    "Avg ms",
    "Snapshot B",
    "Desyncs",
    "Max Err m",
    "Stalls",
  ];
  for (const label of headers) {
    const th = document.createElement("th");
    th.textContent = label;
    headRow.appendChild(th);
  }
  thead.appendChild(headRow);
  table.appendChild(thead);

  const tbody = document.createElement("tbody");
  for (const row of results) {
    const tr = document.createElement("tr");
    tr.appendChild(createTextCell(row.mode));
    tr.appendChild(createTextCell(String(row.rttMs)));
    tr.appendChild(createTextCell(String(row.jitterMs)));
    tr.appendChild(createTextCell(`${row.inputDelayTicks}t`));
    tr.appendChild(createTextCell(String(row.rollbackCount)));
    tr.appendChild(createTextCell(String(row.maxRollbackDepth)));
    tr.appendChild(createTextCell(row.avgRollbackMs.toFixed(2)));
    tr.appendChild(createTextCell(String(row.bytesPerSnapshot)));
    tr.appendChild(
      createTextCell(String(row.desyncCount), row.desyncCount === 0 ? "ok-cell" : "bad-cell"),
    );
    tr.appendChild(createTextCell(row.maxOracleErrorMeters.toFixed(3)));
    tr.appendChild(createTextCell(String(row.stallTicks)));
    tbody.appendChild(tr);
  }
  table.appendChild(tbody);
  return table;
}

export function bindPlaygroundControls(): NetcodePlaygroundControls {
  const canvas = requireElement("#netcode-canvas", HTMLCanvasElement);
  const modeSelect = requireElement("#ctrl-mode", HTMLSelectElement);
  const rttSelect = requireElement("#ctrl-rtt", HTMLSelectElement);
  const jitterSelect = requireElement("#ctrl-jitter", HTMLSelectElement);
  const delaySelect = requireElement("#ctrl-delay", HTMLSelectElement);
  const inputSelect = requireElement("#ctrl-input", HTMLSelectElement);
  const ghostCheckbox = requireElement("#ctrl-ghost", HTMLInputElement);
  const resetBtn = requireElement("#btn-reset", HTMLButtonElement);
  const matrixBtn = requireElement("#btn-matrix", HTMLButtonElement);

  const statTicks = requireElement("#stat-ticks", HTMLSpanElement);
  const statRollbacks = requireElement("#stat-rollbacks", HTMLSpanElement);
  const statDepth = requireElement("#stat-depth", HTMLSpanElement);
  const statMs = requireElement("#stat-ms", HTMLSpanElement);
  const statBytes = requireElement("#stat-bytes", HTMLSpanElement);
  const statDesyncs = requireElement("#stat-desyncs", HTMLSpanElement);
  const statErr = requireElement("#stat-err", HTMLSpanElement);
  const statStalls = requireElement("#stat-stalls", HTMLSpanElement);
  const matrixStatus = requireElement("#matrix-status", HTMLDivElement);
  const matrixOutput = requireElement("#matrix-output", HTMLDivElement);

  return {
    canvas,
    readConfig(): NetcodeSessionConfig {
      return {
        mode: parseNetcodeMode(modeSelect.value),
        rttMs: Number.parseInt(rttSelect.value, 10),
        jitterMs: Number.parseInt(jitterSelect.value, 10),
        inputDelayTicks: Number.parseInt(delaySelect.value, 10),
        seed: 2026,
      };
    },
    readInputMode(): InputDriverMode {
      return inputSelect.value === "manual" ? "manual" : "bots";
    },
    readGhostVisible(): boolean {
      return ghostCheckbox.checked;
    },
    updateTelemetry(metrics: NetcodeMetrics): void {
      statTicks.textContent = `${metrics.tick} / ${metrics.confirmedTick}`;
      statRollbacks.textContent = String(metrics.rollbackCount);
      statDepth.textContent = `${metrics.maxRollbackDepth} ticks`;
      statMs.textContent = `${metrics.avgRollbackMs.toFixed(2)} ms`;
      statBytes.textContent = `${metrics.bytesPerSnapshot} B`;
      statDesyncs.textContent = String(metrics.desyncCount);
      statDesyncs.className = metrics.desyncCount === 0 ? "v ok" : "v bad";
      statErr.textContent = `${metrics.maxOracleErrorMeters.toFixed(3)} m`;
      statStalls.textContent = String(metrics.stallTicks);
    },
    setMatrixStatus(message: string): void {
      matrixStatus.textContent = message;
    },
    renderMatrixTable(results: LatencyMatrixResult): void {
      matrixOutput.replaceChildren(buildMatrixTable(results));
    },
    setMatrixRunning(running: boolean): void {
      matrixBtn.disabled = running;
      matrixBtn.textContent = running ? "Running matrix..." : "Run Automated Latency Matrix";
    },
    onConfigChange(handler: () => void): void {
      modeSelect.addEventListener("change", handler);
      rttSelect.addEventListener("change", handler);
      jitterSelect.addEventListener("change", handler);
      delaySelect.addEventListener("change", handler);
    },
    onGhostToggle(handler: (visible: boolean) => void): void {
      ghostCheckbox.addEventListener("change", () => handler(ghostCheckbox.checked));
    },
    onReset(handler: () => void): void {
      resetBtn.addEventListener("click", handler);
    },
    onRunMatrix(handler: () => void): void {
      matrixBtn.addEventListener("click", handler);
    },
  };
}
