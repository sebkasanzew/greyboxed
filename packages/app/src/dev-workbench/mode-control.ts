import type { ViewMode } from "@greyboxed/render-three";
import { readEventDetail } from "../ui/scene-entity-primitive";
import type { WorkbenchActions, WorkbenchSnapshot } from "../ui/workbench-port";
import { createActionButton, createLevelSelect, el, setElementProp } from "./ui-helpers";

interface ModeSegmentedHandle {
  readonly element: HTMLElement;
  sync(mode: ViewMode): void;
}

function createModeSegmentedControl(
  doc: Document,
  initialMode: ViewMode,
  onMode: (mode: ViewMode) => void,
): ModeSegmentedHandle {
  const modeSeg = doc.createElement("ui-segmented-control");
  modeSeg.className = "gb-seg";
  modeSeg.setAttribute("aria-label", "View Mode");
  modeSeg.setAttribute("default-value", initialMode);
  modeSeg.dataset["testid"] = "mode-toggle";

  const indicator = doc.createElement("ui-segmented-control-indicator");
  indicator.className = "gb-seg-indicator";

  const inspectItem = doc.createElement("ui-segmented-control-item");
  inspectItem.className = "gb-seg-item";
  inspectItem.setAttribute("value", "inspect");
  inspectItem.dataset["testid"] = "btn-mode-inspect";
  inspectItem.textContent = "Inspect";

  const playItem = doc.createElement("ui-segmented-control-item");
  playItem.className = "gb-seg-item";
  playItem.setAttribute("value", "playtest");
  playItem.dataset["testid"] = "btn-toggle-playtest";
  playItem.textContent = "Playtest";

  modeSeg.append(indicator, inspectItem, playItem);
  modeSeg.addEventListener("valuechange", (event) => {
    const val = readEventDetail(event).value;
    if (val === "inspect" || val === "playtest") onMode(val);
  });

  return {
    element: modeSeg,
    sync(mode: ViewMode): void {
      setElementProp(modeSeg, "value", mode);
    },
  };
}

export function createLevelAndModeControls(
  doc: Document,
  initial: WorkbenchSnapshot,
  actions: WorkbenchActions,
): {
  readonly levelSelect: ReturnType<typeof createLevelSelect>;
  readonly modeSeg: ModeSegmentedHandle;
} {
  const levelSelect = createLevelSelect(doc, initial.levels, initial.levelId, (id) => {
    actions.selectLevel(id);
  });
  const modeSeg = createModeSegmentedControl(doc, initial.mode, (mode) => {
    actions.setMode(mode);
  });
  return { levelSelect, modeSeg };
}

export function createGlbIoSection(
  doc: Document,
  modals: { openImport(): void; openExport(): void },
): readonly HTMLElement[] {
  return [
    el(doc, "div", "gb-section-label", "glTF 2.0"),
    createActionButton(
      doc,
      "Import .glb…",
      "gb-btn",
      () => {
        modals.openImport();
      },
      "btn-open-import",
    ),
    createActionButton(
      doc,
      "Export .glb…",
      "gb-btn gb-btn-primary",
      () => {
        modals.openExport();
      },
      "btn-open-export",
    ),
  ];
}
