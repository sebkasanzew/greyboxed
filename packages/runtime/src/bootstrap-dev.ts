import {
  DEFAULT_LEVEL_CONFIG,
  type LevelConfig,
  type LevelConfigInput,
  type RenderFrame,
} from "@greyboxed/contracts";
import type { ThreeRenderViewPort, ViewMode } from "@greyboxed/render-three";
import { CompositeInputSource, type InputSourceKind } from "./composite-input";
import type {
  DevAudioBridge,
  GreyboxedDevController,
  LevelCatalogEntry,
  MountedWorkbenchHandle,
  WorkbenchHostContext,
} from "./dev-host-types";
import { GamepadInputSource } from "./gamepad-input";
import { KeyboardInputSource } from "./keyboard-input";
import { LookOrientationState } from "./look-orientation";
import type { ReplayControllerPort } from "./replay-helpers";
import { TouchInputSource } from "./touch-input";

export { bindReleaseKeyHandler, readDevQueryParams } from "./bootstrap-keys";

export function findKnownLevelById(
  levels: readonly LevelConfig[],
  levelId: string,
): LevelConfig | undefined {
  return levels.find((entry) => entry.id === levelId);
}

export function createGameCanvasElements(doc: Document): {
  readonly canvas: HTMLCanvasElement;
  readonly reticle: HTMLDivElement;
} {
  const canvas = doc.createElement("canvas");
  canvas.className = "game-canvas";
  canvas.dataset["testid"] = "game-canvas";
  const reticle = doc.createElement("div");
  reticle.className = "reticle";
  reticle.setAttribute("aria-hidden", "true");
  return { canvas, reticle };
}

export function resolveInitialLevel(
  levels: readonly LevelConfig[],
  defaultLevelId: string | undefined,
): LevelConfig {
  if (defaultLevelId !== undefined) {
    const match = findKnownLevelById(levels, defaultLevelId);
    if (match !== undefined) return match;
  }
  return levels[0] ?? DEFAULT_LEVEL_CONFIG;
}

export function createMultimodalInput(win: Window, root: HTMLElement): CompositeInputSource {
  const orientation = new LookOrientationState();
  const touch = new TouchInputSource<HTMLElement>(root, { orientation });
  const keyboard = new KeyboardInputSource(win, orientation, {
    canMouseLook: () => !touch.hasActivePointer(),
  });
  const gamepad = new GamepadInputSource({ orientation });
  return new CompositeInputSource(
    [
      { kind: "keyboard", source: keyboard },
      { kind: "gamepad", source: gamepad },
      { kind: "touch", source: touch },
    ],
    orientation,
  );
}

interface LazyDevHostHandle {
  readonly controller: GreyboxedDevController;
  readonly getMode: () => ViewMode;
  readonly enterPlaytest: () => void;
  readonly onLevelChanged: (level: LevelConfig) => void;
  readonly onAudioChanged: () => void;
  readonly onFrame: (frame: RenderFrame, width: number, height: number) => void;
  readonly onReplayChanged: () => void;
  dispose(): void;
}

interface LazyDevHostContext<
  TRoot = HTMLElement,
  TCanvas = HTMLCanvasElement,
  TView extends Pick<ThreeRenderViewPort, "setViewMode"> = ThreeRenderViewPort,
> {
  readonly root: TRoot;
  readonly canvas: TCanvas;
  readonly reticle: { hidden: boolean | string };
  readonly view: TView;
  readonly input: { setEnabled(enabled: boolean): void; getActiveSource(): InputSourceKind };
  readonly runtime: string;
  readonly levels: readonly LevelCatalogEntry[];
  readonly replay: ReplayControllerPort;
  readonly audio: DevAudioBridge;
  readonly loadWorkbench:
    | ((
        host: Omit<WorkbenchHostContext, "root" | "canvas" | "view"> & {
          readonly root: TRoot;
          readonly canvas: TCanvas;
          readonly view: TView;
        },
      ) => Promise<MountedWorkbenchHandle>)
    | undefined;
  readonly isDisposed: () => boolean;
  readonly getCurrentLevel: () => LevelConfig;
  readonly getLastFrame: () => RenderFrame;
  readonly getViewportSize: () => readonly [number, number];
  readonly loadLevel: (level: LevelConfigInput) => Promise<LevelConfig>;
}

function mountLazyWorkbench<TRoot, TCanvas, TView extends Pick<ThreeRenderViewPort, "setViewMode">>(
  ctx: LazyDevHostContext<TRoot, TCanvas, TView>,
  onMode: (mode: ViewMode) => void,
  onClose: () => void,
): Promise<MountedWorkbenchHandle> {
  if (ctx.loadWorkbench === undefined) {
    return Promise.reject(
      new Error("No loadWorkbench callback was supplied to bootstrapGreyboxedApp."),
    );
  }
  return ctx.loadWorkbench({
    root: ctx.root,
    canvas: ctx.canvas,
    view: ctx.view,
    runtime: ctx.runtime,
    audio: ctx.audio,
    levels: ctx.levels,
    getCurrentLevel: ctx.getCurrentLevel,
    getActiveInputSource: () => ctx.input.getActiveSource(),
    loadLevel: ctx.loadLevel,
    onModeChange: onMode,
    onClose,
    startRecording: () => ctx.replay.startRecording(),
    stopRecording: () => ctx.replay.stopRecording(),
    loadReplay: (replay) => ctx.replay.loadReplay(replay),
    playLoadedReplay: () => ctx.replay.playLoadedReplay(),
    stopReplayPlayback: () => ctx.replay.stopReplayPlayback(),
    getReplayState: () => ctx.replay.getReplayState(),
  });
}

export function createLazyDevHost<
  TRoot = HTMLElement,
  TCanvas = HTMLCanvasElement,
  TView extends Pick<ThreeRenderViewPort, "setViewMode"> = ThreeRenderViewPort,
>(ctx: LazyDevHostContext<TRoot, TCanvas, TView>): LazyDevHostHandle {
  let devOpen = false;
  let devLoading: Promise<void> | null = null;
  let devMode: ViewMode = "playtest";
  let mountedDev: MountedWorkbenchHandle | null = null;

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
    if (ctx.isDisposed() || mountedDev !== null || ctx.loadWorkbench === undefined) return;
    devOpen = true;
    if (devLoading === null) {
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
        .catch((error: unknown) => {
          devOpen = false;
          throw error;
        })
        .finally(() => {
          devLoading = null;
        });
    }
    await devLoading;
  };

  return {
    controller: {
      open,
      close,
      toggle: () => (devOpen || mountedDev !== null ? Promise.resolve(close()) : open()),
      isOpen: () => mountedDev !== null,
    },
    getMode: () => devMode,
    enterPlaytest: () => {
      if (mountedDev !== null && devMode !== "playtest") {
        mountedDev.controller.setMode("playtest");
      }
    },
    onLevelChanged: (level) => mountedDev?.controller.onLevelChanged(level),
    onAudioChanged: () => mountedDev?.controller.onAudioChanged(),
    onFrame: (frame, width, height) => mountedDev?.controller.onFrame(frame, width, height),
    onReplayChanged: () => mountedDev?.controller.notifyReplayChanged(),
    dispose: close,
  };
}
