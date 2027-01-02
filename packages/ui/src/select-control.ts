import { readEventDetail } from "./scene-entity-primitive";

export interface UiSelectOption {
  readonly value: string;
  readonly label: string;
  readonly detail?: string;
}

export interface UiSelectConfig {
  readonly id: string;
  readonly ariaLabel: string;
  readonly options: readonly UiSelectOption[];
  readonly initialValue: string;
  readonly triggerClassName?: string;
  readonly detailClassName?: string;
  readonly onChange?: (value: string) => void;
}

export interface UiSelectHandle {
  readonly element: HTMLElement;
  getValue(): string;
  setValue(value: string): void;
  setOptions(options: readonly UiSelectOption[], activeValue?: string): void;
  onChange(handler: (value: string) => void): void;
}

let selectReady: Promise<void> | undefined;

/** Lazily registers `@ui-sdk/web/select` custom elements once per page. */
export function ensureUiSelectRegistered(): Promise<void> {
  if (selectReady === undefined) {
    selectReady = import("@ui-sdk/web/select").then(() => undefined);
  }
  return selectReady;
}

/** Creates a 16×16 chevron SVG icon element for select triggers and disclosure controls. */
export function createChevronSvg(
  doc: Document,
  className = "gb-select-chevron",
  pathD = "M4 6l4 4 4-4",
  strokeWidth = "1.6",
): SVGSVGElement {
  const svg = doc.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 16 16");
  svg.setAttribute("fill", "none");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("class", className);
  const path = doc.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", pathD);
  path.setAttribute("stroke", "currentColor");
  path.setAttribute("stroke-width", strokeWidth);
  path.setAttribute("stroke-linecap", "round");
  path.setAttribute("stroke-linejoin", "round");
  svg.append(path);
  return svg;
}

function renderOptions(
  doc: Document,
  root: HTMLElement,
  content: HTMLElement,
  id: string,
  options: readonly UiSelectOption[],
  detailClassName: string,
): void {
  Reflect.set(
    root,
    "items",
    options.map((item) => ({ value: item.value, label: item.label })),
  );
  content.replaceChildren();
  for (const item of options) {
    const opt = doc.createElement("ui-select-item");
    opt.setAttribute("value", item.value);
    opt.dataset["testid"] = `${id}-option-${item.value}`;
    const labelSpan = doc.createElement("span");
    labelSpan.textContent = item.label;
    opt.append(labelSpan);
    if (item.detail !== undefined && item.detail.length > 0) {
      const detailSpan = doc.createElement("span");
      detailSpan.className = detailClassName;
      detailSpan.textContent = item.detail;
      opt.append(detailSpan);
    }
    content.append(opt);
  }
}

/**
 * Creates a `@ui-sdk/web` `<ui-select>` control whose dropdown renders in the
 * browser Top Layer so it works reliably inside `backdrop-filter` surfaces and
 * non-fullscreen windows across Chromium, Firefox/Zen Browser, and Safari.
 */
export function createUiSelect(doc: Document, config: UiSelectConfig): UiSelectHandle {
  const root = doc.createElement("ui-select");
  root.className = "gb-select-root";
  root.setAttribute("aria-label", config.ariaLabel);
  root.dataset["testid"] = config.id;

  const trigger = doc.createElement("ui-select-trigger");
  const triggerBtn = doc.createElement("button");
  triggerBtn.type = "button";
  triggerBtn.className = config.triggerClassName ?? "gb-select-trigger";
  triggerBtn.dataset["testid"] = `${config.id}-trigger`;
  triggerBtn.setAttribute("aria-label", config.ariaLabel);
  const valueEl = doc.createElement("ui-select-value");
  triggerBtn.append(valueEl, createChevronSvg(doc));
  trigger.append(triggerBtn);

  const content = doc.createElement("ui-select-content");
  content.setAttribute("hidden", "");
  content.dataset["testid"] = `${config.id}-content`;
  root.append(trigger, content);

  const detailClassName = config.detailClassName ?? "gb-select-detail";
  const listeners = new Set<(value: string) => void>();
  if (config.onChange !== undefined) listeners.add(config.onChange);

  let currentValue = config.initialValue;
  let lastKey = "";

  const syncValue = (nextValue: string): void => {
    currentValue = nextValue;
    Reflect.set(root, "value", nextValue);
  };

  const setOptions = (nextOptions: readonly UiSelectOption[], activeValue?: string): void => {
    const key = nextOptions
      .map((item) => `${item.value}\u0000${item.label}\u0000${item.detail ?? ""}`)
      .join("\u0001");
    if (key !== lastKey) {
      lastKey = key;
      renderOptions(doc, root, content, config.id, nextOptions, detailClassName);
    }
    if (activeValue !== undefined) syncValue(activeValue);
  };

  setOptions(config.options, config.initialValue);

  root.addEventListener("valuechange", (event) => {
    const val = readEventDetail(event).value;
    if (typeof val === "string" && val !== currentValue) {
      currentValue = val;
      for (const listener of listeners) listener(val);
    }
  });

  return {
    element: root,
    getValue: () => currentValue,
    setValue: syncValue,
    setOptions,
    onChange(handler: (value: string) => void): void {
      listeners.add(handler);
    },
  };
}
