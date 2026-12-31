import {
  createLogger,
  DEFAULT_LEVEL_CONFIG,
  INITIAL_TICK,
  type LevelConfig,
  type LevelConfigInput,
  parseClientEnv,
  type RenderFrame,
  type Replay,
  type SceneDiagnostics,
} from "@greyboxed/contracts";
import { createLazyDevHost, readDevQueryParams, resolveInitialLevel } from "./bootstrap-dev";
import { createSimulationBridge } from "./bridge";
import { CompositeInputSource } from "./composite-input";
import { GamepadInputSource } from "./gamepad-input";
import { KeyboardInputSource } from "./keyboard-input";
import { LEVEL_CATALOG } from "./level-catalog";
import { loadRuntimeLevel } from "./level-loader";
import { LookOrientationState } from "./look-orientation";
import { TouchInputSource } from "./touch-input";
import {
  type DevWorkbenchUiAdapter,
  type GreyboxedDevController,
  isEditableEventTarget,
} from "./ui/workbench-port";

declare global {
  interface Window {
    __GREYBOXED_SCENE_DIAGNOSTICS__?: SceneDiagnostics;
    __GREYBOXED_DEV__?: GreyboxedDevController;
  }
}

interface BootstrapGameOptions {
  readonly initialDevOpen?: boolean;
  readonly defaultLevelId?: string;
  readonly devWorkbenchUi?: DevWorkbenchUiAdapter;
}

const DEFAULT_MANIFEST_URL = "/assets/colliders.manifest.json";
const LEVEL_KEY_MAP: Readonly<Record<string, number>> = {
  Digit1: 0,
  Digit2: 1,
  Digit3: 2,
};

interface GameHandle {
  loadLevel(level: LevelConfigInput): Promise<LevelConfig>;
  exportReplay(): Promise<Replay>;
  dispose(): void;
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

function maybeSwitchCatalogLevel(
  code: string,
  loadLevel: (level: LevelConfig) => Promise<LevelConfig>,
): void {
  const index = LEVEL_KEY_MAP[code];
  const targetLevel = index === undefined ? undefined : LEVEL_CATALOG[index];
  if (targetLevel !== undefined) void loadLevel(targetLevel);
}

function bindReleaseKeyHandler(
  win: Window,
  toggleDev: () => Promise<void>,
  getMode: () => string,
  loadLevel: (level: LevelConfig) => Promise<LevelConfig>,
): () => void {
  const handleKey = (event: KeyboardEvent): void => {
    if (isDevToggleEvent(event)) {
      event.preventDefault();
      void toggleDev();
      return;
    }
    if (getMode() !== "inspect") maybeSwitchCatalogLevel(event.code, loadLevel);
  };
  const onKeyDown = (event: KeyboardEvent): void => {
    if (!event.repeat && !isEditableEventTarget(event.target)) handleKey(event);
  };
  win.addEventListener("keydown", onKeyDown);
  return () => {
    win.removeEventListener("keydown", onKeyDown);
  };
}

function createMultimodalInput(win: Window, root: HTMLElement): CompositeInputSource {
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

export async function bootstrapGame(
  root: HTMLElement,
  options: BootstrapGameOptions = {},
): Promise<GameHandle> {
  const env = parseClientEnv(import.meta.env);
  const logger = createLogger({ enabled: env.VITE_GAME_DEBUG, namespace: "game", sink: console });
  const win = root.ownerDocument.defaultView ?? window;
  const query = readDevQueryParams(win);

  const canvas = root.ownerDocument.createElement("canvas");
  canvas.className = "game-canvas";
  canvas.dataset["testid"] = "game-canvas";
  const reticle = root.ownerDocument.createElement("div");
  reticle.className = "reticle";
  reticle.setAttribute("aria-hidden", "true");
  root.append(canvas, reticle);

  const loadInitialLevel = async (): Promise<LevelConfig> => {
    const base = resolveInitialLevel(options.defaultLevelId);
    if (base.id !== DEFAULT_LEVEL_CONFIG.id) return base;
    return loadRuntimeLevel(base, { manifestUrl: DEFAULT_MANIFEST_URL, manifestOptional: true });
  };
  const initialLevel = await loadInitialLevel();

  const [bridge, { createThreeView }] = await Promise.all([
    createSimulationBridge(env.VITE_SIM_RUNTIME, {
      seed: env.VITE_DEFAULT_SEED,
      level: initialLevel,
    }),
    import("@greyboxed/render-three"),
  ]);
  const view = await createThreeView({
    canvas,
    level: bridge.level,
    backend: env.VITE_RENDER_BACKEND,
    collectDiagnostics: env.VITE_GAME_DEBUG,
  });
  const input = createMultimodalInput(win, root);

  let disposed = false;
  let lastTimeMs = performance.now();
  let lastFrame: RenderFrame = bridge.advanceFrame(0, input);
  let rafId = 0;
  let transitionChain: Promise<void> = Promise.resolve();
  let viewportWidth = Math.max(root.clientWidth, 1);
  let viewportHeight = Math.max(root.clientHeight, 1);

  const renderDiagnostics = (): void => {
    if (env.VITE_GAME_DEBUG) {
      win["__GREYBOXED_SCENE_DIAGNOSTICS__"] = view.inspectScene();
    }
  };

  const applyRenderFrame = (renderFrame: RenderFrame): void => {
    lastFrame = renderFrame;
    view.applyFrame(renderFrame);
    renderDiagnostics();
    devHost.onFrame(renderFrame, viewportWidth, viewportHeight);
  };

  const loadLevel = (level: LevelConfigInput): Promise<LevelConfig> => {
    const run = transitionChain.then(async () => {
      if (disposed) throw new Error("Cannot load level after game disposal");
      const nextLevel = await bridge.loadLevel(level);
      if (disposed) return nextLevel;
      view.setLevel(nextLevel);
      devHost.onLevelChanged(nextLevel);
      applyRenderFrame(bridge.advanceFrame(0, input));
      logger.info(`switched level: ${nextLevel.id}`);
      return nextLevel;
    });
    transitionChain = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  };

  const devHost = createLazyDevHost({
    root,
    canvas,
    reticle,
    view,
    input,
    runtime: bridge.runtime,
    customAdapter: options.devWorkbenchUi,
    isDisposed: () => disposed,
    getCurrentLevel: () => bridge.level,
    getLastFrame: () => lastFrame,
    getViewportSize: () => [viewportWidth, viewportHeight],
    loadLevel,
  });
  win["__GREYBOXED_DEV__"] = devHost.controller;

  const syncSize = (): void => {
    viewportWidth = Math.max(root.clientWidth, 1);
    viewportHeight = Math.max(root.clientHeight, 1);
    view.resize(viewportWidth, viewportHeight);
  };
  syncSize();
  view.setViewMode("playtest");
  applyRenderFrame(lastFrame);
  const resizeObserver = new ResizeObserver(syncSize);
  resizeObserver.observe(root);

  const unbindKeys = bindReleaseKeyHandler(
    win,
    () => devHost.controller.toggle(),
    () => devHost.getMode(),
    loadLevel,
  );

  if (options.initialDevOpen === true || query.devRequested) {
    await devHost.controller.open();
  }

  const frame = (nowMs: number): void => {
    if (disposed) return;
    const deltaSeconds = (nowMs - lastTimeMs) / 1000;
    lastTimeMs = nowMs;
    if (devHost.getMode() === "playtest") {
      applyRenderFrame(bridge.advanceFrame(deltaSeconds, input));
    } else if (lastFrame.tick === INITIAL_TICK) {
      view.applyFrame(lastFrame);
    } else {
      view.updateInspectControls(deltaSeconds);
    }
    rafId = win.requestAnimationFrame(frame);
  };
  rafId = win.requestAnimationFrame(frame);
  logger.info(
    `started: backend=${view.backend} runtime=${bridge.runtime} level=${bridge.level.id}`,
  );

  return {
    loadLevel,
    exportReplay: () => bridge.exportReplay(),
    dispose(): void {
      if (disposed) return;
      disposed = true;
      unbindKeys();
      win.cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      devHost.dispose();
      if (win["__GREYBOXED_DEV__"] === devHost.controller) delete win["__GREYBOXED_DEV__"];
      input.dispose();
      reticle.remove();
      view.dispose();
      bridge.dispose();
      delete win["__GREYBOXED_SCENE_DIAGNOSTICS__"];
      canvas.remove();
    },
  };
}
