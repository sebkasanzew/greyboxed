import type {
  DevWorkbenchUiHandle,
  WorkbenchActions,
  WorkbenchSnapshot,
} from "../ui/workbench-port";
import { createGlbModals } from "./dcc-guide-content";
import { createHidableIsland } from "./hidable-island";
import { createDocSyncer, createTelemetryNodes, formatLintBadge } from "./inspector-panels";
import { createGlbIoSection, createLevelAndModeControls } from "./mode-control";
import { createCameraAndOverlayControls, createCloseButton, el } from "./ui-helpers";

interface SchemaViewState {
  readonly dotClass: string;
  readonly showChip: boolean;
  readonly chipText: string;
  readonly ariaLabel: string;
  readonly errorText: string;
}

function deriveSchemaViewState(snapshot: WorkbenchSnapshot): SchemaViewState {
  const lint = formatLintBadge(snapshot.lintFindings);
  const errorText = snapshot.schemaError ?? "";
  if (!snapshot.schemaValid) {
    return {
      dotClass: "gb-dot gb-dot-err",
      showChip: true,
      chipText: "ERR",
      ariaLabel: `Schema invalid: ${errorText || "error"}`,
      errorText,
    };
  }
  return {
    dotClass: lint.dotClass,
    showChip: snapshot.lintFindings.length > 0,
    chipText: lint.compactText,
    ariaLabel: `Schema valid, ${lint.text}`,
    errorText,
  };
}

function createSchemaIndicator(doc: Document): {
  readonly element: HTMLElement;
  readonly healthBody: HTMLElement;
  sync(snapshot: WorkbenchSnapshot): void;
} {
  const pop = doc.createElement("ui-popover");
  pop.className = "gbd-schema-popover";
  const trig = doc.createElement("ui-popover-trigger");
  const btn = el(doc, "button", "gb-btn gbd-schema-btn", undefined, "btn-health-popover");
  btn.type = "button";
  const dot = el(doc, "span", "gb-dot");
  const countChip = el(doc, "span", "gb-mono gbd-schema-count", "");
  countChip.hidden = true;
  btn.append(dot, el(doc, "span", "gbd-schema-label", "Schema"), countChip);
  trig.append(btn);

  const content = doc.createElement("ui-popover-content");
  content.setAttribute("side", "right");
  content.setAttribute("side-offset", "20");
  content.setAttribute("hidden", "");
  content.dataset["testid"] = "schema-popover-content";
  const popBody = el(doc, "div", "gb-popover-wide");
  const schemaErrorBanner = el(doc, "div", "gbd-schema-error", undefined, "schema-error-detail");
  schemaErrorBanner.hidden = true;
  const healthBody = el(doc, "div", "gb-col");
  popBody.append(schemaErrorBanner, healthBody);
  content.append(popBody);
  pop.append(trig, content);

  return {
    element: pop,
    healthBody,
    sync(snapshot: WorkbenchSnapshot): void {
      const view = deriveSchemaViewState(snapshot);
      dot.className = view.dotClass;
      countChip.hidden = !view.showChip;
      countChip.textContent = view.chipText;
      btn.setAttribute("aria-label", view.ariaLabel);
      schemaErrorBanner.hidden = view.errorText.length === 0;
      schemaErrorBanner.textContent = view.errorText;
    },
  };
}

function createOutlinerPopover(doc: Document): {
  readonly element: HTMLElement;
  readonly outlinerList: HTMLElement;
} {
  const pop = doc.createElement("ui-popover");
  const trig = doc.createElement("ui-popover-trigger");
  const btn = el(doc, "button", "gb-btn gb-btn-sm", "Outliner", "btn-outliner-popover");
  btn.type = "button";
  trig.append(btn);
  const content = doc.createElement("ui-popover-content");
  content.setAttribute("hidden", "");
  const wrap = el(doc, "div", "gb-popover-wide");
  const outlinerList = el(doc, "div", "gb-entity-list", undefined, "entity-list");
  wrap.append(el(doc, "div", "gb-section-label", "Scene Outliner"), outlinerList);
  content.append(wrap);
  pop.append(trig, content);
  return { element: pop, outlinerList };
}

function makeBottomIsland(
  doc: Document,
  testId: string,
  bodyTestId: string,
  label: string,
  bodyClassName: string,
): ReturnType<typeof createHidableIsland> {
  return createHidableIsland(doc, {
    edge: "bottom",
    testId,
    bodyTestId,
    label,
    className: "gbd-bottom-island",
    bodyClassName,
  });
}

function createVariantDRail(
  doc: Document,
  initial: WorkbenchSnapshot,
  actions: WorkbenchActions,
  modals: ReturnType<typeof createGlbModals>,
): {
  readonly rail: ReturnType<typeof createHidableIsland>;
  readonly sceneControls: ReturnType<typeof createCameraAndOverlayControls>;
} {
  const rail = createHidableIsland(doc, {
    edge: "left",
    testId: "toggle-island-rail",
    bodyTestId: "island-rail-body",
    label: "tools rail",
    className: "gbd-rail-island",
    bodyClassName: "gbd-rail-body",
  });
  const sceneControls = createCameraAndOverlayControls(
    doc,
    initial.overlays,
    (preset) => actions.setCameraPreset(preset),
    (partial) => actions.setOverlay(partial),
  );
  rail.body.append(sceneControls.element, ...createGlbIoSection(doc, modals));
  return { rail, sceneControls };
}

/**
 * Variant D — Hybrid (synthesized from A/B/C user feedback).
 * Top-center minimal hidable pill (A), left hidable rail (B) with Schema popover (C),
 * bottom-left mode-aware hidable Selected Entity (C) / Playtest Status Bar (A).
 */
export function mountVariantD(
  container: HTMLElement,
  initial: WorkbenchSnapshot,
  actions: WorkbenchActions,
): DevWorkbenchUiHandle {
  const doc = container.ownerDocument;
  const root = el(doc, "div", "gb-variant-root", undefined, "variant-d-root");
  const modals = createGlbModals(doc, "dialog", initial, actions);
  const schema = createSchemaIndicator(doc);

  const topIsland = createHidableIsland(doc, {
    edge: "top",
    testId: "toggle-island-top",
    bodyTestId: "island-top-body",
    label: "top bar",
    className: "gbd-top-island",
    bodyClassName: "gbd-top-pill",
  });
  const { levelSelect, modeSeg } = createLevelAndModeControls(doc, initial, actions);
  topIsland.body.append(
    levelSelect.element,
    modeSeg.element,
    createCloseButton(doc, () => actions.closeWorkbench()),
  );

  const { rail: railIsland, sceneControls } = createVariantDRail(doc, initial, actions, modals);
  railIsland.body.append(schema.element);
  const inspectorIsland = makeBottomIsland(
    doc,
    "toggle-island-inspector",
    "island-inspector-body",
    "selection inspector",
    "gbd-inspector-body",
  );
  const outliner = createOutlinerPopover(doc);
  const inspectorHead = el(doc, "div", "gb-row-between");
  inspectorHead.style.width = "100%";
  inspectorHead.append(el(doc, "span", "gb-section-label", "Selection"), outliner.element);
  const selectedBody = el(doc, "div", "gb-col", undefined, "selected-body");
  inspectorIsland.body.append(inspectorHead, selectedBody);

  const statusIsland = makeBottomIsland(
    doc,
    "toggle-island-status",
    "island-status-body",
    "playtest status bar",
    "gbd-status-body",
  );
  const telemetry = createTelemetryNodes(doc);
  const backendVal = el(doc, "strong", "gb-mono", initial.telemetry.backend, "telemetry-backend");
  const backendPair = el(doc, "span", "gb-muted");
  backendPair.append("Backend ", backendVal);
  telemetry.element.append(backendPair);
  statusIsland.body.append(telemetry.element);

  const syncDocs = createDocSyncer(
    doc,
    { outlinerList: outliner.outlinerList, selectedBody, healthBody: schema.healthBody },
    actions,
  );
  const sync = (snapshot: WorkbenchSnapshot): void => {
    const isPlaytest = snapshot.mode === "playtest";
    inspectorIsland.element.hidden = isPlaytest;
    statusIsland.element.hidden = !isPlaytest;
    levelSelect.sync(snapshot.levels, snapshot.levelId);
    modeSeg.sync(snapshot.mode);
    sceneControls.sync(snapshot.overlays);
    schema.sync(snapshot);
    telemetry.sync(snapshot);
    backendVal.textContent = snapshot.telemetry.backend;
    modals.sync(snapshot);
    syncDocs(snapshot);
  };
  sync(initial);

  root.append(
    topIsland.element,
    railIsland.element,
    inspectorIsland.element,
    statusIsland.element,
    modals.element,
  );
  container.append(root);
  return {
    update: sync,
    dispose(): void {
      topIsland.dispose();
      railIsland.dispose();
      inspectorIsland.dispose();
      statusIsland.dispose();
      root.remove();
    },
  };
}
