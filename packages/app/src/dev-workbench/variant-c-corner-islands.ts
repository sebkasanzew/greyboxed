import type {
  DevWorkbenchUiHandle,
  WorkbenchActions,
  WorkbenchSnapshot,
} from "../ui/workbench-port";
import { createGlbModals } from "./dcc-guide-content";
import {
  createDocSyncer,
  createSwitchVariantSync,
  createTelemetryNodes,
  formatLintBadge,
} from "./inspector-panels";
import {
  createActionButton,
  createCameraAndOverlayControls,
  createCloseButton,
  createLevelSelect,
  createSwitchRow,
  el,
} from "./ui-helpers";

/**
 * Variant C — Corner Islands + Command Popovers (Figma zero-chrome canvas aesthetic).
 * Zero bars, zero sidebars: 4 compact corner islands backed by `<ui-popover>` panels
 * and `<ui-dialog>` for guided Import/Export `.glb`.
 */
export function mountVariantC(
  container: HTMLElement,
  initial: WorkbenchSnapshot,
  actions: WorkbenchActions,
): DevWorkbenchUiHandle {
  const doc = container.ownerDocument;
  const root = el(doc, "div", "gb-variant-root", undefined, "variant-c-root");
  const modals = createGlbModals(doc, "dialog", initial, actions);

  const tl = el(doc, "div", "gb-glass gbc-tl");
  const levelSelect = createLevelSelect(doc, initial.levels, initial.levelId, (id) => {
    actions.selectLevel(id);
  });
  const healthPop = doc.createElement("ui-popover");
  const healthTrig = doc.createElement("ui-popover-trigger");
  const healthDot = el(doc, "span", "gb-dot");
  const healthBtn = el(doc, "button", "gb-btn gb-btn-sm", undefined, "btn-health-popover");
  healthBtn.type = "button";
  const healthText = el(doc, "span", undefined, "OK");
  healthBtn.append(healthDot, healthText);
  healthTrig.append(healthBtn);
  const healthContent = doc.createElement("ui-popover-content");
  healthContent.setAttribute("hidden", "");
  const healthBody = el(doc, "div", "gb-popover-wide");
  healthContent.append(healthBody);
  healthPop.append(healthTrig, healthContent);
  tl.append(levelSelect.element, healthPop);

  const tr = el(doc, "div", "gb-glass gbc-tr");
  const modeSwitch = createSwitchRow(
    doc,
    "Play",
    initial.mode === "playtest",
    (checked) => {
      actions.setMode(checked ? "playtest" : "inspect");
    },
    "btn-toggle-playtest",
  );
  const toolsPop = doc.createElement("ui-popover");
  const toolsTrig = doc.createElement("ui-popover-trigger");
  const toolsBtn = el(doc, "button", "gb-btn gb-btn-sm", "Tools", "btn-tools-popover");
  toolsBtn.type = "button";
  toolsTrig.append(toolsBtn);
  const toolsContent = doc.createElement("ui-popover-content");
  toolsContent.setAttribute("hidden", "");
  const toolsBody = el(doc, "div", "gb-popover-wide");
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
  toolsBody.append(
    sceneControls.element,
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
  );
  toolsContent.append(toolsBody);
  toolsPop.append(toolsTrig, toolsContent);
  tr.append(
    modeSwitch.element,
    toolsPop,
    createCloseButton(doc, () => {
      actions.closeWorkbench();
    }),
  );

  const bl = el(doc, "div", "gb-glass gbc-bl");
  const blHead = el(doc, "div", "gb-row-between");
  blHead.style.width = "100%";
  const outlinerPop = doc.createElement("ui-popover");
  const outlinerTrig = doc.createElement("ui-popover-trigger");
  const outlinerBtn = el(doc, "button", "gb-btn gb-btn-sm", "Outliner", "btn-outliner-popover");
  outlinerBtn.type = "button";
  outlinerTrig.append(outlinerBtn);
  const outlinerContent = doc.createElement("ui-popover-content");
  outlinerContent.setAttribute("hidden", "");
  const outlinerWrap = el(doc, "div", "gb-popover-wide");
  const outlinerList = el(doc, "div", "gb-entity-list", undefined, "entity-list");
  outlinerWrap.append(el(doc, "div", "gb-section-label", "Scene Outliner"), outlinerList);
  outlinerContent.append(outlinerWrap);
  outlinerPop.append(outlinerTrig, outlinerContent);
  blHead.append(el(doc, "span", "gb-section-label", "Selection"), outlinerPop);
  const selectedBody = el(doc, "div", "gb-col", undefined, "selected-body");
  bl.append(blHead, selectedBody);

  const br = el(doc, "div", "gb-glass gbc-br");
  const telemetry = createTelemetryNodes(doc);
  br.append(telemetry.element);

  const syncDocs = createDocSyncer(doc, { outlinerList, selectedBody, healthBody }, actions);
  const sync = createSwitchVariantSync(
    { levelSelect, modeSwitch, sceneControls, telemetry, modals, syncDocs },
    (snapshot) => {
      const lint = formatLintBadge(snapshot.lintFindings);
      healthDot.className = snapshot.schemaValid ? lint.dotClass : "gb-dot gb-dot-err";
      healthText.textContent = snapshot.schemaValid ? lint.compactText : "ERR";
    },
  );
  sync(initial);

  root.append(tl, tr, bl, br, modals.element);
  container.append(root);
  return {
    update: sync,
    dispose(): void {
      root.remove();
    },
  };
}
