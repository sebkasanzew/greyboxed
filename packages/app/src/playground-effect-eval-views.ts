import {
  ARM_SUMMARIES,
  type BarMetric,
  BUNDLE_BARS,
  PACKAGE_VERDICTS,
  PASS_RATE_BARS,
  PERF_HEAP_BARS,
  PERF_LATENCY_BARS,
} from "./playground-effect-eval-data";
import { CODE_COMPARISONS, type TaskFilter, TEST_MATRIX } from "./playground-effect-eval-matrix";

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className !== undefined) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function makeTable(headers: readonly string[], rows: readonly HTMLTableRowElement[]): HTMLElement {
  const wrap = el("div", "ev-table-wrap");
  const table = el("table", "ev-table");
  const headRow = el("tr");
  for (const label of headers) headRow.append(el("th", undefined, label));
  const thead = el("thead");
  thead.append(headRow);
  const tbody = el("tbody");
  tbody.append(...rows);
  table.append(thead, tbody);
  wrap.append(table);
  return wrap;
}

function pill(pass: boolean): HTMLSpanElement {
  return el("span", pass ? "ev-pill ev-pill-pass" : "ev-pill ev-pill-fail", pass ? "PASS" : "FAIL");
}

function barChartCard(
  title: string,
  subtitle: string,
  bars: readonly BarMetric[],
  maxOverride?: number,
): HTMLElement {
  const card = el("article", "ev-card");
  card.append(el("h2", undefined, title), el("p", "ev-note", subtitle));
  const maxVal = maxOverride ?? Math.max(...bars.map((b) => b.value), 0.0001);
  for (const bar of bars) {
    const row = el("div", "ev-bar-row");
    const meta = el("div", "ev-bar-meta");
    meta.append(el("span", undefined, bar.label), el("strong", undefined, bar.display));
    const track = el("div", "ev-bar-track");
    const fill = el("div", "ev-bar-fill");
    fill.style.width = `${Math.max(0, Math.min(100, (bar.value / maxVal) * 100)).toFixed(2)}%`;
    fill.style.background = bar.color;
    track.append(fill);
    row.append(meta, track);
    card.append(row);
  }
  return card;
}

function buildFilterBar(filter: TaskFilter, onChange: (next: TaskFilter) => void): HTMLElement {
  const bar = el("div", "ev-filter-bar");
  const items: readonly { readonly id: TaskFilter; readonly label: string }[] = [
    { id: "all", label: "All 22 Tests" },
    { id: "task1", label: "Task 1 (12)" },
    { id: "task2", label: "Task 2 (10)" },
  ];
  for (const item of items) {
    const btn = el("button", "ev-filter-btn", item.label);
    btn.type = "button";
    btn.setAttribute("aria-pressed", String(filter === item.id));
    btn.dataset["testid"] = `ev-filter-${item.id}`;
    btn.addEventListener("click", () => onChange(item.id));
    bar.append(btn);
  }
  return bar;
}

export function renderOverview(container: HTMLElement): void {
  const grid = el("div", "ev-grid-2");
  grid.append(
    barChartCard("Hidden Suite Pass Rate", "22 tests (T1: 12, T2: 10).", PASS_RATE_BARS, 100),
    barChartCard("Vite 8.4.6 Gzip Bundle Size", "Probes vs existing Zod chunk.", BUNDLE_BARS),
    barChartCard(
      "60 Hz Tick Latency (µs/tick)",
      "50k ticks × 3 runs (lower better).",
      PERF_LATENCY_BARS,
    ),
    barChartCard(
      "60 Hz Median Heap Delta (MB)",
      "node --expose-gc; checksum 2.198595.",
      PERF_HEAP_BARS,
    ),
  );
  const rows = ARM_SUMMARIES.map((arm) => {
    const tr = el("tr");
    const cls = arm.passed === arm.total - 1 ? "ev-accent-ok" : "ev-accent-bad";
    tr.append(
      el("td", undefined, arm.label),
      el("td", cls, `${String(arm.passed)} / ${String(arm.total)}`),
      el("td", undefined, String(arm.tsErrors)),
      el("td", undefined, String(arm.oxlintErrors)),
      el("td", undefined, String(arm.biomeErrors)),
      el("td", undefined, String(arm.loc)),
      el("td", undefined, String(arm.unhandledRejections)),
      el("td", undefined, arm.summary),
    );
    return tr;
  });
  const card = el("article", "ev-card");
  card.append(
    el("h2", undefined, "Arm-by-Arm Scorecard (n = 1/arm, single-shot flash_lite)"),
    makeTable(["Arm", "Passed", "TS 7", "Oxlint", "Biome", "LOC", "Unhandled", "Root Cause"], rows),
  );
  container.replaceChildren(grid, card);
}

export function renderMatrix(
  container: HTMLElement,
  filter: TaskFilter,
  onFilterChange: (next: TaskFilter) => void,
): void {
  const source = filter === "all" ? TEST_MATRIX : TEST_MATRIX.filter((r) => r.task === filter);
  const rows = source.map((row) => {
    const tr = el("tr");
    const cCell = el("td");
    const eCell = el("td");
    cCell.append(pill(row.controlPass));
    eCell.append(pill(row.effectPass));
    tr.append(
      el("td", undefined, row.task === "task1" ? "T1" : "T2"),
      el("td", undefined, String(row.index)),
      el("td", undefined, row.title),
      cCell,
      eCell,
      el("td", undefined, row.note),
    );
    return tr;
  });
  const card = el("article", "ev-card");
  card.append(
    el("h2", undefined, "22-Test Hidden Grading Matrix"),
    buildFilterBar(filter, onFilterChange),
    makeTable(["Task", "#", "Test Case", "Control", "Effect v4", "Notes"], rows),
  );
  container.replaceChildren(card);
}

export function renderCodeDiffs(container: HTMLElement): void {
  const cards = CODE_COMPARISONS.map((cmp) => {
    const card = el("article", "ev-card");
    const grid = el("div", "ev-grid-2");
    const left = el("div");
    left.append(el("p", "ev-bar-meta", cmp.leftLabel), el("pre", "ev-code", cmp.leftCode));
    const right = el("div");
    right.append(el("p", "ev-bar-meta", cmp.rightLabel), el("pre", "ev-code", cmp.rightCode));
    grid.append(left, right);
    card.append(el("h2", undefined, cmp.title), el("p", "ev-note", cmp.subtitle), grid);
    return card;
  });
  container.replaceChildren(...cards);
}

export function renderVerdict(container: HTMLElement): void {
  const rows = PACKAGE_VERDICTS.map((row) => {
    const tr = el("tr");
    const badgeCell = el("td");
    const badgeCls = row.verdict === "Defer" ? "ev-pill ev-pill-defer" : "ev-pill ev-pill-fail";
    badgeCell.append(el("span", badgeCls, row.verdict));
    tr.append(el("td", undefined, row.pkg), badgeCell, el("td", undefined, row.rationale));
    return tr;
  });
  const card = el("article", "ev-card");
  card.append(
    el("h2", undefined, "Package-by-Package Adoption Verdict"),
    el(
      "p",
      undefined,
      "Keep greyboxed on pure TypeScript + zod@4.6.7 + standard AbortController. effect@4.2.3 is TS 7.1.2-compatible (0 internal .d.ts errors), but its breaking v4 API surface, bundle/disk weight, and 20×–58× tick overhead make it a net negative for core packages.",
    ),
    makeTable(["Package", "Recommendation", "Rationale"], rows),
  );
  const caveat = el("article", "ev-card");
  caveat.append(
    el("h2", undefined, "Methodology & Sample-Size Caveat"),
    el(
      "p",
      undefined,
      "Single-shot n = 1 per arm with flash_lite (no compiler repair loop). A single tsc pass would catch 2a-control's `.value` typo (lifting Control toward 9/10 on Task 2) as well as 1b-effect's `await`-in-generator and 2b-effect's renamed v3 methods. Even with a verified 1-page v4 cheatsheet, out-of-the-box reliability favored Control (16/22 vs 3/22).",
    ),
    el(
      "p",
      "ev-note",
      "Unpacked npm footprint: effect@4.2.3 = 80.42 MB (4,768 files) vs zod@4.6.7 = 6.15 MB (840 files) — 13.1× heavier.",
    ),
  );
  container.replaceChildren(card, caveat);
}
