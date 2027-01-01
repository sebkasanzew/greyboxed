import { readEventDetail } from "../ui/scene-entity-primitive";
import {
  isEditableEventTarget,
  isWorkbenchVariantId,
  VARIANT_LABELS,
  WORKBENCH_VARIANTS,
  type WorkbenchVariantId,
} from "../ui/workbench-port";
import { createActionButton, el, setElementProp } from "./ui-helpers";

interface PrototypeSwitcherHandle {
  readonly element: HTMLElement;
  sync(variant: WorkbenchVariantId): void;
  dispose(): void;
}

const KEY_DELTAS: Readonly<Record<string, 1 | -1>> = {
  ArrowLeft: -1,
  ArrowRight: 1,
};

function hasCycleModifier(event: KeyboardEvent): boolean {
  return event.repeat || event.metaKey || event.ctrlKey || event.altKey;
}

export function createPrototypeSwitcher(
  doc: Document,
  initial: WorkbenchVariantId,
  onSelect: (variant: WorkbenchVariantId) => void,
  onCycle: (delta: 1 | -1) => void,
): PrototypeSwitcherHandle {
  const bar = el(doc, "nav", "gb-switcher", undefined, "prototype-switcher");
  bar.setAttribute("aria-label", "Workbench UI Variant Switcher");

  const prevBtn = createActionButton(
    doc,
    "←",
    "gb-btn gb-btn-ghost gb-btn-icon",
    () => {
      onCycle(-1);
    },
    "btn-variant-prev",
    "Previous UI variant",
  );
  const nextBtn = createActionButton(
    doc,
    "→",
    "gb-btn gb-btn-ghost gb-btn-icon",
    () => {
      onCycle(1);
    },
    "btn-variant-next",
    "Next UI variant",
  );

  const seg = doc.createElement("ui-segmented-control");
  seg.className = "gb-seg";
  seg.setAttribute("aria-label", "UI Variant");
  seg.setAttribute("default-value", initial);
  seg.dataset["testid"] = "variant-segmented";
  const indicator = doc.createElement("ui-segmented-control-indicator");
  indicator.className = "gb-seg-indicator";
  seg.append(indicator);

  for (const id of WORKBENCH_VARIANTS) {
    const item = doc.createElement("ui-segmented-control-item");
    item.className = "gb-seg-item";
    item.setAttribute("value", id);
    item.dataset["testid"] = `variant-option-${id}`;
    item.textContent = `${id} · ${VARIANT_LABELS[id]}`;
    seg.append(item);
  }

  let current = initial;
  seg.addEventListener("valuechange", (event) => {
    const value = readEventDetail(event).value;
    if (typeof value === "string" && isWorkbenchVariantId(value) && value !== current) {
      current = value;
      onSelect(value);
    }
  });

  const win = doc.defaultView;
  const onKeyDown = (event: KeyboardEvent): void => {
    const delta = KEY_DELTAS[event.key];
    if (delta === undefined || hasCycleModifier(event) || isEditableEventTarget(event.target)) {
      return;
    }
    event.preventDefault();
    onCycle(delta);
  };
  win?.addEventListener("keydown", onKeyDown);

  bar.append(prevBtn, seg, nextBtn);
  return {
    element: bar,
    sync(variant: WorkbenchVariantId): void {
      current = variant;
      setElementProp(seg, "value", variant);
    },
    dispose(): void {
      win?.removeEventListener("keydown", onKeyDown);
      bar.remove();
    },
  };
}
