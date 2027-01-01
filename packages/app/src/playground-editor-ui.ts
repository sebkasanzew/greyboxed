import type { LevelConfigInput } from "@greyboxed/contracts";
import { findSelectedItem } from "./playground-editor-mutations";
import type { EditorDocumentState } from "./playground-editor-state";
import type { TelemetryRefs } from "./playground-editor-telemetry";

function makeEl<K extends keyof HTMLElementTagNameMap>(
  doc: Document,
  tag: K,
  className?: string,
  text?: string,
  testId?: string,
): HTMLElementTagNameMap[K] {
  const el = doc.createElement(tag);
  if (className !== undefined) {
    el.className = className;
  }
  if (text !== undefined) {
    el.textContent = text;
  }
  if (testId !== undefined) {
    el.dataset["testid"] = testId;
  }
  return el;
}

export interface InspectorRefs extends TelemetryRefs {
  readonly entityList: HTMLElement;
  readonly selectedBody: HTMLElement;
  readonly spawnReadout: HTMLElement;
  readonly lintBadge: HTMLElement;
  readonly lintList: HTMLElement;
  readonly schemaBadge: HTMLElement;
  readonly jsonTextarea: HTMLTextAreaElement;
  readonly jsonStatus: HTMLElement;
  readonly glbStatus: HTMLElement;
}

interface InspectorCallbacks {
  readonly onSelect: (id: string) => void;
  readonly onNudge: (axis: "x" | "y" | "z", delta: number) => void;
  readonly onSetPos: (axis: "x" | "y" | "z", value: number) => void;
  readonly onSetBoxHalf: (axis: "x" | "y" | "z", value: number) => void;
  readonly onSetRadius: (value: number) => void;
  readonly onSetColor: (hex: string) => void;
}

type EditableItem = LevelConfigInput["staticObjects"][number] | LevelConfigInput["props"][number];

function appendStepperRow(
  doc: Document,
  parent: HTMLElement,
  axis: "x" | "y" | "z",
  value: number,
  step: number,
  callbacks: InspectorCallbacks,
): void {
  const row = makeEl(doc, "div", "field-row");
  const minus = makeEl(doc, "button", "mini-btn", "−", `nudge-${axis}-minus`);
  minus.type = "button";
  minus.addEventListener("click", () => {
    callbacks.onNudge(axis, -step);
  });
  const input = makeEl(doc, "input", "num-input", undefined, `input-pos-${axis}`);
  input.type = "number";
  input.step = String(step);
  input.value = String(value);
  input.addEventListener("change", () => {
    callbacks.onSetPos(axis, Number.parseFloat(input.value));
  });
  const plus = makeEl(doc, "button", "mini-btn", "+", `nudge-${axis}-plus`);
  plus.type = "button";
  plus.addEventListener("click", () => {
    callbacks.onNudge(axis, step);
  });
  row.append(makeEl(doc, "label", "axis-label", axis.toUpperCase()), minus, input, plus);
  parent.append(row);
}

function formatLintSummary(findings: EditorDocumentState["lintFindings"]): {
  readonly text: string;
  readonly className: string;
} {
  const errors = findings.filter((f) => f.severity === "error").length;
  const warnings = findings.length - errors;
  if (findings.length === 0) {
    return { text: "LINT OK (0)", className: "badge badge-ok" };
  }
  const className = errors > 0 ? "badge badge-err" : "badge badge-warn";
  return { text: `LINT ${errors}E / ${warnings}W`, className };
}

function renderLintList(doc: Document, list: HTMLElement, state: EditorDocumentState): void {
  list.replaceChildren();
  for (const finding of state.lintFindings) {
    const cls = finding.severity === "error" ? "lint-err" : "lint-warn";
    list.append(makeEl(doc, "li", cls, `[${finding.code}] ${finding.message}`));
  }
}

function renderValidation(doc: Document, refs: InspectorRefs, state: EditorDocumentState): void {
  refs.schemaBadge.textContent = state.schemaValid ? "SCHEMA VALID" : "SCHEMA INVALID";
  refs.schemaBadge.className = state.schemaValid ? "badge badge-ok" : "badge badge-err";
  refs.schemaBadge.title = state.schemaError ?? "LevelConfigSchema.safeParse passed";
  const lint = formatLintSummary(state.lintFindings);
  refs.lintBadge.textContent = lint.text;
  refs.lintBadge.className = lint.className;
  renderLintList(doc, refs.lintList, state);
}

function collectEntityEntries(state: EditorDocumentState): readonly (readonly [string, string])[] {
  const { staticObjects, triggerVolumes = [], kinematicPlatforms = [], props } = state.draft;
  return [
    ...staticObjects.map((obj): readonly [string, string] => [obj.id, "S"]),
    ...triggerVolumes.map((tr): readonly [string, string] => [tr.id, `T:${tr.kind[0] ?? "t"}`]),
    ...kinematicPlatforms.map((pl): readonly [string, string] => [pl.id, "P"]),
    ...props.map((pr): readonly [string, string] => [pr.id, pr.visual.shape === "glb" ? "G" : "D"]),
  ];
}

function renderEntityList(
  doc: Document,
  refs: InspectorRefs,
  state: EditorDocumentState,
  onSelect: (id: string) => void,
): void {
  refs.entityList.replaceChildren();
  for (const [id, label] of collectEntityEntries(state)) {
    const cls = id === state.selectedId ? "entity-item selected" : "entity-item";
    const btn = makeEl(doc, "button", cls, `${label} ${id}`);
    btn.type = "button";
    btn.addEventListener("click", () => {
      onSelect(id);
    });
    refs.entityList.append(btn);
  }
}

function appendBoxDimControls(
  doc: Document,
  parent: HTMLElement,
  halfExtents: { readonly x: number; readonly y: number; readonly z: number },
  onSetBoxHalf: InspectorCallbacks["onSetBoxHalf"],
): void {
  parent.append(makeEl(doc, "div", "sub-label", "Half-Extents (m)"));
  const dimRow = makeEl(doc, "div", "field-row");
  for (const axis of ["x", "y", "z"] as const) {
    const dimInput = makeEl(doc, "input", "num-input");
    dimInput.type = "number";
    dimInput.step = "0.1";
    dimInput.min = "0.1";
    dimInput.value = String(halfExtents[axis]);
    dimInput.addEventListener("change", () => {
      onSetBoxHalf(axis, Number.parseFloat(dimInput.value));
    });
    dimRow.append(dimInput);
  }
  parent.append(dimRow);
}

function appendSphereDimControls(
  doc: Document,
  parent: HTMLElement,
  radius: number,
  onSetRadius: InspectorCallbacks["onSetRadius"],
): void {
  const row = makeEl(doc, "div", "field-row");
  const input = makeEl(doc, "input", "num-input");
  input.type = "number";
  input.step = "0.1";
  input.min = "0.1";
  input.value = String(radius);
  input.addEventListener("change", () => {
    onSetRadius(Number.parseFloat(input.value));
  });
  row.append(makeEl(doc, "label", "axis-label", "R"), input);
  parent.append(row);
}

function appendItemDimensionControls(
  doc: Document,
  parent: HTMLElement,
  item: EditableItem,
  callbacks: InspectorCallbacks,
): void {
  if (item.visual.shape === "box" && item.collider.shape === "box") {
    appendBoxDimControls(doc, parent, item.collider.halfExtents, callbacks.onSetBoxHalf);
    return;
  }
  if (item.visual.shape === "sphere") {
    appendSphereDimControls(doc, parent, item.visual.radius, callbacks.onSetRadius);
  }
}

function appendColorControl(
  doc: Document,
  parent: HTMLElement,
  item: EditableItem,
  onSetColor: (hex: string) => void,
): void {
  if (item.visual.shape === "glb") {
    return;
  }
  const row = makeEl(doc, "div", "field-row");
  const colorInput = makeEl(doc, "input", "color-input");
  colorInput.type = "color";
  colorInput.value = `#${(item.visual.colorHex ?? 0xf59e0b).toString(16).padStart(6, "0")}`;
  colorInput.addEventListener("input", () => {
    onSetColor(colorInput.value);
  });
  row.append(makeEl(doc, "label", "axis-label", "HEX"), colorInput);
  parent.append(row);
}

export function renderEditorSidebar(
  doc: Document,
  refs: InspectorRefs,
  state: EditorDocumentState,
  callbacks: InspectorCallbacks,
): void {
  renderValidation(doc, refs, state);
  renderEntityList(doc, refs, state, callbacks.onSelect);

  const spawn = state.draft.playerSpawn ?? { x: 0, y: 1.5, z: 0 };
  refs.spawnReadout.textContent = `${spawn.x.toFixed(2)}, ${spawn.y.toFixed(2)}, ${spawn.z.toFixed(2)}`;

  refs.selectedBody.replaceChildren();
  const item = findSelectedItem(state);
  if (item === null) {
    refs.selectedBody.append(makeEl(doc, "div", "muted", "Click an object in 3D or the list."));
    return;
  }
  refs.selectedBody.append(makeEl(doc, "div", "selected-title", item.id, "selected-id"));
  for (const axis of ["x", "y", "z"] as const) {
    appendStepperRow(doc, refs.selectedBody, axis, item.position[axis], state.gridSnap, callbacks);
  }
  appendItemDimensionControls(doc, refs.selectedBody, item, callbacks);
  appendColorControl(doc, refs.selectedBody, item, callbacks.onSetColor);
}
