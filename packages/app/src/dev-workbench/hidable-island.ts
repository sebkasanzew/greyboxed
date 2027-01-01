import { el } from "./ui-helpers";

type IslandEdge = "top" | "left" | "bottom";

interface HidableIslandOptions {
  readonly edge: IslandEdge;
  readonly testId: string;
  readonly bodyTestId: string;
  readonly label: string;
  readonly className?: string;
  readonly bodyClassName?: string;
}

interface HidableIslandHandle {
  readonly element: HTMLDivElement;
  readonly body: HTMLDivElement;
  readonly toggleButton: HTMLButtonElement;
  isCollapsed(): boolean;
  setCollapsed(collapsed: boolean): void;
  dispose(): void;
}

const CHEVRON_PATHS: Readonly<Record<IslandEdge, string>> = {
  top: "M3.5 10l4.5-4.5 4.5 4.5",
  left: "M10 3.5L5.5 8 10 12.5",
  bottom: "M3.5 6l4.5 4.5 4.5-4.5",
};

function createCaretIcon(doc: Document, edge: IslandEdge): SVGSVGElement {
  const svg = doc.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 16 16");
  svg.setAttribute("fill", "none");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("class", "gb-island-chevron");
  const path = doc.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", CHEVRON_PATHS[edge]);
  path.setAttribute("stroke", "currentColor");
  path.setAttribute("stroke-width", "1.8");
  path.setAttribute("stroke-linecap", "round");
  path.setAttribute("stroke-linejoin", "round");
  svg.append(path);
  return svg;
}

function createToggleControl(
  doc: Document,
  options: HidableIslandOptions,
): { readonly wrap: HTMLElement; readonly button: HTMLButtonElement } {
  const wrap = doc.createElement("ui-button");
  wrap.className = "gb-island-toggle-wrap";
  const button = el(doc, "button", "gb-island-toggle", undefined, options.testId);
  button.type = "button";
  button.setAttribute("aria-expanded", "true");
  button.setAttribute("aria-label", `Hide ${options.label}`);
  button.title = `Hide ${options.label}`;
  button.append(createCaretIcon(doc, options.edge));
  wrap.append(button);
  return { wrap, button };
}

function applyCollapsedAttributes(
  wrapper: HTMLElement,
  body: HTMLElement,
  toggleBtn: HTMLButtonElement,
  label: string,
  collapsed: boolean,
): void {
  wrapper.dataset["collapsed"] = String(collapsed);
  toggleBtn.setAttribute("aria-expanded", String(!collapsed));
  const actionLabel = `${collapsed ? "Show" : "Hide"} ${label}`;
  toggleBtn.setAttribute("aria-label", actionLabel);
  toggleBtn.title = actionLabel;
  if (collapsed) {
    body.setAttribute("aria-hidden", "true");
    body.setAttribute("inert", "");
  } else {
    body.removeAttribute("aria-hidden");
    body.removeAttribute("inert");
  }
}

function joinClasses(base: string, extra: string | undefined): string {
  return extra === undefined ? base : `${base} ${extra}`;
}

function observeBodySize(
  wrapper: HTMLElement,
  body: HTMLElement,
  edge: IslandEdge,
): {
  measure(): void;
  disconnect(): void;
} {
  const measure = (): void => {
    const size = edge === "left" ? body.offsetWidth : body.offsetHeight;
    if (size > 0) wrapper.style.setProperty("--gb-body-size", `${size}px`);
  };
  const observer = typeof ResizeObserver === "function" ? new ResizeObserver(measure) : null;
  observer?.observe(body);
  return {
    measure,
    disconnect: () => {
      observer?.disconnect();
    },
  };
}

/**
 * Reusable animated island container docked to a screen edge (`top`, `left`, or `bottom`).
 * Collapsing slides `.gb-island-body` off-screen via `transform` while gliding the exact same
 * small `<ui-button>` caret to the edge with an inverted rotation so it can be restored anytime.
 */
export function createHidableIsland(
  doc: Document,
  options: HidableIslandOptions,
): HidableIslandHandle {
  const wrapper = el(doc, "div", joinClasses("gb-island", options.className));
  wrapper.dataset["edge"] = options.edge;
  wrapper.dataset["collapsed"] = "false";
  const body = el(
    doc,
    "div",
    joinClasses("gb-glass gb-island-body", options.bodyClassName),
    undefined,
    options.bodyTestId,
  );
  const toggle = createToggleControl(doc, options);
  const sizeTracker = observeBodySize(wrapper, body, options.edge);

  let collapsed = false;
  const setCollapsed = (next: boolean): void => {
    sizeTracker.measure();
    collapsed = next;
    applyCollapsedAttributes(wrapper, body, toggle.button, options.label, next);
  };
  toggle.wrap.addEventListener("action", () => {
    setCollapsed(!collapsed);
  });

  if (options.edge === "bottom") {
    wrapper.append(toggle.wrap, body);
  } else {
    wrapper.append(body, toggle.wrap);
  }

  return {
    element: wrapper,
    body,
    toggleButton: toggle.button,
    isCollapsed: () => collapsed,
    setCollapsed,
    dispose: () => {
      sizeTracker.disconnect();
    },
  };
}
