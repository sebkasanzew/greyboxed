import type {
  EntityId,
  LevelConfig,
  RenderBackendPreference,
  RenderFrame,
  RenderViewPort,
  SceneDiagnostics,
} from "@greyboxed/contracts";
import { createDevPerfMonitor, type DevPerfMonitor } from "./dev-perf-monitor";
import type { DebugOverlays, InspectCameraPreset, ViewMode } from "./inspect-stage";
import { createRenderer, type GameRenderer } from "./renderer";
import { ThreeSceneView } from "./scene-view";
import type { CameraArmTelemetry } from "./spring-arm-camera";
import {
  type CameraPreset,
  PlaygroundSceneInspector,
  type ProjectedEntityPoint,
} from "./ui-sdk-playground-view";

export interface ThreeViewOptions {
  readonly canvas: HTMLCanvasElement;
  readonly level: LevelConfig;
  readonly backend: RenderBackendPreference;
  readonly collectDiagnostics?: boolean;
}

export interface ThreeRenderViewPort extends RenderViewPort {
  setViewMode(mode: ViewMode): void;
  setDebugOverlays(overlays: Partial<DebugOverlays>): void;
  setInspectCameraPreset(preset: InspectCameraPreset): void;
  orbitInspect(deltaYaw: number, deltaPitch: number): void;
  zoomInspect(deltaDistance: number): void;
  updateInspectControls(dtSeconds?: number): boolean;
  pickLevelObjectAtNdc(ndcX: number, ndcY: number): string | null;
  setInspectSelectedId(id: string | null): void;
  setCameraPreset(preset: CameraPreset): void;
  pickEntityAtNdc(ndcX: number, ndcY: number): EntityId | null;
  projectEntityToScreen(id: string, width: number, height: number): ProjectedEntityPoint | null;
  setSelectedEntity(id: string | null): void;
  getCameraArmTelemetry(): CameraArmTelemetry;
  createPerfMonitor(container?: HTMLElement): DevPerfMonitor;
}

function createBoundViewLifecycle(
  renderer: GameRenderer,
  sceneView: ThreeSceneView,
  getPerfMonitor: () => DevPerfMonitor | null,
) {
  return {
    resize(width: number, height: number): void {
      renderer.setSize(width, height);
      sceneView.resize(width, height);
    },
    render(): void {
      const monitor = getPerfMonitor();
      monitor?.begin();
      try {
        renderer.render(sceneView.scene, sceneView.camera);
      } finally {
        monitor?.end();
      }
    },
    dispose(): void {
      getPerfMonitor()?.dispose();
      sceneView.dispose();
      renderer.dispose();
    },
  };
}

class ThreeRenderView implements ThreeRenderViewPort {
  private readonly renderer: GameRenderer;
  private readonly sceneView: ThreeSceneView;
  private readonly lifecycle: ReturnType<typeof createBoundViewLifecycle>;
  private readonly inspector: PlaygroundSceneInspector;
  private perfMonitor: DevPerfMonitor | null = null;

  constructor(renderer: GameRenderer, sceneView: ThreeSceneView) {
    this.renderer = renderer;
    this.sceneView = sceneView;
    this.lifecycle = createBoundViewLifecycle(renderer, sceneView, () => this.perfMonitor);
    this.inspector = new PlaygroundSceneInspector(sceneView);
  }

  get backend(): string {
    return this.renderer.backend;
  }

  setLevel(level: LevelConfig): void {
    this.inspector.setSelectedEntity(null);
    this.sceneView.setLevel(level);
  }

  setViewMode(mode: ViewMode): void {
    this.sceneView.setViewMode(mode);
    this.lifecycle.render();
  }

  setDebugOverlays(overlays: Partial<DebugOverlays>): void {
    this.sceneView.setDebugOverlays(overlays);
    this.lifecycle.render();
  }

  setInspectCameraPreset(preset: InspectCameraPreset): void {
    this.sceneView.setInspectCameraPreset(preset);
    this.lifecycle.render();
  }

  orbitInspect(deltaYaw: number, deltaPitch: number): void {
    this.sceneView.orbitInspect(deltaYaw, deltaPitch);
    this.lifecycle.render();
  }

  zoomInspect(deltaDistance: number): void {
    this.sceneView.zoomInspect(deltaDistance);
    this.lifecycle.render();
  }

  updateInspectControls(dtSeconds?: number): boolean {
    const changed = this.sceneView.updateInspectControls(dtSeconds);
    if (changed) {
      this.lifecycle.render();
    }
    return changed;
  }

  pickLevelObjectAtNdc(ndcX: number, ndcY: number): string | null {
    return this.sceneView.pickLevelObjectAtNdc(ndcX, ndcY);
  }

  setInspectSelectedId(id: string | null): void {
    this.sceneView.setInspectSelectedId(id);
    this.lifecycle.render();
  }

  applyFrame(frame: RenderFrame): void {
    if (this.sceneView.viewMode === "inspect") {
      this.sceneView.applyFrame(frame);
    } else {
      this.inspector.applyFrame(frame);
    }
    this.lifecycle.render();
  }

  resize(width: number, height: number): void {
    this.lifecycle.resize(width, height);
  }

  setCameraPreset(preset: CameraPreset): void {
    this.inspector.setCameraPreset(preset);
    this.lifecycle.render();
  }

  pickEntityAtNdc(ndcX: number, ndcY: number): EntityId | null {
    return this.inspector.pickEntityAtNdc(ndcX, ndcY);
  }

  projectEntityToScreen(id: string, width: number, height: number): ProjectedEntityPoint | null {
    return this.inspector.projectEntityToScreen(id, width, height);
  }

  setSelectedEntity(id: string | null): void {
    this.inspector.setSelectedEntity(id);
    this.lifecycle.render();
  }

  inspectScene(): SceneDiagnostics {
    return this.sceneView.inspectScene(this.renderer.getRenderTelemetry());
  }

  getCameraArmTelemetry(): CameraArmTelemetry {
    return this.sceneView.getCameraArmTelemetry();
  }

  createPerfMonitor(container?: HTMLElement): DevPerfMonitor {
    this.perfMonitor?.dispose();
    const raw = createDevPerfMonitor({
      backend: this.renderer.backend,
      getContext: () => this.renderer.getGlContext(),
      ...(container === undefined ? {} : { container }),
    });
    const managed: DevPerfMonitor = {
      start: () => raw.start(),
      begin: () => raw.begin(),
      end: () => raw.end(),
      getSnapshot: () => raw.getSnapshot(),
      setVisible: (visible) => raw.setVisible(visible),
      dispose: () => {
        if (this.perfMonitor === managed) this.perfMonitor = null;
        raw.dispose();
      },
    };
    this.perfMonitor = managed;
    return managed;
  }

  dispose(): void {
    this.inspector.dispose();
    this.lifecycle.dispose();
  }
}

/** Creates a {@link ThreeRenderViewPort} backed by WebGPU or WebGL2 for the given level. */
export async function createThreeView(options: ThreeViewOptions): Promise<ThreeRenderViewPort> {
  const renderer = await createRenderer(
    options.canvas,
    options.backend,
    options.collectDiagnostics ?? false,
  );
  const sceneView = new ThreeSceneView(options.level);
  sceneView.attachInspectControls(options.canvas);
  return new ThreeRenderView(renderer, sceneView);
}
