import {
  type EntityId,
  INITIAL_TICK,
  type LevelConfig,
  type RenderFrame,
  type SceneDiagnostics,
  type Tick,
} from "@greyboxed/contracts";
import {
  Color,
  type DirectionalLight,
  type GridHelper,
  type Object3D,
  type PerspectiveCamera,
  Scene,
} from "three";
import { GLTFAssetLoader, type GlbSceneLoader } from "./asset-loader";
import { FollowCameraRig } from "./camera-rig";
import {
  type DebugOverlays,
  type InspectCameraPreset,
  InspectStage,
  type ViewMode,
} from "./inspect-stage";
import {
  computeSceneDiagnostics,
  SCENE_BACKGROUND_HEX,
  type SceneRenderTelemetry,
} from "./scene-diagnostics";
import { SceneEntitySync } from "./scene-entity-sync";
import { attachSceneLighting, createLevelGrid } from "./scene-level-builder";
import type { CameraArmTelemetry } from "./spring-arm-camera";

const DEFAULT_TELEMETRY: SceneRenderTelemetry = {
  backend: "three",
  drawCalls: 0,
  triangles: 0,
  framebuffer: null,
};

/** Manages the Three.js scene graph, lighting, entity visuals, and camera rig for a level. */
export class ThreeSceneView {
  readonly scene: Scene;
  readonly camera: PerspectiveCamera;
  readonly inspectStage: InspectStage;
  private readonly cameraRig = new FollowCameraRig();
  private readonly assetLoader: GlbSceneLoader;
  private readonly keyLight: DirectionalLight;
  private readonly entities = new SceneEntitySync();
  private gridHelper: GridHelper | undefined;
  private latestTick: Tick = INITIAL_TICK;

  constructor(level: LevelConfig, assetLoader: GlbSceneLoader = new GLTFAssetLoader()) {
    this.assetLoader = assetLoader;
    this.scene = new Scene();
    this.scene.background = new Color(SCENE_BACKGROUND_HEX);
    this.camera = this.cameraRig.camera;
    this.keyLight = attachSceneLighting(this.scene);
    this.inspectStage = new InspectStage(this.scene, this.assetLoader, this.camera);
    this.buildLevel(level);
  }

  get viewMode(): ViewMode {
    return this.inspectStage.mode;
  }

  setLevel(level: LevelConfig): void {
    this.clearLevel();
    this.cameraRig.reset();
    this.buildLevel(level);
  }

  attachInspectControls(domElement: HTMLElement): void {
    this.inspectStage.attachControls(domElement);
  }

  updateInspectControls(dtSeconds?: number): boolean {
    return this.inspectStage.applyOrbitCamera(this.camera, dtSeconds);
  }

  setViewMode(mode: ViewMode): void {
    this.inspectStage.setViewMode(mode, this.camera);
    this.entities.setVisible(mode === "playtest");
  }

  setDebugOverlays(overlays: Partial<DebugOverlays>): void {
    this.inspectStage.setDebugOverlays(overlays);
  }

  setInspectCameraPreset(preset: InspectCameraPreset): void {
    this.inspectStage.setCameraPreset(preset, this.camera);
  }

  orbitInspect(deltaYaw: number, deltaPitch: number): void {
    this.inspectStage.orbit(deltaYaw, deltaPitch, this.camera);
  }

  zoomInspect(deltaDistance: number): void {
    this.inspectStage.zoom(deltaDistance, this.camera);
  }

  pickLevelObjectAtNdc(ndcX: number, ndcY: number): string | null {
    return this.inspectStage.pickObjectAtNdc(ndcX, ndcY, this.camera);
  }

  setInspectSelectedId(id: string | null): void {
    this.inspectStage.setSelectedId(id);
  }

  applyFrame(frame: RenderFrame): void {
    this.latestTick = frame.tick;
    const showEntities = this.inspectStage.mode === "playtest";
    this.entities.applyFrame(this.scene, frame, this.assetLoader, showEntities, () => {
      this.cameraRig.reset();
    });
    if (showEntities) {
      this.cameraRig.update(frame);
    } else {
      this.inspectStage.applyOrbitCamera(this.camera, frame.dtSeconds);
    }
    for (const visual of this.inspectStage.maps.staticVisuals.values()) {
      visual.updateFrame?.(this.camera, undefined, frame.dtSeconds);
    }
    this.entities.updateFrames(this.camera, frame);
  }

  resize(width: number, height: number): void {
    this.cameraRig.resize(width, height);
  }

  getCameraArmTelemetry(): CameraArmTelemetry {
    return this.cameraRig.getTelemetry();
  }

  inspectScene(telemetry: SceneRenderTelemetry = DEFAULT_TELEMETRY): SceneDiagnostics {
    const entityRoots = new Map<EntityId, Object3D>();
    for (const [id, visual] of this.entities.visuals) {
      entityRoots.set(id, visual.root);
    }
    const staticRoots = [
      ...Array.from(this.inspectStage.maps.staticVisuals.values(), (v) => v.root),
      ...this.inspectStage.triggerRoots,
    ];
    return computeSceneDiagnostics({
      camera: this.camera,
      entityRoots,
      staticRoots,
      tick: this.latestTick,
      telemetry,
    });
  }

  getEntityVisualRoot(id: string): Object3D | undefined {
    for (const [entityId, visual] of this.entities.visuals) {
      if (entityId === id) {
        return visual.root;
      }
    }
    return undefined;
  }

  getEntityVisualEntries(): readonly (readonly [EntityId, Object3D])[] {
    return Array.from(this.entities.visuals.entries(), ([id, visual]) => [id, visual.root]);
  }

  dispose(): void {
    this.clearLevel();
    this.inspectStage.dispose();
  }

  private buildLevel(level: LevelConfig): void {
    const grid = createLevelGrid(this.scene, this.keyLight, level, []);
    this.gridHelper = grid;
    this.inspectStage.setLevel(level, grid);
    const solidRoots = Array.from(this.inspectStage.maps.staticVisuals.values(), (v) => v.root);
    for (const root of solidRoots) {
      root.updateMatrixWorld(true);
    }
    this.cameraRig.setStaticRoots(solidRoots);
  }

  private clearLevel(): void {
    this.cameraRig.setStaticRoots([]);
    this.entities.clear(this.scene);
    this.inspectStage.clearLevel();
    if (this.gridHelper !== undefined) {
      this.scene.remove(this.gridHelper);
      this.gridHelper.dispose();
      this.gridHelper = undefined;
    }
  }
}
