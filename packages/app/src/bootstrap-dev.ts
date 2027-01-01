import type { LevelConfig, LevelConfigInput, RenderFrame } from "@greyboxed/contracts";
import type { ThreeRenderViewPort, ViewMode } from "@greyboxed/render-three";
import type { AudioOutputLevel } from "./audio/audio-meter";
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
  type WorkbenchAudioStatus,
} from "./ui/workbench-port";

export function findKnownLevelById(levelId: string): LevelConfig | undefined {
  return LEVEL_CATALOG.find((entry) => entry.id === levelId);
}

export interface DevAudioBridge {
  getStatus(): WorkbenchAudioStatus;
  setMuted(muted: boolean): void;
  testSpatialSweep(): Promise<boolean>;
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

export function createDevAudioBridge(
  audio: {
    readonly audioState: WorkbenchAudioStatus["state"];
    readonly muted: boolean;
    getOutputLevel(): AudioOutputLevel;
    setMuted(muted: boolean): void;
    playTestSpatialSweep(): Promise<boolean>;
  },
  onChanged: () => void,
): DevAudioBridge {
  let testing = false;
  return {
    getStatus: () => ({
      state: audio.audioState,
      muted: audio.muted,
      peak: audio.getOutputLevel().peak,
      testing,
    }),
    setMuted: (muted) => audio.setMuted(muted),
    testSpatialSweep: async () => {
      if (audio.muted) audio.setMuted(false);
      testing = true;
      onChanged();
      const played = await audio.playTestSpatialSweep();
      if (!played) {
        testing = false;
        onChanged();
        return false;
      }
      globalThis.setTimeout(() => {
        testing = false;
        onChanged();
      }, 780);
      return true;
    },
  };
}

export function resolveInitialLevel(defaultLevelId: string | undefined): LevelConfig {
  if (defaultLevelId !== undefined) {
    const match = findKnownLevelById(defaultLevelId);
    if (match !== undefined) return match;
  }
  return LEVEL_CATALOG[0];
}

const LEVEL_KEY_MAP: Readonly<Record<string, number>> = { Digit1: 0, Digit2: 1, Digit3: 2 };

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

interface ReleaseKeyHandlers {
  readonly toggleDev: () => Promise<void>;
  readonly getMode: () => string;
  readonly loadLevel: (level: LevelConfig) => Promise<LevelConfig>;
  readonly toggleMute: () => void;
}

function resolveShortcutLevel(code: string, mode: string): LevelConfig | undefined {
  if (mode === "inspect") return undefined;
  const index = LEVEL_KEY_MAP[code];
  return index === undefined ? undefined : LEVEL_CATALOG[index];
}

function dispatchReleaseKey(event: KeyboardEvent, handlers: ReleaseKeyHandlers): void {
  if (event.code === "KeyM") {
    handlers.toggleMute();
    return;
  }
  if (isDevToggleEvent(event)) {
    event.preventDefault();
    void handlers.toggleDev();
    return;
  }
  const targetLevel = resolveShortcutLevel(event.code, handlers.getMode());
  if (targetLevel !== undefined) void handlers.loadLevel(targetLevel);
}

export function bindReleaseKeyHandler(win: Window, handlers: ReleaseKeyHandlers): () => void {
  const onKeyDown = (event: KeyboardEvent): void => {
    if (!event.repeat && !isEditableEventTarget(event.target)) dispatchReleaseKey(event, handlers);
  };
  win.addEventListener("keydown", onKeyDown);
  return () => win.removeEventListener("keydown", onKeyDown);
}

export function readDevQueryParams(win: { readonly location: { readonly search: string } }): {
  readonly devRequested: boolean;
} {
  const params = new URLSearchParams(win.location.search);
  return { devRequested: params.get("dev") === "1" || params.get("dev") === "true" };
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
        audio: ctx.audio,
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
  readonly input: { setEnabled(enabled: boolean): void; getActiveSource(): InputSourceKind };
  readonly runtime: string;
  readonly replay: ReplayControllerPort;
  readonly audio: DevAudioBridge;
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
