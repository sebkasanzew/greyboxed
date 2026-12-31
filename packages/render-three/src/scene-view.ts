import {
  type EntityId,
  INITIAL_TICK,
  type LevelConfig,
  type RenderFrame,
  type SceneDiagnostics,
  type SimulationEvent,
  selectPrimaryPlayer,
  type Tick,
} from "@greyboxed/contracts";
import {
  Color,
  DirectionalLight,
  GridHelper,
  HemisphereLight,
  type Object3D,
  PerspectiveCamera,
  Scene,
  Vector3,
} from "three";
import { GLTFAssetLoader, type GlbSceneLoader } from "./asset-loader";
import {
  computeSceneDiagnostics,
  SCENE_BACKGROUND_HEX,
  type SceneRenderTelemetry,
} from "./scene-diagnostics";
import { createVisual, type ManagedVisual } from "./visual-factory";

const DEFAULT_TELEMETRY: SceneRenderTelemetry = {
  backend: "three",
  drawCalls: 0,
  triangles: 0,
  framebuffer: null,
};

const CAMERA_DISTANCE = 10;
const CAMERA_BASE_HEIGHT = 6.5;
const CAMERA_PITCH_HEIGHT_SCALE = 3;
const CAMERA_LOOK_OFFSET = new Vector3(0, 0.5, 0);
const CAMERA_DAMPING_RATE = 9;
const EVENT_HIGHLIGHT_SECONDS = 0.16;

export class ThreeSceneView {
  readonly scene: Scene;
  readonly camera: PerspectiveCamera;
  private readonly assetLoader: GlbSceneLoader;
  private readonly keyLight: DirectionalLight;
  private readonly staticVisuals: ManagedVisual[] = [];
  private gridHelper: GridHelper | undefined;
  private readonly entityVisuals = new Map<EntityId, ManagedVisual>();
  private readonly highlightTimers = new Map<EntityId, number>();
  private readonly desiredCameraPos = new Vector3();
  private readonly lookTarget = new Vector3();
  private cameraInitialized = false;
  private latestTick: Tick = INITIAL_TICK;

  constructor(level: LevelConfig, assetLoader: GlbSceneLoader = new GLTFAssetLoader()) {
    this.assetLoader = assetLoader;
    this.scene = new Scene();
    this.scene.background = new Color(SCENE_BACKGROUND_HEX);

    this.camera = new PerspectiveCamera(55, 16 / 9, 0.1, 200);
    this.camera.position.set(0, CAMERA_BASE_HEIGHT, CAMERA_DISTANCE);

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
    this.cameraInitialized = false;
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

    this.updateCamera(frame);
    this.updateVisualFrames(frame);
  }

  private updateCamera(frame: RenderFrame): void {
    const player = selectPrimaryPlayer(frame.entities);
    if (player === undefined) {
      return;
    }
    const yaw = player.state.lookYaw;
    const pitch = player.state.lookPitch;
    this.desiredCameraPos.set(
      player.position.x + Math.sin(yaw) * CAMERA_DISTANCE,
      player.position.y + CAMERA_BASE_HEIGHT - Math.sin(pitch) * CAMERA_PITCH_HEIGHT_SCALE,
      player.position.z + Math.cos(yaw) * CAMERA_DISTANCE,
    );

    const smoothing =
      !this.cameraInitialized || frame.dtSeconds <= 0
        ? 1
        : 1 - Math.exp(-CAMERA_DAMPING_RATE * frame.dtSeconds);
    this.camera.position.lerp(this.desiredCameraPos, smoothing);
    this.cameraInitialized = true;

    this.lookTarget.set(
      player.position.x + CAMERA_LOOK_OFFSET.x,
      player.position.y + CAMERA_LOOK_OFFSET.y,
      player.position.z + CAMERA_LOOK_OFFSET.z,
    );
    this.camera.lookAt(this.lookTarget);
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
    if (width <= 0 || height <= 0) {
      return;
    }
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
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
        this.cameraInitialized = false;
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
