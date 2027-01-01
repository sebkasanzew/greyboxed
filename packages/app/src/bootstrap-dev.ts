import type { LevelConfig, LevelConfigInput, RenderFrame } from "@greyboxed/contracts";
import type { ThreeRenderViewPort, ViewMode } from "@greyboxed/render-three";
import type { MountedDevWorkbench } from "./dev-workbench/mount";
import type { KeyboardInputSource } from "./keyboard-input";
import { LEVEL_CATALOG } from "./level-catalog";
import { COURTYARD_SAMPLE_LEVEL } from "./level-gltf/courtyard-sample";
import type { DevWorkbenchUiAdapter, GreyboxedDevController } from "./ui/workbench-port";

export function resolveInitialLevel(defaultLevelId: string | undefined): LevelConfig {
  if (defaultLevelId === COURTYARD_SAMPLE_LEVEL.id) {
    return COURTYARD_SAMPLE_LEVEL;
  }
  return LEVEL_CATALOG.find((entry) => entry.id === defaultLevelId) ?? LEVEL_CATALOG[0];
}

export function readDevQueryParams(win: Window): {
  readonly devRequested: boolean;
} {
  const params = new URLSearchParams(win.location.search);
  return {
    devRequested: params.get("dev") === "1" || params.get("dev") === "true",
  };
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
  onMode: (mode: ViewMode) => void,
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
        onClose,
      },
      ctx.customAdapter,
    ),
  );
}

export function createLazyDevHost(ctx: {
  readonly root: HTMLElement;
  readonly canvas: HTMLCanvasElement;
  readonly reticle: HTMLElement;
  readonly view: ThreeRenderViewPort;
  readonly input: KeyboardInputSource;
  readonly runtime: string;
  readonly customAdapter: DevWorkbenchUiAdapter | undefined;
  readonly isDisposed: () => boolean;
  readonly getCurrentLevel: () => LevelConfig;
  readonly getLastFrame: () => RenderFrame;
  readonly getViewportSize: () => readonly [number, number];
  readonly loadLevel: (level: LevelConfigInput) => Promise<LevelConfig>;
}): LazyDevHostHandle {
  let devOpen = false;
  let devLoading: Promise<void> | null = null;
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

  const open = async (): Promise<void> => {
    if (ctx.isDisposed() || mountedDev !== null) return;
    if (devLoading === null) {
      devOpen = true;
      devLoading = mountLazyWorkbench(
        ctx,
        (mode) => {
          devMode = mode;
          ctx.reticle.hidden = mode === "inspect";
          ctx.input.setEnabled(mode === "playtest");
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
    isOpen: () => mountedDev !== null,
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
