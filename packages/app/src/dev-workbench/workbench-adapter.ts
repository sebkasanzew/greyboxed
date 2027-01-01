import type { DevWorkbenchUiAdapter } from "../ui/workbench-port";
import { mountWorkbenchView } from "./workbench-view";

/**
 * Default `@ui-sdk/web` dev workbench adapter (top hidable pill, left hidable rail
 * with Schema popover, and mode-aware bottom hidable selection/status islands).
 */
export function createDefaultWorkbenchUiAdapter(): DevWorkbenchUiAdapter {
  return {
    id: "ui-sdk-dev-workbench",
    mount(container, initial, actions) {
      return mountWorkbenchView(container, initial, actions);
    },
  };
}
