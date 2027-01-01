import type { SimulationEvent, Vec3Meters } from "@greyboxed/contracts";
import type { EntityDelta, ReplayCacheMetrics } from "../src/replay-session";

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className !== undefined) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function makeTable(headers: readonly string[]): {
  table: HTMLTableElement;
  tbody: HTMLTableSectionElement;
} {
  const table = el("table", "ri-table");
  const thead = el("thead");
  const row = el("tr");
  for (const label of headers) row.append(el("th", undefined, label));
  thead.append(row);
  const tbody = el("tbody");
  table.append(thead, tbody);
  return { table, tbody };
}

function makeRow(values: readonly string[]): HTMLTableRowElement {
  const row = el("tr");
  for (const value of values) row.append(el("td", undefined, value));
  return row;
}

function formatVec3(vec: Vec3Meters | null): string {
  return vec === null ? "—" : `${vec.x.toFixed(2)}, ${vec.y.toFixed(2)}, ${vec.z.toFixed(2)}`;
}

function formatNum(value: number | null, digits: number): string {
  return value === null ? "—" : value.toFixed(digits);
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
    const marker = el("button", `ri-marker ${ev.type}`);
    marker.type = "button";
    marker.style.left = `${(ev.tick / denom) * 100}%`;
    marker.title = `${ev.type} @ tick ${String(ev.tick)}`;
    marker.addEventListener("click", () => onSelectTick(ev.tick));
    container.append(marker);
  }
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
    const line = el("div", "ri-kv");
    line.append(el("span", "ri-kv-label", k), el("span", "ri-kv-val", v));
    container.append(line);
  }
}
