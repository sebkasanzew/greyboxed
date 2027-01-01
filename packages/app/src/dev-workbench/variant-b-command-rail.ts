import type {
  DevWorkbenchUiHandle,
  WorkbenchActions,
  WorkbenchSnapshot,
} from "../ui/workbench-port";
import { createGlbModals } from "./dcc-guide-content";
import { createDocSyncer, createSwitchVariantSync, createTelemetryNodes } from "./inspector-panels";
import {
  createActionButton,
  createCameraAndOverlayControls,
  createCloseButton,
  createLevelSelect,
  createSwitchRow,
  el,
} from "./ui-helpers";

/**
 * Variant B — Left Command Rail + Collapsible Bottom Dock (Raycast / minimal engine aesthetic).
 * Zero top bar. Left vertical floating rail for level, mode switch, camera, overlays & glTF I/O.
 * Bottom `<ui-collapsible>` 3-column dock + `<ui-drawer side="right">` for Import/Export `.glb`.
 */
export function mountVariantB(
  container: HTMLElement,
  initial: WorkbenchSnapshot,
  actions: WorkbenchActions,
): DevWorkbenchUiHandle {
  const doc = container.ownerDocument;
  const root = el(doc, "div", "gb-variant-root", undefined, "variant-b-root");
  const modals = createGlbModals(doc, "drawer", initial, actions);

  const rail = el(doc, "aside", "gb-glass gbb-rail");
  const levelSelect = createLevelSelect(doc, initial.levels, initial.levelId, (id) => {
    actions.selectLevel(id);
  });
  const modeSwitch = createSwitchRow(
    doc,
    "Playtest",
    initial.mode === "playtest",
    (checked) => {
      actions.setMode(checked ? "playtest" : "inspect");
    },
    "btn-toggle-playtest",
  );
  const sceneControls = createCameraAndOverlayControls(
    doc,
    initial.overlays,
    (preset) => {
      actions.setCameraPreset(preset);
    },
    (partial) => {
      actions.setOverlay(partial);
    },
  );
  const railHead = el(doc, "div", "gb-row-between");
  railHead.append(
    el(doc, "span", "gba-brand", "greyboxed"),
    createCloseButton(doc, () => {
      actions.closeWorkbench();
    }),
  );
  rail.append(
    railHead,
    el(doc, "div", "gb-section-label", "Level"),
    levelSelect.element,
    modeSwitch.element,
    sceneControls.element,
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
  );

  const dockWrap = el(doc, "section", "gb-glass gbb-dock-wrap");
  const collapsible = doc.createElement("ui-collapsible");
  collapsible.setAttribute("default-open", "");
  const trigWrap = doc.createElement("ui-collapsible-trigger");
  const dockBtn = el(
    doc,
    "button",
    "gb-btn gb-btn-ghost gb-btn-sm",
    "Scene Dock",
    "btn-dock-toggle",
  );
  dockBtn.type = "button";
  trigWrap.append(dockBtn);
  const telemetry = createTelemetryNodes(doc);
  const dockHeader = el(doc, "div", "gb-row-between");
  dockHeader.append(trigWrap, telemetry.element);

  const panel = doc.createElement("ui-collapsible-panel");
  const grid = el(doc, "div", "gbb-dock-grid");
  const outlinerList = el(doc, "div", "gb-entity-list", undefined, "entity-list");
  const selectedBody = el(doc, "div", "gb-col", undefined, "selected-body");
  const healthBody = el(doc, "div", "gb-col");
  const wrapCol = (title: string, body: HTMLElement): HTMLElement => {
    const col = el(doc, "div", "gb-col");
    col.append(el(doc, "div", "gb-section-label", title), body);
    return col;
  };
  grid.append(
    wrapCol("Outliner", outlinerList),
    wrapCol("Selected Entity", selectedBody),
    wrapCol("Health & JSON", healthBody),
  );
  panel.append(grid);
  collapsible.append(dockHeader, panel);
  dockWrap.append(collapsible);

  const syncDocs = createDocSyncer(doc, { outlinerList, selectedBody, healthBody }, actions);
  const sync = createSwitchVariantSync({
    levelSelect,
    modeSwitch,
    sceneControls,
    telemetry,
    modals,
    syncDocs,
  });
  sync(initial);

  root.append(rail, dockWrap, modals.element);
  container.append(root);
  return {
    update: sync,
    dispose(): void {
      root.remove();
    },
  };
}
