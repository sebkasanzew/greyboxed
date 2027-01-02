export * from "@greyboxed/workbench";

export type WorkbenchMode = "playtest" | "inspect";

export interface WorkbenchHandle {
  setMode?(mode: WorkbenchMode): void;
  dispose(): void;
}

export interface WorkbenchPlugin {
  readonly id: string;
  mount(): WorkbenchHandle;
}

export interface LazyWorkbenchOptions {
  readonly enabled?: boolean;
  readonly initialMode?: WorkbenchMode;
}

export interface LazyWorkbenchController {
  open(): Promise<void>;
  close(): void;
  toggle(): Promise<void>;
  isOpen(): boolean;
  getMode(): WorkbenchMode;
  setMode(mode: WorkbenchMode): void;
  dispose(): void;
}

/**
 * Coordinates lazy dynamic import and disposal of an opt-in developer workbench plugin.
 * Ensures release bundles never pay for workbench code until `open()` is invoked.
 */
export function createLazyWorkbenchHost(
  loadPlugin: () => Promise<WorkbenchPlugin>,
  options: LazyWorkbenchOptions = {},
): LazyWorkbenchController {
  const enabled = options.enabled ?? true;
  const initialMode: WorkbenchMode = options.initialMode ?? "playtest";

  let requestedOpen = false;
  let disposed = false;
  let mode: WorkbenchMode = initialMode;
  let pendingLoad: Promise<void> | null = null;
  let mounted: WorkbenchHandle | null = null;

  const close = (): void => {
    requestedOpen = false;
    mode = initialMode;
    if (mounted !== null) {
      const active = mounted;
      mounted = null;
      active.dispose();
    }
  };

  const open = async (): Promise<void> => {
    if (!enabled || disposed || mounted !== null) {
      return;
    }
    requestedOpen = true;
    if (pendingLoad === null) {
      pendingLoad = loadPlugin()
        .then((plugin) => {
          const handle = plugin.mount();
          if (disposed || !requestedOpen) {
            handle.dispose();
            return;
          }
          mounted = handle;
          mounted.setMode?.(mode);
        })
        .finally(() => {
          pendingLoad = null;
        });
    }
    await pendingLoad;
  };

  return {
    open,
    close,
    toggle: () => (requestedOpen || mounted !== null ? Promise.resolve(close()) : open()),
    isOpen: () => mounted !== null,
    getMode: () => mode,
    setMode(nextMode: WorkbenchMode): void {
      mode = nextMode;
      mounted?.setMode?.(nextMode);
    },
    dispose(): void {
      disposed = true;
      close();
    },
  };
}
