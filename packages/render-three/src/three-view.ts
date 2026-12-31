import type {
  EntityId,
  LevelConfig,
  RenderBackendPreference,
  RenderFrame,
  RenderViewPort,
  SceneDiagnostics,
} from "@greyboxed/contracts";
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
  setCameraPreset(preset: CameraPreset): void;
  pickEntityAtNdc(ndcX: number, ndcY: number): EntityId | null;
  projectEntityToScreen(id: string, width: number, height: number): ProjectedEntityPoint | null;
  setSelectedEntity(id: string | null): void;
  getCameraArmTelemetry(): CameraArmTelemetry;
}

function createBoundViewLifecycle(renderer: GameRenderer, sceneView: ThreeSceneView) {
  return {
    resize(width: number, height: number): void {
      renderer.setSize(width, height);
      sceneView.resize(width, height);
    },
    render(): void {
      renderer.render(sceneView.scene, sceneView.camera);
    },
    dispose(): void {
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

  constructor(renderer: GameRenderer, sceneView: ThreeSceneView) {
    this.renderer = renderer;
    this.sceneView = sceneView;
    this.lifecycle = createBoundViewLifecycle(renderer, sceneView);
    this.inspector = new PlaygroundSceneInspector(sceneView);
  }

  get backend(): string {
    return this.renderer.backend;
  }

  setLevel(level: LevelConfig): void {
    this.inspector.setSelectedEntity(null);
    this.sceneView.setLevel(level);
  }

  applyFrame(frame: RenderFrame): void {
    this.inspector.applyFrame(frame);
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

  dispose(): void {
    this.inspector.dispose();
    this.lifecycle.dispose();
  }
}

export async function createThreeView(options: ThreeViewOptions): Promise<ThreeRenderViewPort> {
  const renderer = await createRenderer(
    options.canvas,
    options.backend,
    options.collectDiagnostics ?? false,
  );
  return new ThreeRenderView(renderer, new ThreeSceneView(options.level));
}
