import type {
  DevWorkbenchUiAdapter,
  DevWorkbenchUiHandle,
  WorkbenchActions,
  WorkbenchSnapshot,
  WorkbenchVariantId,
} from "../ui/workbench-port";
import { createPrototypeSwitcher } from "./prototype-switcher";
import { mountVariantA } from "./variant-a-glass-pill";
import { mountVariantB } from "./variant-b-command-rail";
import { mountVariantC } from "./variant-c-corner-islands";
import { mountVariantD } from "./variant-d-hybrid";

function mountVariant(
  variant: WorkbenchVariantId,
  container: HTMLElement,
  snapshot: WorkbenchSnapshot,
  actions: WorkbenchActions,
): DevWorkbenchUiHandle {
  if (variant === "B") {
    return mountVariantB(container, snapshot, actions);
  }
  if (variant === "C") {
    return mountVariantC(container, snapshot, actions);
  }
  if (variant === "D") {
    return mountVariantD(container, snapshot, actions);
  }
  return mountVariantA(container, snapshot, actions);
}

/**
 * Default `@ui-sdk/web` workbench adapter with the 4 switchable `/prototype` UI variants
 * (`A · Glass Pill`, `B · Command Rail`, `C · Corner Islands`, `D · Hybrid`) and switcher.
 */
export function createDefaultWorkbenchUiAdapter(): DevWorkbenchUiAdapter {
  return {
    id: "ui-sdk-prototype-suite",
    mount(container, initial, actions): DevWorkbenchUiHandle {
      const doc = container.ownerDocument;
      const variantHost = doc.createElement("div");
      let activeVariant: WorkbenchVariantId = initial.variant;
      let activeHandle = mountVariant(activeVariant, variantHost, initial, actions);
      const switcher = createPrototypeSwitcher(
        doc,
        activeVariant,
        (next) => {
          actions.setVariant(next);
        },
        (delta) => {
          actions.cycleVariant(delta);
        },
      );
      container.append(variantHost, switcher.element);

      return {
        update(snapshot): void {
          if (snapshot.variant !== activeVariant) {
            activeHandle.dispose();
            variantHost.replaceChildren();
            activeVariant = snapshot.variant;
            activeHandle = mountVariant(activeVariant, variantHost, snapshot, actions);
          } else {
            activeHandle.update(snapshot);
          }
          switcher.sync(snapshot.variant);
        },
        dispose(): void {
          activeHandle.dispose();
          switcher.dispose();
          variantHost.remove();
        },
      };
    },
  };
}
