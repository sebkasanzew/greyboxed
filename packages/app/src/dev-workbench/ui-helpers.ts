import type { DebugOverlays, InspectCameraPreset } from "@greyboxed/render-three";
import { readEventDetail } from "../ui/scene-entity-primitive";
import { createUiSelect, type UiSelectOption } from "../ui/select-control";
import type { WorkbenchLevelOption } from "../ui/workbench-port";

export function el<K extends keyof HTMLElementTagNameMap>(
  doc: Document,
  tag: K,
  className?: string,
  text?: string,
  testId?: string,
): HTMLElementTagNameMap[K] {
  const node = doc.createElement(tag);
  if (className !== undefined) node.className = className;
  if (text !== undefined) node.textContent = text;
  if (testId !== undefined) node.dataset["testid"] = testId;
  return node;
}

export function setElementProp(target: Element, key: string, value: unknown): void {
  Reflect.set(target, key, value);
}

export function createActionButton(
  doc: Document,
  label: string,
  className: string,
  onAction: () => void,
  testId?: string,
  ariaLabel?: string,
): HTMLElement {
  const wrap = doc.createElement("ui-button");
  const btn = el(doc, "button", className, label, testId);
  btn.type = "button";
  if (ariaLabel !== undefined) btn.setAttribute("aria-label", ariaLabel);
  wrap.append(btn);
  wrap.addEventListener("action", onAction);
  return wrap;
}

interface LevelSelectHandle {
  readonly element: HTMLElement;
  sync(levels: readonly WorkbenchLevelOption[], activeId: string): void;
}

function toSelectOptions(levels: readonly WorkbenchLevelOption[]): readonly UiSelectOption[] {
  return levels.map((item) => ({ value: item.id, label: item.label, detail: item.detail }));
}

export function createLevelSelect(
  doc: Document,
  levels: readonly WorkbenchLevelOption[],
  activeId: string,
  onSelect: (levelId: string) => void,
): LevelSelectHandle {
  const select = createUiSelect(doc, {
    id: "select-level",
    ariaLabel: "Level Select",
    options: toSelectOptions(levels),
    initialValue: activeId,
    detailClassName: "gb-muted",
    onChange: onSelect,
  });
  return {
    element: select.element,
    sync(nextLevels: readonly WorkbenchLevelOption[], nextId: string): void {
      select.setOptions(toSelectOptions(nextLevels), nextId);
    },
  };
}

interface SwitchHandle {
  readonly element: HTMLLabelElement;
  sync(checked: boolean): void;
}

export function createSwitchRow(
  doc: Document,
  labelText: string,
  initial: boolean,
  onChange: (checked: boolean) => void,
  testId?: string,
): SwitchHandle {
  const row = el(doc, "label", "gb-switch-row");
  const sw = doc.createElement("ui-switch");
  sw.className = "gb-switch";
  if (testId !== undefined) sw.dataset["testid"] = testId;
  sw.setAttribute("aria-label", labelText);
  const thumb = doc.createElement("ui-switch-thumb");
  thumb.className = "gb-switch-thumb";
  sw.append(thumb);
  row.append(el(doc, "span", undefined, labelText), sw);

  const sync = (checked: boolean): void => {
    setElementProp(sw, "checked", checked);
  };
  sync(initial);
  sw.addEventListener("checkedchange", (event) => {
    const val = readEventDetail(event).value;
    if (typeof val === "boolean") onChange(val);
  });
  return { element: row, sync };
}

function createCameraPresetRow(
  doc: Document,
  onPreset: (preset: InspectCameraPreset) => void,
): HTMLElement {
  const row = el(doc, "div", "gb-row-wrap");
  const onActionWrap = (preset: InspectCameraPreset): void => {
    onPreset(preset);
  };
  for (const [label, testId, preset] of [
    ["Orbit", "btn-cam-orbit", "orbit"],
    ["Top", "btn-cam-topdown", "top-down"],
    ["Focus", "btn-cam-focus", "focus"],
  ] as const) {
    row.append(
      createActionButton(doc, label, "gb-btn gb-btn-sm", () => onActionWrap(preset), testId),
    );
  }
  return row;
}

interface OverlaySwitchesHandle {
  readonly element: HTMLElement;
  sync(overlays: DebugOverlays): void;
}

function createOverlaySwitches(
  doc: Document,
  initial: DebugOverlays,
  onChange: (partial: Partial<DebugOverlays>) => void,
): OverlaySwitchesHandle {
  const wrap = el(doc, "div", "gb-col");
  const defs: readonly (readonly [string, keyof DebugOverlays, string])[] = [
    ["Grid", "grid", "toggle-grid"],
    ["Spawn", "spawn", "toggle-spawn"],
    ["Triggers", "triggers", "toggle-triggers"],
  ];
  const entries = defs.map(([label, key, testId]) => {
    const sw = createSwitchRow(
      doc,
      label,
      initial[key],
      (value) => {
        onChange({ [key]: value });
      },
      testId,
    );
    wrap.append(sw.element);
    return [key, sw] as const;
  });
  return {
    element: wrap,
    sync(overlays: DebugOverlays): void {
      for (const [key, sw] of entries) sw.sync(overlays[key]);
    },
  };
}

export function createCloseButton(doc: Document, onClose: () => void): HTMLElement {
  return createActionButton(
    doc,
    "×",
    "gb-btn gb-btn-ghost gb-btn-icon",
    onClose,
    "btn-close-workbench",
    "Close Dev Workbench",
  );
}

export function createCameraAndOverlayControls(
  doc: Document,
  initial: DebugOverlays,
  onPreset: (preset: InspectCameraPreset) => void,
  onOverlay: (partial: Partial<DebugOverlays>) => void,
): { readonly element: HTMLElement; sync(overlays: DebugOverlays): void } {
  const wrap = el(doc, "div", "gb-col");
  const overlays = createOverlaySwitches(doc, initial, onOverlay);
  wrap.append(
    el(doc, "div", "gb-section-label", "Camera"),
    createCameraPresetRow(doc, onPreset),
    el(doc, "div", "gb-section-label", "Overlays"),
    overlays.element,
  );
  return { element: wrap, sync: (next) => overlays.sync(next) };
}
