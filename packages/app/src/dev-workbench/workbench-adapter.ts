import type { DevWorkbenchUiAdapter } from "../ui/workbench-port";
import { mountVariantD } from "./variant-d-hybrid";

/**
 * Default `@ui-sdk/web` hybrid workbench adapter (top hidable pill, left hidable rail
 * with Schema popover, and mode-aware bottom hidable selection/status islands).
 */
export function createDefaultWorkbenchUiAdapter(): DevWorkbenchUiAdapter {
  return {
    id: "ui-sdk-hybrid-workbench",
    mount(container, initial, actions) {
      return mountVariantD(container, initial, actions);
    },
  };
}
