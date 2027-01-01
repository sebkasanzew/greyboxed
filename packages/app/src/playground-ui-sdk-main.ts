import {
  DEFAULT_SEED,
  FIXED_TIMESTEP_SECONDS,
  LANDMARK_PROP_ENTITY_ID,
  PLAYER_ENTITY_ID,
  type RenderFrame,
} from "@greyboxed/contracts";
import type { CameraPreset, ThreeRenderViewPort } from "@greyboxed/render-three";
import { createSimulationBridge } from "./bridge";
import { KeyboardInputSource } from "./keyboard-input";
import {
  type PlaygroundDebugState,
  type PlaygroundEntityTelemetry,
} from "./playground-ui-sdk-agent";
import { PlaygroundHud } from "./playground-ui-sdk-hud";
import { createAppUiAgent } from "./ui/agent-bridge";
import { type EntityBadgeConfig, SceneEntityOverlay } from "./ui/scene-entity-overlay";
import { registerUiSdkElements } from "./ui/scene-entity-primitive";

const INTERACTIVE_ENTITIES: readonly EntityBadgeConfig[] = [
  { id: PLAYER_ENTITY_ID, label: "player-1", kind: "player" },
  { id: LANDMARK_PROP_ENTITY_ID, label: "prop-landmark-1", kind: "prop" },
];

const ORIGIN = { x: 0, y: 0, z: 0 } as const;

function readScreenCoords(
  projected: { readonly x: number; readonly y: number; readonly visible: boolean } | null,
) {
  if (projected === null) {
    return { screenX: null, screenY: null, visible: false };
  }
  return { screenX: projected.x, screenY: projected.y, visible: projected.visible };
}

function projectTelemetryEntry(
  cfg: EntityBadgeConfig,
  frame: RenderFrame,
  view: ThreeRenderViewPort,
  width: number,
  height: number,
): PlaygroundEntityTelemetry {
  const projected = view.projectEntityToScreen(cfg.id, width, height);
  const pos = frame.entities.find((entry) => entry.id === cfg.id)?.position ?? ORIGIN;
  return {
    id: cfg.id,
    x: pos.x,
    y: pos.y,
    z: pos.z,
    ...readScreenCoords(projected),
  };
}

async function boot(): Promise<void> {
  // Create agent BEFORE mounting any @ui-sdk components so it captures all registrations.
  const uiAgent = createAppUiAgent();

  const canvas = document.querySelector<HTMLCanvasElement>("#pg-canvas");
  const panel = document.querySelector<HTMLElement>("#pg-panel");
  const overlayEl = document.querySelector<HTMLElement>("#pg-overlay");
  if (canvas === null || panel === null || overlayEl === null) {
    throw new Error("Missing playground DOM mount nodes");
  }

  const [bridge, { createThreeView }] = await Promise.all([
    createSimulationBridge("local", { seed: DEFAULT_SEED }),
    import("@greyboxed/render-three"),
    registerUiSdkElements(),
  ]);
  const view = await createThreeView({
    canvas,
    level: bridge.level,
    backend: "auto",
  });
  const input = new KeyboardInputSource(window);

  let paused = false;
  let cameraPreset: CameraPreset = "follow";
  let selectedEntityId: string | null = null;
  let resetCount = 0;
  let lastEventSource = "init";
  let lastFrame = bridge.advanceFrame(0, input);
  let width = Math.max(canvas.clientWidth, 1);
  let height = Math.max(canvas.clientHeight, 1);

  const hud = new PlaygroundHud(panel, uiAgent.agent, {
    onPausedChange(nextPaused, source): void {
      paused = nextPaused;
      lastEventSource = source;
    },
    onCameraPresetChange(preset, source): void {
      cameraPreset = preset;
      lastEventSource = source;
      view.setCameraPreset(preset);
    },
    onReset(source): void {
      lastEventSource = source;
      resetCount += 1;
      input.triggerReset();
      if (paused) {
        lastFrame = bridge.advanceFrame(FIXED_TIMESTEP_SECONDS, input);
        view.applyFrame(lastFrame);
      }
    },
  });

  const overlay = new SceneEntityOverlay(overlayEl, view, {
    canvas,
    entities: INTERACTIVE_ENTITIES,
    badgeClassName: "pg-entity-badge",
    dotClassName: "pg-dot",
    onSelect(id, source): void {
      selectedEntityId = id;
      lastEventSource = source;
      hud.refreshSnapshot();
    },
  });

  const syncSize = (): void => {
    width = Math.max(canvas.clientWidth, 1);
    height = Math.max(canvas.clientHeight, 1);
    view.resize(width, height);
    overlay.updatePositions(width, height);
  };
  syncSize();
  const resizeObserver = new ResizeObserver(syncSize);
  resizeObserver.observe(canvas);

  const publishTelemetry = (): void => {
    overlay.updatePositions(width, height);
    const entities = INTERACTIVE_ENTITIES.map((cfg) =>
      projectTelemetryEntry(cfg, lastFrame, view, width, height),
    );
    const state: PlaygroundDebugState = {
      paused,
      cameraPreset,
      selectedEntityId,
      resetCount,
      tick: lastFrame.tick,
      backend: view.backend,
      runtime: bridge.runtime,
      lastEventSource,
      entities,
    };
    window["__UI_SDK_PLAYGROUND_STATE__"] = state;
  };

  view.applyFrame(lastFrame);
  publishTelemetry();
  hud.refreshSnapshot();

  let lastTimeMs = performance.now();
  let rafId = 0;
  let disposed = false;

  const tick = (nowMs: number): void => {
    if (disposed) {
      return;
    }
    const dt = (nowMs - lastTimeMs) / 1000;
    lastTimeMs = nowMs;
    if (!paused) {
      lastFrame = bridge.advanceFrame(dt, input);
      view.applyFrame(lastFrame);
    }
    publishTelemetry();
    rafId = window.requestAnimationFrame(tick);
  };
  rafId = window.requestAnimationFrame(tick);

  window.addEventListener("pagehide", () => {
    if (disposed) {
      return;
    }
    disposed = true;
    window.cancelAnimationFrame(rafId);
    resizeObserver.disconnect();
    input.dispose();
    overlay.dispose();
    hud.dispose();
    view.dispose();
    bridge.dispose();
    uiAgent.dispose();
  });
}

void boot();
