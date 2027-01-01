import type { EvalTabId } from "./playground-effect-eval-data";
import type { TaskFilter } from "./playground-effect-eval-matrix";
import {
  renderCodeDiffs,
  renderMatrix,
  renderOverview,
  renderVerdict,
} from "./playground-effect-eval-views";
import { readEventDetail } from "./ui/scene-entity-primitive";

const TABS: readonly { readonly id: EvalTabId; readonly label: string }[] = [
  { id: "overview", label: "Overview & Charts" },
  { id: "matrix", label: "22-Test Matrix" },
  { id: "code", label: "Code Diff Explorer" },
  { id: "verdict", label: "Package Verdict" },
];

const KPIS: readonly {
  readonly label: string;
  readonly value: string;
  readonly sub: string;
  readonly tone: string;
}[] = [
  {
    label: "Control Hidden Pass",
    value: "16 / 22",
    sub: "72.7% · 1 TS 7 error",
    tone: "ev-accent-ok",
  },
  {
    label: "Effect v4 Hidden Pass",
    value: "3 / 22",
    sub: "13.6% · 18 TS 7 errors",
    tone: "ev-accent-bad",
  },
  {
    label: "Effect.gen 60 Hz Tax",
    value: "58.11×",
    sub: "0.8833 µs vs 0.0152 µs sync",
    tone: "ev-accent-bad",
  },
  {
    label: "Effect + Schema Gzip",
    value: "31.04 kB",
    sub: "113.04 kB raw · 80.42 MB disk",
    tone: "ev-accent-warn",
  },
  {
    label: "index.html Bundle Delta",
    value: "0.00 kB",
    sub: "Zero effect runtime in app",
    tone: "ev-accent-ok",
  },
];

const TAB_BY_VALUE = new Map<string, EvalTabId>(TABS.map((tab) => [tab.id, tab.id]));

function readTabValue(event: Event): EvalTabId | undefined {
  const detail = readEventDetail(event);
  return typeof detail.value === "string" ? TAB_BY_VALUE.get(detail.value) : undefined;
}

function requireEl(selector: string): HTMLElement {
  const node = document.querySelector<HTMLElement>(selector);
  if (node === null) {
    throw new Error(`Missing explorer element: ${selector}`);
  }
  return node;
}

function mountKpis(container: HTMLElement): void {
  const nodes: HTMLElement[] = [];
  for (const kpi of KPIS) {
    const card = document.createElement("div");
    card.className = "ev-kpi";
    const label = document.createElement("div");
    label.className = "ev-kpi-label";
    label.textContent = kpi.label;
    const value = document.createElement("div");
    value.className = `ev-kpi-value ${kpi.tone}`;
    value.textContent = kpi.value;
    const sub = document.createElement("div");
    sub.className = "ev-kpi-sub";
    sub.textContent = kpi.sub;
    card.append(label, value, sub);
    nodes.push(card);
  }
  container.replaceChildren(...nodes);
}

function buildTabs(): HTMLElement {
  const seg = document.createElement("ui-segmented-control");
  seg.className = "ev-seg";
  seg.setAttribute("aria-label", "Evaluation View");
  seg.setAttribute("default-value", "overview");
  seg.dataset["testid"] = "ev-tabs";
  const indicator = document.createElement("ui-segmented-control-indicator");
  indicator.className = "ev-seg-indicator";
  seg.append(indicator);
  for (const tab of TABS) {
    const item = document.createElement("ui-segmented-control-item");
    item.className = "ev-seg-item";
    item.setAttribute("value", tab.id);
    item.dataset["testid"] = `ev-tab-${tab.id}`;
    item.textContent = tab.label;
    seg.append(item);
  }
  return seg;
}

async function boot(): Promise<void> {
  await import("@ui-sdk/web/segmented-control");
  mountKpis(requireEl("#ev-kpis"));
  const view = requireEl("#ev-view");
  const tabsSlot = requireEl("#ev-tabs-slot");
  const tabs = buildTabs();
  tabsSlot.append(tabs);

  let activeTab: EvalTabId = "overview";
  let taskFilter: TaskFilter = "all";

  const render = (): void => {
    view.dataset["activeTab"] = activeTab;
    if (activeTab === "overview") {
      renderOverview(view);
      return;
    }
    if (activeTab === "matrix") {
      renderMatrix(view, taskFilter, (next) => {
        taskFilter = next;
        render();
      });
      return;
    }
    if (activeTab === "code") {
      renderCodeDiffs(view);
      return;
    }
    renderVerdict(view);
  };

  tabs.addEventListener("valuechange", (event) => {
    const next = readTabValue(event);
    if (next !== undefined && next !== activeTab) {
      activeTab = next;
      render();
    }
  });

  render();
}

void boot();
