import {
  type EntityId,
  INITIAL_TICK,
  type LevelConfig,
  type RenderFrame,
  type SceneDiagnostics,
  type SimulationEvent,
  type Tick,
} from "@greyboxed/contracts";
import {
  Color,
  DirectionalLight,
  GridHelper,
  HemisphereLight,
  type Object3D,
  type PerspectiveCamera,
  Scene,
} from "three";
import { GLTFAssetLoader, type GlbSceneLoader } from "./asset-loader";
import { FollowCameraRig } from "./camera-rig";
import {
  computeSceneDiagnostics,
  SCENE_BACKGROUND_HEX,
  type SceneRenderTelemetry,
} from "./scene-diagnostics";
import { createTriggerVisual } from "./trigger-visual";
import { createVisual, type ManagedVisual } from "./visual-factory";

const DEFAULT_TELEMETRY: SceneRenderTelemetry = {
  backend: "three",
  drawCalls: 0,
  triangles: 0,
  framebuffer: null,
};

const EVENT_HIGHLIGHT_SECONDS = 0.16;

export class ThreeSceneView {
  readonly scene: Scene;
  readonly camera: PerspectiveCamera;
  private readonly cameraRig: FollowCameraRig;
  private readonly assetLoader: GlbSceneLoader;
  private readonly keyLight: DirectionalLight;
  private readonly staticVisuals: ManagedVisual[] = [];
  private gridHelper: GridHelper | undefined;
  private readonly entityVisuals = new Map<EntityId, ManagedVisual>();
  private readonly highlightTimers = new Map<EntityId, number>();
  private latestTick: Tick = INITIAL_TICK;

  constructor(level: LevelConfig, assetLoader: GlbSceneLoader = new GLTFAssetLoader()) {
    this.assetLoader = assetLoader;
    this.scene = new Scene();
    this.scene.background = new Color(SCENE_BACKGROUND_HEX);

    this.cameraRig = new FollowCameraRig();
    this.camera = this.cameraRig.camera;

    const hemiLight = new HemisphereLight(0xdbeafe, 0x1e293b, 0.85);
    this.scene.add(hemiLight);

    this.keyLight = new DirectionalLight(0xffffff, 1.4);
    this.keyLight.position.set(10, 18, 12);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(1024, 1024);
    this.keyLight.shadow.camera.near = 1;
    this.keyLight.shadow.camera.far = 60;
    this.scene.add(this.keyLight);

    this.buildLevel(level);
  }

  setLevel(level: LevelConfig): void {
    this.clearLevel();
    this.cameraRig.reset();
    this.buildLevel(level);
  }

  applyFrame(frame: RenderFrame): void {
    this.latestTick = frame.tick;
    this.processEvents(frame.events);
    const seen = new Set<EntityId>();

    for (const entity of frame.entities) {
      seen.add(entity.id);
      let visual = this.entityVisuals.get(entity.id);
      if (visual === undefined) {
        visual = createVisual(entity.visual, this.assetLoader);
        this.entityVisuals.set(entity.id, visual);
        this.scene.add(visual.root);
      }
      visual.root.position.set(entity.position.x, entity.position.y, entity.position.z);
      visual.root.quaternion.set(
        entity.rotation.x,
        entity.rotation.y,
        entity.rotation.z,
        entity.rotation.w,
      );
      this.updateEntityHighlight(entity.id, visual, frame.dtSeconds);
    }

    for (const [id, visual] of this.entityVisuals) {
      if (!seen.has(id)) {
        this.scene.remove(visual.root);
        visual.dispose();
        this.entityVisuals.delete(id);
        this.highlightTimers.delete(id);
      }
    }

    this.cameraRig.update(frame);
    this.updateVisualFrames(frame);
  }

  private updateVisualFrames(frame: RenderFrame): void {
    for (const staticVisual of this.staticVisuals) {
      staticVisual.updateFrame?.(this.camera, undefined, frame.dtSeconds);
    }
    for (const entity of frame.entities) {
      this.entityVisuals
        .get(entity.id)
        ?.updateFrame?.(this.camera, entity.animation, frame.dtSeconds);
    }
  }

  resize(width: number, height: number): void {
    this.cameraRig.resize(width, height);
  }

  inspectScene(telemetry: SceneRenderTelemetry = DEFAULT_TELEMETRY): SceneDiagnostics {
    const entityRoots = new Map<EntityId, Object3D>();
    for (const [id, visual] of this.entityVisuals) {
      entityRoots.set(id, visual.root);
    }
    const staticRoots = this.staticVisuals.map((visual) => visual.root);
    return computeSceneDiagnostics({
      camera: this.camera,
      entityRoots,
      staticRoots,
      tick: this.latestTick,
      telemetry,
    });
  }

  getEntityVisualRoot(id: string): Object3D | undefined {
    for (const [entityId, visual] of this.entityVisuals) {
      if (entityId === id) {
        return visual.root;
      }
    }
    return undefined;
  }

  getEntityVisualEntries(): readonly (readonly [EntityId, Object3D])[] {
    const entries: (readonly [EntityId, Object3D])[] = [];
    for (const [entityId, visual] of this.entityVisuals) {
      entries.push([entityId, visual.root]);
    }
    return entries;
  }

  dispose(): void {
    this.clearLevel();
  }

  private buildLevel(level: LevelConfig): void {
    const shadowBound = level.groundHalfExtent + 4;
    this.keyLight.shadow.camera.left = -shadowBound;
    this.keyLight.shadow.camera.right = shadowBound;
    this.keyLight.shadow.camera.top = shadowBound;
    this.keyLight.shadow.camera.bottom = -shadowBound;
    this.keyLight.shadow.camera.updateProjectionMatrix();

    for (const staticObj of level.staticObjects) {
      const visual = createVisual(staticObj.visual, this.assetLoader);
      visual.root.position.set(staticObj.position.x, staticObj.position.y, staticObj.position.z);
      visual.root.quaternion.set(
        staticObj.rotation.x,
        staticObj.rotation.y,
        staticObj.rotation.z,
        staticObj.rotation.w,
      );
      this.scene.add(visual.root);
      this.staticVisuals.push(visual);
    }

    for (const volume of level.triggerVolumes) {
      const visual = createTriggerVisual(volume);
      if (visual !== undefined) {
        this.scene.add(visual.root);
        this.staticVisuals.push(visual);
      }
    }

    const groundSpan = level.groundHalfExtent * 2;
    const grid = new GridHelper(groundSpan, groundSpan, 0x38bdf8, 0x334155);
    grid.position.y = 0.01;
    this.scene.add(grid);
    this.gridHelper = grid;
  }

  private clearLevel(): void {
    for (const visual of this.entityVisuals.values()) {
      this.scene.remove(visual.root);
      visual.dispose();
    }
    this.entityVisuals.clear();
    this.highlightTimers.clear();
    for (const staticVisual of this.staticVisuals) {
      this.scene.remove(staticVisual.root);
      staticVisual.dispose();
    }
    this.staticVisuals.length = 0;
    if (this.gridHelper !== undefined) {
      this.scene.remove(this.gridHelper);
      this.gridHelper.dispose();
      this.gridHelper = undefined;
    }
  }

  private processEvents(events: readonly SimulationEvent[]): void {
    for (const event of events) {
      if (event.type === "world_reset") {
        this.cameraRig.reset();
        this.highlightTimers.clear();
      } else if (event.type === "jumped" || event.type === "landed") {
        this.highlightTimers.set(event.entityId, EVENT_HIGHLIGHT_SECONDS);
      } else if (event.type === "collided") {
        this.highlightTimers.set(event.entityA, EVENT_HIGHLIGHT_SECONDS);
        this.highlightTimers.set(event.entityB, EVENT_HIGHLIGHT_SECONDS);
      }
    }
  }

  private updateEntityHighlight(id: EntityId, visual: ManagedVisual, dtSeconds: number): void {
    const remaining = this.highlightTimers.get(id) ?? 0;
    const next = Math.max(0, remaining - Math.max(0, dtSeconds));
    if (next > 0) {
      this.highlightTimers.set(id, next);
    } else {
      this.highlightTimers.delete(id);
    }
    if (visual.highlightMaterial !== undefined) {
      const intensity = next > 0 ? (next / EVENT_HIGHLIGHT_SECONDS) * 0.45 : 0;
      visual.highlightMaterial.emissive.setHex(0xffffff);
      visual.highlightMaterial.emissiveIntensity = intensity;
    }
  }
}
