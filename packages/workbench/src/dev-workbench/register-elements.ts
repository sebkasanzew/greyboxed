import { ensureUiSelectRegistered, registerSceneEntityElement } from "@greyboxed/ui";

let ready: Promise<void> | undefined;

export function registerWorkbenchUiElements(): Promise<void> {
  if (ready === undefined) {
    ready = Promise.all([
      import("@ui-sdk/web/button"),
      import("@ui-sdk/web/dialog"),
      import("@ui-sdk/web/popover"),
      import("@ui-sdk/web/segmented-control"),
      ensureUiSelectRegistered(),
      import("@ui-sdk/web/switch"),
      import("@ui-sdk/web/tabs"),
    ]).then(() => {
      registerSceneEntityElement();
    });
  }
  return ready;
}
