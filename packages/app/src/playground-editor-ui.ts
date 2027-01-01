import { resolveInspectedEntity } from "./playground-editor-inspect";
import {
  BUILTIN_LEVELS,
  collectOutlinerEntries,
  type EditorDocumentState,
} from "./playground-editor-state";
import type { TelemetryRefs } from "./playground-editor-telemetry";

export function populateLevelSelect(
  doc: Document,
  select: HTMLSelectElement,
  activeId: string,
): void {
  select.replaceChildren();
  for (const entry of BUILTIN_LEVELS) {
    const opt = doc.createElement("option");
    opt.value = entry.id;
    opt.textContent = entry.label;
    opt.selected = entry.id === activeId;
    select.append(opt);
  }
}

function makeEl<K extends keyof HTMLElementTagNameMap>(
  doc: Document,
  tag: K,
  className?: string,
  text?: string,
  testId?: string,
): HTMLElementTagNameMap[K] {
  const el = doc.createElement(tag);
  if (className !== undefined) el.className = className;
  if (text !== undefined) el.textContent = text;
  if (testId !== undefined) el.dataset["testid"] = testId;
  return el;
}

export interface InspectorRefs extends TelemetryRefs {
  readonly sourceReadout: HTMLElement;
  readonly countsGrid: HTMLElement;
  readonly entityList: HTMLElement;
  readonly selectedBody: HTMLElement;
  readonly lintBadge: HTMLElement;
  readonly lintList: HTMLElement;
  readonly schemaBadge: HTMLElement;
  readonly jsonTextarea: HTMLTextAreaElement;
  readonly copyJsonBtn: HTMLElement;
  readonly glbStatus: HTMLElement;
}

function formatLintSummary(findings: EditorDocumentState["lintFindings"]): {
  readonly text: string;
  readonly className: string;
} {
  const errors = findings.filter((f) => f.severity === "error").length;
  const warnings = findings.length - errors;
  if (findings.length === 0) return { text: "LINT OK (0)", className: "badge badge-ok" };
  return {
    text: `LINT ${errors}E / ${warnings}W`,
    className: errors > 0 ? "badge badge-err" : "badge badge-warn",
  };
}

function renderSchemaBadge(refs: InspectorRefs, state: EditorDocumentState): void {
  refs.schemaBadge.textContent = state.schemaValid ? "SCHEMA VALID" : "SCHEMA INVALID";
  refs.schemaBadge.className = state.schemaValid ? "badge badge-ok" : "badge badge-err";
  refs.schemaBadge.title = state.schemaError ?? "LevelConfigSchema.safeParse passed";
}

function renderLintBadgeAndList(
  doc: Document,
  refs: InspectorRefs,
  state: EditorDocumentState,
): void {
  const lint = formatLintSummary(state.lintFindings);
  refs.lintBadge.textContent = lint.text;
  refs.lintBadge.className = lint.className;
  refs.lintList.replaceChildren();
  for (const finding of state.lintFindings) {
    const cls = finding.severity === "error" ? "lint-err" : "lint-warn";
    refs.lintList.append(makeEl(doc, "li", cls, `[${finding.code}] ${finding.message}`));
  }
}

function renderBadgesAndLint(doc: Document, refs: InspectorRefs, state: EditorDocumentState): void {
  renderSchemaBadge(refs, state);
  renderLintBadgeAndList(doc, refs, state);
}

function formatSpawnCoord(draft: EditorDocumentState["draft"]): string {
  const spawn = draft.playerSpawn ?? { x: 0, y: 1.5, z: 0 };
  return `${spawn.x.toFixed(1)}, ${spawn.y.toFixed(1)}, ${spawn.z.toFixed(1)}`;
}

function countOptional(list: readonly unknown[] | undefined): string {
  return String(list === undefined ? 0 : list.length);
}

function buildLevelStats(
  draft: EditorDocumentState["draft"],
): readonly (readonly [string, string])[] {
  return [
    ["Static", String(draft.staticObjects.length)],
    ["Triggers", countOptional(draft.triggerVolumes)],
    ["Platforms", countOptional(draft.kinematicPlatforms)],
    ["Props", String(draft.props.length)],
    ["Gravity", `${draft.gravityY ?? -18} m/s²`],
    ["Ground", `±${draft.groundHalfExtent ?? 12} m`],
    ["Spawn", formatSpawnCoord(draft)],
  ];
}

function renderLevelStats(doc: Document, refs: InspectorRefs, state: EditorDocumentState): void {
  refs.sourceReadout.textContent = `Source: ${state.sourceLabel}`;
  refs.countsGrid.replaceChildren();
  for (const [label, value] of buildLevelStats(state.draft)) {
    const cell = makeEl(doc, "div", "stat-cell");
    cell.append(makeEl(doc, "span", "muted", label), makeEl(doc, "strong", undefined, value));
    refs.countsGrid.append(cell);
  }
}

function renderOutliner(
  doc: Document,
  refs: InspectorRefs,
  state: EditorDocumentState,
  onSelect: (id: string) => void,
): void {
  refs.entityList.replaceChildren();
  for (const entry of collectOutlinerEntries(state)) {
    const cls = entry.id === state.selectedId ? "entity-item selected" : "entity-item";
    const btn = makeEl(doc, "button", cls);
    btn.type = "button";
    btn.dataset["testid"] = `outliner-item-${entry.id}`;
    btn.append(
      makeEl(doc, "span", `prefix-pill prefix-${entry.kind}`, entry.badge),
      makeEl(doc, "span", undefined, entry.gltfName),
    );
    btn.addEventListener("click", () => {
      onSelect(entry.id);
    });
    refs.entityList.append(btn);
  }
}

function appendKvRows(
  doc: Document,
  parent: HTMLElement,
  rows: readonly (readonly [string, string])[],
): void {
  for (const [key, value] of rows) {
    const row = makeEl(doc, "div", "kv-row");
    row.append(makeEl(doc, "span", "kv-key", key), makeEl(doc, "code", "kv-val", value));
    parent.append(row);
  }
}

function renderSelectedInspector(
  doc: Document,
  refs: InspectorRefs,
  state: EditorDocumentState,
): void {
  refs.selectedBody.replaceChildren();
  const inspected = resolveInspectedEntity(state);
  if (inspected === null) {
    refs.selectedBody.append(
      makeEl(
        doc,
        "div",
        "muted",
        "Click any entity in the 3D viewport or Scene Outliner to inspect its glTF node and gb_* properties (read-only).",
      ),
    );
    return;
  }
  const { position: pos, rotation: q } = inspected;
  const rows: (readonly [string, string])[] = [
    ["Position", `(${pos.x.toFixed(2)}, ${pos.y.toFixed(2)}, ${pos.z.toFixed(2)}) m`],
    ...(q === undefined
      ? []
      : [
          [
            "Rotation",
            `q(${q.x.toFixed(2)}, ${q.y.toFixed(2)}, ${q.z.toFixed(2)}, ${q.w.toFixed(2)})`,
          ] as const,
        ]),
    ["Collider", inspected.colliderSummary],
    ["Visual", inspected.visualSummary],
    ...inspected.details,
  ];
  refs.selectedBody.append(
    makeEl(doc, "div", "selected-title", inspected.gltfName, "selected-id"),
    makeEl(doc, "div", "muted", inspected.category),
  );
  appendKvRows(doc, refs.selectedBody, rows);
  const extrasBox = makeEl(doc, "div", "extras-box", undefined, "custom-props-box");
  extrasBox.append(makeEl(doc, "div", "sub-label", "External Tool Custom Properties (gb_*)"));
  appendKvRows(doc, extrasBox, inspected.customProperties);
  refs.selectedBody.append(extrasBox);
}

export function renderEditorSidebar(
  doc: Document,
  refs: InspectorRefs,
  state: EditorDocumentState,
  onSelect: (id: string) => void,
): void {
  renderBadgesAndLint(doc, refs, state);
  renderLevelStats(doc, refs, state);
  renderOutliner(doc, refs, state, onSelect);
  renderSelectedInspector(doc, refs, state);
  refs.jsonTextarea.value = state.exportedJson;
}
