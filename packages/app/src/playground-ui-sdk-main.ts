import {
  DEFAULT_SEED,
  type InputFrame,
  type InputSource,
  LANDMARK_PROP_ENTITY_ID,
  PLAYER_ENTITY_ID,
  type RenderFrame,
  type Tick,
} from "@greyboxed/contracts";
import type { CameraPreset, UiSdkPlaygroundView } from "@greyboxed/render-three";
import { createSimulationBridge } from "./bridge";
import { KeyboardInputSource } from "./keyboard-input";
import {
  createPlaygroundAgent,
  type PlaygroundDebugState,
  type PlaygroundEntityTelemetry,
} from "./playground-ui-sdk-agent";
import {
  type EntityBadgeConfig,
  PlaygroundHud,
  registerUiSdkHudElements,
} from "./playground-ui-sdk-hud";

const INTERACTIVE_ENTITIES: readonly EntityBadgeConfig[] = [
  { id: PLAYER_ENTITY_ID, label: "player-1", kind: "player" },
  { id: LANDMARK_PROP_ENTITY_ID, label: "prop-landmark-1", kind: "prop" },
];

class ResettableInputSource implements InputSource {
  private readonly base: InputSource;
  private resetLatched = false;

  constructor(base: InputSource) {
    this.base = base;
  }

  triggerReset(): void {
    this.resetLatched = true;
  }

  sampleFrame(targetTick: Tick): InputFrame {
    const frame = this.base.sampleFrame(targetTick);
    if (!this.resetLatched) {
      return frame;
    }
    this.resetLatched = false;
    return {
      tick: frame.tick,
      intent: { ...frame.intent, reset: true },
    };
  }

  dispose(): void {
    this.base.dispose();
  }
}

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
  view: UiSdkPlaygroundView,
  hud: PlaygroundHud,
  width: number,
  height: number,
): PlaygroundEntityTelemetry {
  const projected = view.projectEntityToScreen(cfg.id, width, height);
  hud.updateBadgePosition(cfg.id, projected);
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
  const agent = createPlaygroundAgent();

  const canvas = document.querySelector<HTMLCanvasElement>("#pg-canvas");
  const panel = document.querySelector<HTMLElement>("#pg-panel");
  const overlay = document.querySelector<HTMLElement>("#pg-overlay");
  if (canvas === null || panel === null || overlay === null) {
    throw new Error("Missing playground DOM mount nodes");
  }

  const bridge = await createSimulationBridge("local", { seed: DEFAULT_SEED });
  await registerUiSdkHudElements();
  const { createUiSdkPlaygroundView } = await import("@greyboxed/render-three");
  const view = await createUiSdkPlaygroundView({
    canvas,
    level: bridge.level,
    backend: "auto",
  });
  const input = new ResettableInputSource(new KeyboardInputSource(window));

  let paused = false;
  let cameraPreset: CameraPreset = "follow";
  let selectedEntityId: string | null = null;
  let resetCount = 0;
  let lastEventSource = "init";
  let lastFrame = bridge.advanceFrame(0, input);
  let width = Math.max(canvas.clientWidth, 1);
  let height = Math.max(canvas.clientHeight, 1);

  const hud = new PlaygroundHud(panel, overlay, agent, INTERACTIVE_ENTITIES, {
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
        lastFrame = bridge.advanceFrame(1 / 60, input);
        view.applyFrame(lastFrame);
      }
    },
    onEntitySelect(id, source): void {
      selectedEntityId = id;
      lastEventSource = source;
      view.setSelectedEntity(id);
      hud.setSelectedEntity(id);
    },
  });

  const syncSize = (): void => {
    width = Math.max(canvas.clientWidth, 1);
    height = Math.max(canvas.clientHeight, 1);
    view.resize(width, height);
  };
  syncSize();
  const resizeObserver = new ResizeObserver(syncSize);
  resizeObserver.observe(canvas);

  canvas.addEventListener("pointerdown", (event) => {
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      return;
    }
    const ndcX = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    const ndcY = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    const picked = view.pickEntityAtNdc(ndcX, ndcY);
    selectedEntityId = picked;
    lastEventSource = "mouse";
    view.setSelectedEntity(picked);
    hud.setSelectedEntity(picked);
  });

  const publishTelemetry = (): void => {
    const entities = INTERACTIVE_ENTITIES.map((cfg) =>
      projectTelemetryEntry(cfg, lastFrame, view, hud, width, height),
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
    hud.dispose();
    view.dispose();
    bridge.dispose();
  });
}

void boot();
