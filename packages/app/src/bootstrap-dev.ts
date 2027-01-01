import type { LevelConfig, LevelConfigInput, RenderFrame } from "@greyboxed/contracts";
import type { ThreeRenderViewPort, ViewMode } from "@greyboxed/render-three";
import { CompositeInputSource, type InputSourceKind } from "./composite-input";
import type { MountedDevWorkbench } from "./dev-workbench/mount";
import { GamepadInputSource } from "./gamepad-input";
import { KeyboardInputSource } from "./keyboard-input";
import { LEVEL_CATALOG } from "./level-catalog";
import { LookOrientationState } from "./look-orientation";
import type { ReplayControllerPort } from "./replay-helpers";
import { TouchInputSource } from "./touch-input";
import {
  type DevWorkbenchUiAdapter,
  type GreyboxedDevController,
  isEditableEventTarget,
} from "./ui/workbench-port";

export function findKnownLevelById(levelId: string): LevelConfig | undefined {
  return LEVEL_CATALOG.find((entry) => entry.id === levelId);
}

export function resolveInitialLevel(defaultLevelId: string | undefined): LevelConfig {
  if (defaultLevelId !== undefined) {
    const match = findKnownLevelById(defaultLevelId);
    if (match !== undefined) return match;
  }
  return LEVEL_CATALOG[0];
}

const LEVEL_KEY_MAP: Readonly<Record<string, number>> = {
  Digit1: 0,
  Digit2: 1,
  Digit3: 2,
};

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

function isPlainBackquote(event: KeyboardEvent): boolean {
  return event.code === "Backquote" && !event.metaKey && !event.altKey;
}

function isDevChord(event: KeyboardEvent): boolean {
  return event.ctrlKey && event.shiftKey && event.code === "KeyD";
}

function isDevToggleEvent(event: KeyboardEvent): boolean {
  return isPlainBackquote(event) || isDevChord(event);
}

function tryLoadShortcutLevel(
  code: string,
  getMode: () => string,
  loadLevel: (level: LevelConfig) => Promise<LevelConfig>,
): void {
  if (getMode() === "inspect") return;
  const index = LEVEL_KEY_MAP[code];
  const targetLevel = index === undefined ? undefined : LEVEL_CATALOG[index];
  if (targetLevel !== undefined) void loadLevel(targetLevel);
}

export function bindReleaseKeyHandler(
  win: Window,
  toggleDev: () => Promise<void>,
  getMode: () => string,
  loadLevel: (level: LevelConfig) => Promise<LevelConfig>,
): () => void {
  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.repeat || isEditableEventTarget(event.target)) return;
    if (isDevToggleEvent(event)) {
      event.preventDefault();
      void toggleDev();
      return;
    }
    tryLoadShortcutLevel(event.code, getMode, loadLevel);
  };
  win.addEventListener("keydown", onKeyDown);
  return () => {
    win.removeEventListener("keydown", onKeyDown);
  };
}

export function readDevQueryParams(win: { readonly location: { readonly search: string } }): {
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
  readonly enterPlaytest: () => void;
  readonly onLevelChanged: (level: LevelConfig) => void;
  readonly onFrame: (frame: RenderFrame, width: number, height: number) => void;
  readonly onReplayChanged: () => void;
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
  readonly input: {
    setEnabled(enabled: boolean): void;
    getActiveSource(): InputSourceKind;
  };
  readonly runtime: string;
  readonly replay: ReplayControllerPort;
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
    enterPlaytest: () => {
      if (mountedDev !== null && devMode !== "playtest") {
        mountedDev.controller.setMode("playtest");
      }
    },
    onLevelChanged: (level) => {
      mountedDev?.controller.onLevelChanged(level);
    },
    onFrame: (frame, width, height) => {
      mountedDev?.controller.onFrame(frame, width, height);
    },
    onReplayChanged: () => {
      mountedDev?.controller.notifyReplayChanged();
    },
    dispose: close,
  };
}
