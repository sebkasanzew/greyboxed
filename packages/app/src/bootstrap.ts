import { bootstrapGreyboxedApp, type GreyboxedAppHandle } from "@greyboxed/runtime";
import { LEVEL_CATALOG_ENTRIES } from "./level-catalog";

interface BootstrapGameOptions {
  readonly initialDevOpen?: boolean;
  readonly defaultLevelId?: string;
}

export function bootstrapGame(
  root: HTMLElement,
  options: BootstrapGameOptions = {},
): Promise<GreyboxedAppHandle> {
  return bootstrapGreyboxedApp(root, {
    levels: LEVEL_CATALOG_ENTRIES,
    ...(options.defaultLevelId === undefined ? {} : { defaultLevelId: options.defaultLevelId }),
    ...(options.initialDevOpen === undefined ? {} : { initialDevOpen: options.initialDevOpen }),
    loadWorkbench: (host) =>
      import("@greyboxed/workbench").then((mod) => mod.mountDevWorkbench(host)),
  });
}
