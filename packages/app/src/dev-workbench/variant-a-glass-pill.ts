import type {
  DevWorkbenchUiHandle,
  WorkbenchActions,
  WorkbenchSnapshot,
} from "../ui/workbench-port";
import { createGlbModals } from "./dcc-guide-content";
import { createDocSyncer, createTelemetryNodes } from "./inspector-panels";
import { createLevelAndModeControls } from "./mode-control";
import {
  createActionButton,
  createCameraAndOverlayControls,
  createCloseButton,
  el,
  setElementProp,
} from "./ui-helpers";

/**
 * Variant A — Glass Pill + Floating Sheet (Apple / Linear aesthetic).
 * Single compact centered frosted-glass pill at top, borderless right sheet with `<ui-tabs>`,
 * quiet bottom-left telemetry pill, and `<ui-dialog>` for guided Import/Export `.glb`.
 */
export function mountVariantA(
  container: HTMLElement,
  initial: WorkbenchSnapshot,
  actions: WorkbenchActions,
): DevWorkbenchUiHandle {
  const doc = container.ownerDocument;
  const root = el(doc, "div", "gb-variant-root", undefined, "variant-a-root");
  const modals = createGlbModals(doc, "dialog", initial, actions);

  const pill = el(doc, "header", "gb-glass gba-top-pill");
  const { levelSelect, modeSeg } = createLevelAndModeControls(doc, initial, actions);

  let sheetOpen = true;
  const sheet = el(doc, "aside", "gb-glass gba-sheet", undefined, "variant-a-sheet");
  const panelBtn = createActionButton(
    doc,
    "Inspector",
    "gb-btn gb-btn-ghost",
    () => {
      sheetOpen = !sheetOpen;
      sheet.hidden = !sheetOpen;
    },
    "btn-toggle-sheet",
  );
  pill.append(
    el(doc, "span", "gba-brand", "greyboxed"),
    levelSelect.element,
    modeSeg.element,
    createActionButton(
      doc,
      "Import",
      "gb-btn",
      () => {
        modals.openImport();
      },
      "btn-open-import",
    ),
    createActionButton(
      doc,
      "Export",
      "gb-btn gb-btn-primary",
      () => {
        modals.openExport();
      },
      "btn-open-export",
    ),
    panelBtn,
    createCloseButton(doc, () => {
      actions.closeWorkbench();
    }),
  );

  const tabs = doc.createElement("ui-tabs");
  tabs.className = "gb-col";
  tabs.style.flex = "1";
  tabs.setAttribute("default-value", "outliner");
  const tabList = doc.createElement("ui-tabs-list");
  tabList.className = "gb-tabs-list";
  tabList.setAttribute("aria-label", "Inspector Sections");
  for (const [val, label] of [
    ["outliner", "Outliner"],
    ["inspector", "Inspector"],
    ["health", "Health"],
  ] as const) {
    const tab = doc.createElement("ui-tabs-tab");
    tab.className = "gb-tabs-tab";
    tab.setAttribute("value", val);
    const btn = el(doc, "button", undefined, label, `tab-${val}`);
    btn.type = "button";
    tab.append(btn);
    tabList.append(tab);
  }

  const outlinerPanel = doc.createElement("ui-tabs-panel");
  outlinerPanel.className = "gb-scroll";
  outlinerPanel.setAttribute("value", "outliner");
  const outlinerList = el(doc, "div", "gb-entity-list", undefined, "entity-list");
  outlinerPanel.append(outlinerList);

  const inspectorPanel = doc.createElement("ui-tabs-panel");
  inspectorPanel.className = "gb-scroll";
  inspectorPanel.setAttribute("value", "inspector");
  const selectedBody = el(doc, "div", "gb-col", undefined, "selected-body");
  inspectorPanel.append(selectedBody);

  const healthPanel = doc.createElement("ui-tabs-panel");
  healthPanel.className = "gb-scroll";
  healthPanel.setAttribute("value", "health");
  const healthBody = el(doc, "div", "gb-col");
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
  healthPanel.append(sceneControls.element, healthBody);

  tabs.append(tabList, outlinerPanel, inspectorPanel, healthPanel);
  sheet.append(tabs);

  const telemetry = createTelemetryNodes(doc);
  const telemetryPill = el(doc, "div", "gb-glass gba-telemetry");
  telemetryPill.append(telemetry.element);

  const syncDocs = createDocSyncer(doc, { outlinerList, selectedBody, healthBody }, actions, () => {
    setElementProp(tabs, "value", "inspector");
  });
  const sync = (snapshot: WorkbenchSnapshot): void => {
    levelSelect.sync(snapshot.levels, snapshot.levelId);
    modeSeg.sync(snapshot.mode);
    sceneControls.sync(snapshot.overlays);
    telemetry.sync(snapshot);
    modals.sync(snapshot);
    syncDocs(snapshot);
  };
  sync(initial);

  root.append(pill, sheet, telemetryPill, modals.element);
  container.append(root);
  return {
    update: sync,
    dispose(): void {
      root.remove();
    },
  };
}
