import type { MountedWorkbenchHandle } from "@greyboxed/runtime";
import { createAppUiAgent } from "@greyboxed/ui";
import type { DevWorkbenchUiAdapter } from "../workbench-port";
import { DevWorkbenchController, type DevWorkbenchHost } from "./controller";
import { registerWorkbenchUiElements } from "./register-elements";
import { createDefaultWorkbenchUiAdapter } from "./workbench-adapter";

export interface MountedDevWorkbench extends MountedWorkbenchHandle {
  readonly controller: DevWorkbenchController;
  dispose(): void;
}

let stylesReady: Promise<unknown> | undefined;

function loadWorkbenchStyles(): Promise<unknown> {
  if (stylesReady === undefined) {
    stylesReady = import("./workbench.css");
  }
  return stylesReady;
}

/**
 * Lazily mounted entry point for Dev Workbench. Imported dynamically ONLY when Dev Mode
 * opens (via `` ` ``, `Ctrl+Shift+D`, `window.__GREYBOXED_DEV__.open()`, or `?dev=1`),
 * keeping `@ui-sdk/web`, `web.css`, and `@gltf-transform/core` completely out of release `/`.
 */
export async function mountDevWorkbench(
  host: DevWorkbenchHost,
  customAdapter?: DevWorkbenchUiAdapter,
): Promise<MountedDevWorkbench> {
  // Create the @ui-sdk agent BEFORE mounting any @ui-sdk/web or gb-scene-entity elements.
  const uiAgent = createAppUiAgent();
  await Promise.all([loadWorkbenchStyles(), registerWorkbenchUiElements()]);
  const adapter = customAdapter ?? createDefaultWorkbenchUiAdapter();
  const controller = new DevWorkbenchController(host, adapter);

  return {
    controller,
    dispose(): void {
      controller.dispose();
      uiAgent.dispose();
    },
  };
}
