import type { WorkbenchActions, WorkbenchSnapshot } from "../ui/workbench-port";
import { createActionButton, el } from "./ui-helpers";

function renderOutlinerInto(
  doc: Document,
  container: HTMLElement,
  snapshot: WorkbenchSnapshot,
  onSelect: (id: string) => void,
): void {
  container.replaceChildren();
  for (const item of snapshot.outliner) {
    const selected = item.id === snapshot.selectedId;
    const btn = el(doc, "button", selected ? "gb-entity-item selected" : "gb-entity-item");
    btn.type = "button";
    btn.dataset["testid"] = `outliner-item-${item.id}`;
    btn.append(
      el(doc, "span", `gb-pill gb-pill-${item.kind}`, item.badge),
      el(doc, "span", undefined, item.gltfName),
    );
    btn.addEventListener("click", () => {
      onSelect(item.id);
    });
    container.append(btn);
  }
}

function renderInspectorInto(
  doc: Document,
  container: HTMLElement,
  snapshot: WorkbenchSnapshot,
): void {
  container.replaceChildren();
  const entity = snapshot.selectedEntity;
  if (entity === null) {
    container.append(
      el(doc, "div", "gb-muted", "Click an entity in 3D or the outliner to inspect gb_* metadata."),
    );
    return;
  }
  const { position: pos, rotation: q } = entity;
  const rows: readonly (readonly [string, string])[] = [
    ["Pos", `${pos.x.toFixed(2)}, ${pos.y.toFixed(2)}, ${pos.z.toFixed(2)} m`],
    ...(q === undefined
      ? []
      : [
          [
            "Rot",
            `${q.x.toFixed(2)}, ${q.y.toFixed(2)}, ${q.z.toFixed(2)}, ${q.w.toFixed(2)}`,
          ] as const,
        ]),
    ["Collider", entity.colliderSummary],
    ["Visual", entity.visualSummary],
    ...entity.details,
  ];
  container.append(
    el(doc, "div", "gb-mono", entity.gltfName, "selected-id"),
    el(doc, "div", "gb-muted", entity.category),
  );
  for (const [k, v] of rows) {
    const r = el(doc, "div", "gb-kv-row");
    r.append(el(doc, "span", "gb-muted", k), el(doc, "code", "gb-kv-val", v));
    container.append(r);
  }
  const extras = el(doc, "div", "gb-extras-box", undefined, "custom-props-box");
  extras.append(el(doc, "div", "gb-section-label", "Custom Properties (gb_*)"));
  for (const [k, v] of entity.customProperties) {
    const r = el(doc, "div", "gb-kv-row");
    r.append(el(doc, "span", "gb-muted", k), el(doc, "code", "gb-kv-val", v));
    extras.append(r);
  }
  container.append(extras);
}

export function formatLintBadge(findings: WorkbenchSnapshot["lintFindings"]): {
  readonly className: string;
  readonly text: string;
  readonly dotClass: string;
  readonly compactText: string;
} {
  const errCount = findings.filter((f) => f.severity === "error").length;
  const warnCount = findings.length - errCount;
  if (findings.length === 0) {
    return {
      className: "gb-badge gb-badge-ok",
      text: "LINT OK (0)",
      dotClass: "gb-dot",
      compactText: "OK",
    };
  }
  return {
    className: errCount > 0 ? "gb-badge gb-badge-err" : "gb-badge gb-badge-warn",
    text: `LINT ${errCount}E / ${warnCount}W`,
    dotClass: errCount > 0 ? "gb-dot gb-dot-err" : "gb-dot gb-dot-warn",
    compactText: errCount > 0 ? `${errCount}E` : `${warnCount}W`,
  };
}

export function createDocSyncer(
  doc: Document,
  targets: {
    readonly outlinerList: HTMLElement;
    readonly selectedBody: HTMLElement;
    readonly healthBody: HTMLElement;
  },
  actions: WorkbenchActions,
  onAfterSelect?: () => void,
): (snapshot: WorkbenchSnapshot) => void {
  let lastDocKey = "";
  return (snapshot: WorkbenchSnapshot): void => {
    const docKey = [
      snapshot.levelId,
      snapshot.sourceLabel,
      snapshot.selectedId ?? "",
      snapshot.statusMessage,
      String(snapshot.schemaValid),
      String(snapshot.lintFindings.length),
    ].join("|");
    if (docKey === lastDocKey) return;
    lastDocKey = docKey;
    renderOutlinerInto(doc, targets.outlinerList, snapshot, (id) => {
      actions.selectEntity(id);
      onAfterSelect?.();
    });
    renderInspectorInto(doc, targets.selectedBody, snapshot);
    renderHealthInto(doc, targets.healthBody, snapshot, actions);
  };
}

function renderHealthInto(
  doc: Document,
  container: HTMLElement,
  snapshot: WorkbenchSnapshot,
  actions: WorkbenchActions,
): void {
  const lint = formatLintBadge(snapshot.lintFindings);
  const badges = el(doc, "div", "gb-row-wrap");
  badges.append(
    el(
      doc,
      "span",
      snapshot.schemaValid ? "gb-badge gb-badge-ok" : "gb-badge gb-badge-err",
      snapshot.schemaValid ? "SCHEMA VALID" : "SCHEMA INVALID",
      "schema-badge",
    ),
    el(doc, "span", lint.className, lint.text, "lint-badge"),
  );
  const grid = el(doc, "div", "gb-stats-grid", undefined, "counts-grid");
  for (const [k, v] of snapshot.stats) {
    const cell = el(doc, "div", "gb-stat-cell");
    cell.append(el(doc, "span", "gb-muted", k), el(doc, "strong", undefined, v));
    grid.append(cell);
  }
  const list = el(doc, "ul", "gb-lint-list", undefined, "lint-list");
  for (const finding of snapshot.lintFindings) {
    list.append(
      el(
        doc,
        "li",
        finding.severity === "error" ? "gb-lint-err" : "gb-lint-warn",
        `[${finding.code}] ${finding.message}`,
      ),
    );
  }
  const jsonHead = el(doc, "div", "gb-row-between");
  jsonHead.append(
    el(doc, "span", "gb-section-label", "Compiled JSON"),
    createActionButton(
      doc,
      "Copy JSON",
      "gb-btn gb-btn-sm",
      () => {
        void actions.copyJson();
      },
      "btn-copy-json",
    ),
  );
  const textarea = el(doc, "textarea", "gb-json-area", undefined, "json-textarea");
  textarea.readOnly = true;
  textarea.spellcheck = false;
  textarea.value = snapshot.exportedJson;
  container.replaceChildren(
    badges,
    el(doc, "div", "gb-muted", `Source: ${snapshot.sourceLabel}`, "source-readout"),
    grid,
    el(doc, "div", "gb-muted", snapshot.statusMessage, "glb-status"),
    list,
    jsonHead,
    textarea,
  );
}

export function createSwitchVariantSync(
  controls: {
    readonly levelSelect: { sync(levels: WorkbenchSnapshot["levels"], id: string): void };
    readonly modeSwitch: { sync(checked: boolean): void };
    readonly sceneControls: { sync(overlays: WorkbenchSnapshot["overlays"]): void };
    readonly telemetry: { sync(snapshot: WorkbenchSnapshot): void };
    readonly modals: { sync(snapshot: WorkbenchSnapshot): void };
    readonly syncDocs: (snapshot: WorkbenchSnapshot) => void;
  },
  onExtra?: (snapshot: WorkbenchSnapshot) => void,
): (snapshot: WorkbenchSnapshot) => void {
  return (snapshot: WorkbenchSnapshot): void => {
    controls.levelSelect.sync(snapshot.levels, snapshot.levelId);
    controls.modeSwitch.sync(snapshot.mode === "playtest");
    controls.sceneControls.sync(snapshot.overlays);
    controls.telemetry.sync(snapshot);
    controls.modals.sync(snapshot);
    onExtra?.(snapshot);
    controls.syncDocs(snapshot);
  };
}

export function createTelemetryNodes(doc: Document): {
  readonly element: HTMLElement;
  sync(snapshot: WorkbenchSnapshot): void;
} {
  const wrap = el(doc, "div", "gb-row-wrap");
  const fields = {
    tick: el(doc, "strong", "gb-mono", "0", "telemetry-tick"),
    pos: el(doc, "strong", "gb-mono", "—", "telemetry-pos"),
    speed: el(doc, "strong", "gb-mono", "—", "telemetry-speed"),
    grounded: el(doc, "strong", "gb-mono", "—", "telemetry-grounded"),
    event: el(doc, "strong", "gb-mono", "none", "telemetry-event"),
  };
  const makePair = (label: string, valEl: HTMLElement): HTMLElement => {
    const span = el(doc, "span", "gb-muted");
    span.append(`${label} `, valEl);
    return span;
  };
  wrap.append(
    makePair("Tick", fields.tick),
    makePair("Pos", fields.pos),
    makePair("Speed", fields.speed),
    makePair("Ground", fields.grounded),
    makePair("Evt", fields.event),
  );
  return {
    element: wrap,
    sync(snapshot: WorkbenchSnapshot): void {
      fields.tick.textContent = String(snapshot.telemetry.tick);
      fields.pos.textContent = snapshot.telemetry.posText;
      fields.speed.textContent = snapshot.telemetry.speedText;
      fields.grounded.textContent = snapshot.telemetry.groundedText;
      fields.event.textContent = snapshot.telemetry.eventText;
    },
  };
}
