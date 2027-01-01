import type { LevelConfig, LevelConfigInput, RenderFrame } from "@greyboxed/contracts";
import type { ThreeRenderViewPort, ViewMode } from "@greyboxed/render-three";
import type { MountedDevWorkbench } from "./dev-workbench/mount";
import type { KeyboardInputSource } from "./keyboard-input";
import { LEVEL_CATALOG } from "./level-catalog";
import { COURTYARD_SAMPLE_LEVEL } from "./level-gltf/courtyard-sample";
import {
  type DevWorkbenchUiAdapter,
  type GreyboxedDevController,
  isWorkbenchVariantId,
  type WorkbenchVariantId,
} from "./ui/workbench-port";

export function resolveInitialLevel(defaultLevelId: string | undefined): LevelConfig {
  if (defaultLevelId === COURTYARD_SAMPLE_LEVEL.id) {
    return COURTYARD_SAMPLE_LEVEL;
  }
  return LEVEL_CATALOG.find((entry) => entry.id === defaultLevelId) ?? LEVEL_CATALOG[0];
}

export function readDevQueryParams(win: Window): {
  readonly devRequested: boolean;
  readonly variant: WorkbenchVariantId;
} {
  const params = new URLSearchParams(win.location.search);
  const rawVariant = params.get("variant")?.toUpperCase();
  return {
    devRequested: params.get("dev") === "1" || params.get("dev") === "true",
    variant: isWorkbenchVariantId(rawVariant) ? rawVariant : "A",
  };
}

function syncVariantQueryParam(win: Window, variant: WorkbenchVariantId): void {
  const url = new URL(win.location.href);
  url.searchParams.set("variant", variant);
  win.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
}

interface LazyDevHostHandle {
  readonly controller: GreyboxedDevController;
  readonly getMode: () => ViewMode;
  readonly onLevelChanged: (level: LevelConfig) => void;
  readonly onFrame: (frame: RenderFrame, width: number, height: number) => void;
  dispose(): void;
}

function mountLazyWorkbench(
  ctx: Parameters<typeof createLazyDevHost>[0],
  variant: WorkbenchVariantId,
  onMode: (mode: ViewMode) => void,
  onVariant: (variant: WorkbenchVariantId) => void,
  onClose: () => void,
): Promise<MountedDevWorkbench> {
  return import("./dev-workbench/mount").then(({ mountDevWorkbench }) =>
    mountDevWorkbench(
      {
        root: ctx.root,
        canvas: ctx.canvas,
        view: ctx.view,
        runtime: ctx.runtime,
        getCurrentLevel: ctx.getCurrentLevel,
        loadLevel: ctx.loadLevel,
        onModeChange: onMode,
        onVariantChange: onVariant,
        onClose,
      },
      variant,
      ctx.customAdapter,
    ),
  );
}

export function createLazyDevHost(ctx: {
  readonly win: Window;
  readonly root: HTMLElement;
  readonly canvas: HTMLCanvasElement;
  readonly reticle: HTMLElement;
  readonly view: ThreeRenderViewPort;
  readonly input: KeyboardInputSource;
  readonly runtime: string;
  readonly initialVariant: WorkbenchVariantId;
  readonly customAdapter: DevWorkbenchUiAdapter | undefined;
  readonly isDisposed: () => boolean;
  readonly getCurrentLevel: () => LevelConfig;
  readonly getLastFrame: () => RenderFrame;
  readonly getViewportSize: () => readonly [number, number];
  readonly loadLevel: (level: LevelConfigInput) => Promise<LevelConfig>;
}): LazyDevHostHandle {
  let devOpen = false;
  let devLoading: Promise<void> | null = null;
  let activeVariant: WorkbenchVariantId = ctx.initialVariant;
  let devMode: ViewMode = "playtest";
  let mountedDev: MountedDevWorkbench | null = null;

  const close = (): void => {
    if (!devOpen && mountedDev === null) return;
    devOpen = false;
    devMode = "playtest";
    mountedDev?.dispose();
    mountedDev = null;
    ctx.reticle.hidden = false;
    ctx.input.setEnabled(true);
    ctx.view.setViewMode("playtest");
  };

  const applyRequestedVariant = (requestedVariant?: WorkbenchVariantId): void => {
    if (requestedVariant === undefined) return;
    activeVariant = requestedVariant;
    syncVariantQueryParam(ctx.win, activeVariant);
  };

  const open = async (requestedVariant?: WorkbenchVariantId): Promise<void> => {
    if (ctx.isDisposed()) return;
    applyRequestedVariant(requestedVariant);
    if (mountedDev !== null) {
      mountedDev.controller.setVariant(activeVariant);
      return;
    }
    if (devLoading === null) {
      devOpen = true;
      devLoading = mountLazyWorkbench(
        ctx,
        activeVariant,
        (mode) => {
          devMode = mode;
          ctx.reticle.hidden = mode === "inspect";
          ctx.input.setEnabled(mode === "playtest");
        },
        (variant) => {
          activeVariant = variant;
          syncVariantQueryParam(ctx.win, variant);
        },
        close,
      )
        .then((mounted) => {
          if (ctx.isDisposed() || !devOpen) {
            mounted.dispose();
            return;
          }
          mountedDev = mounted;
          const [width, height] = ctx.getViewportSize();
          mounted.controller.onFrame(ctx.getLastFrame(), width, height);
        })
        .finally(() => {
          devLoading = null;
        });
    }
    await devLoading;
  };

  const controller: GreyboxedDevController = {
    open,
    close,
    toggle: () => (devOpen || mountedDev !== null ? Promise.resolve(close()) : open()),
    setVariant(variant: WorkbenchVariantId): void {
      activeVariant = variant;
      syncVariantQueryParam(ctx.win, variant);
      mountedDev?.controller.setVariant(variant);
    },
    isOpen: () => mountedDev !== null,
    getVariant: () => activeVariant,
  };

  return {
    controller,
    getMode: () => devMode,
    onLevelChanged: (level) => {
      mountedDev?.controller.onLevelChanged(level);
    },
    onFrame: (frame, width, height) => {
      mountedDev?.controller.onFrame(frame, width, height);
    },
    dispose: close,
  };
}
