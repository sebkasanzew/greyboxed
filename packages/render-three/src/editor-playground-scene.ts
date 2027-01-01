import type { EntityId, LevelConfig, RenderFrame } from "@greyboxed/contracts";
import {
  Box3,
  Box3Helper,
  type DirectionalLight,
  type GridHelper,
  type Object3D,
  type PerspectiveCamera,
  Raycaster,
  type Scene,
  Vector2,
} from "three";
import { GLTFAssetLoader, type GlbSceneLoader } from "./asset-loader";
import {
  ChaseCameraRig,
  createStageSceneAndCamera,
  OrbitCameraRig,
  resizePerspectiveCamera,
} from "./camera-rigs";
import {
  applyObjectTransform,
  attachEditorLighting,
  clearPreviewVisualMaps,
  clearSceneVisualMap,
  createSpawnMarkerGizmo,
  findEntityIdOnAncestors,
  focusOrbitRigOnObject,
  type ManagedGizmo,
  mountLevelPreviewVisuals,
  type PreviewVisualMaps,
  rebuildLevelGrid,
  resolveSelectedPreviewObject,
  setMapVisibility,
  tagObjectEntityId,
} from "./editor-gizmos";
import { createVisual, type ManagedVisual } from "./visual-factory";

export type EditorMode = "inspect" | "playtest";
export type EditorCameraPreset = "orbit" | "top-down" | "focus";

export interface EditorDebugOverlays {
  readonly grid: boolean;
  readonly spawn: boolean;
  readonly triggers: boolean;
}

export class EditorPlaygroundScene {
  readonly scene: Scene;
  readonly camera: PerspectiveCamera;
  readonly selectionHelper: Box3Helper;
  readonly spawnMarker: ManagedGizmo["root"];
  readonly triggerRoots: Object3D[] = [];

  private readonly assetLoader: GlbSceneLoader;
  private readonly spawnGizmo: ManagedGizmo;
  private readonly selectionBox = new Box3();
  private readonly raycaster = new Raycaster();
  private readonly ndc = new Vector2();
  private readonly maps: PreviewVisualMaps;
  private readonly playtestVisuals = new Map<EntityId, ManagedVisual>();
  private readonly orbitRig = new OrbitCameraRig();
  private readonly chaseRig = new ChaseCameraRig();
  private readonly keyLight: DirectionalLight;

  private gridHelper: GridHelper | null = null;
  private groundHalfExtent = 12;
  private selectedId: string | null = null;
  private currentMode: EditorMode = "inspect";
  private overlays: EditorDebugOverlays = { grid: true, spawn: true, triggers: true };

  constructor(level: LevelConfig, assetLoader: GlbSceneLoader = new GLTFAssetLoader()) {
    this.assetLoader = assetLoader;
    const stage = createStageSceneAndCamera(250);
    this.scene = stage.scene;
    this.camera = stage.camera;
    this.keyLight = attachEditorLighting(this.scene);
    this.maps = {
      staticVisuals: new Map(),
      triggerVisuals: new Map(),
      platformVisuals: new Map(),
      propPreviewVisuals: new Map(),
      triggerRoots: this.triggerRoots,
    };

    this.spawnGizmo = createSpawnMarkerGizmo();
    this.spawnMarker = this.spawnGizmo.root;
    tagObjectEntityId(this.spawnMarker, "SPAWN_PLAYER");
    this.scene.add(this.spawnMarker);

    this.selectionHelper = new Box3Helper(this.selectionBox, 0xfacc15);
    this.selectionHelper.visible = false;
    this.scene.add(this.selectionHelper);

    this.setLevel(level);
    this.orbitRig.apply(this.camera);
  }

  get mode(): EditorMode {
    return this.currentMode;
  }

  get gridVisible(): boolean {
    return this.gridHelper?.visible ?? false;
  }

  setLevel(level: LevelConfig): void {
    this.groundHalfExtent = level.groundHalfExtent;
    this.gridHelper = rebuildLevelGrid(
      this.scene,
      this.gridHelper,
      level.groundHalfExtent,
      this.keyLight,
    );
    mountLevelPreviewVisuals(this.scene, level, this.assetLoader, this.maps);
    this.spawnMarker.position.set(level.playerSpawn.x, 0, level.playerSpawn.z);
    this.applyVisibility();
    this.updateSelectionHelper();
  }

  setMode(nextMode: EditorMode): void {
    if (this.currentMode === nextMode) return;
    this.currentMode = nextMode;
    if (nextMode === "inspect") {
      clearSceneVisualMap(this.scene, this.playtestVisuals);
      this.chaseRig.reset();
      this.orbitRig.apply(this.camera);
    }
    this.applyVisibility();
    this.updateSelectionHelper();
  }

  setDebugOverlays(next: Partial<EditorDebugOverlays>): void {
    this.overlays = { ...this.overlays, ...next };
    this.applyVisibility();
    this.updateSelectionHelper();
  }

  setSelectedId(id: string | null): void {
    this.selectedId = id;
    this.updateSelectionHelper();
  }

  orbit(deltaYaw: number, deltaPitch: number): void {
    if (this.currentMode !== "inspect") return;
    this.orbitRig.orbit(deltaYaw, deltaPitch);
    this.orbitRig.apply(this.camera);
  }

  zoom(deltaDistance: number): void {
    if (this.currentMode !== "inspect") return;
    this.orbitRig.zoom(deltaDistance);
    this.orbitRig.apply(this.camera);
  }

  setCameraPreset(preset: EditorCameraPreset): void {
    if (this.currentMode !== "inspect") return;
    if (preset === "orbit") this.orbitRig.reset();
    else if (preset === "top-down") {
      this.orbitRig.setTopDown(Math.max(12, this.groundHalfExtent * 2.1));
    } else focusOrbitRigOnObject(this.scene, this.orbitRig, this.getSelectedObject());
    this.orbitRig.apply(this.camera);
  }

  resetCamera(): void {
    this.setCameraPreset("orbit");
  }

  pickObjectAtNdc(ndcX: number, ndcY: number): string | null {
    this.scene.updateMatrixWorld(true);
    this.camera.updateMatrixWorld(true);
    this.ndc.set(ndcX, ndcY);
    this.raycaster.setFromCamera(this.ndc, this.camera);
    const candidates: Object3D[] = [
      ...(this.spawnMarker.visible ? [this.spawnMarker] : []),
      ...Array.from(this.maps.propPreviewVisuals.values(), (entry) => entry.root),
      ...Array.from(this.maps.platformVisuals.values(), (entry) => entry.root),
      ...(this.overlays.triggers ? this.triggerRoots : []),
      ...Array.from(this.maps.staticVisuals.values(), (entry) => entry.root),
    ];
    for (const hit of this.raycaster.intersectObjects(candidates, true)) {
      const entityId = findEntityIdOnAncestors(hit.object);
      if (entityId !== null) return entityId;
    }
    return null;
  }

  applyPlaytestFrame(frame: RenderFrame): void {
    const seen = new Set<EntityId>();
    for (const entity of frame.entities) {
      seen.add(entity.id);
      let visual = this.playtestVisuals.get(entity.id);
      if (visual === undefined) {
        visual = createVisual(entity.visual, this.assetLoader);
        this.playtestVisuals.set(entity.id, visual);
        this.scene.add(visual.root);
      }
      applyObjectTransform(visual.root, entity.position, entity.rotation);
    }
    for (const [id, visual] of this.playtestVisuals) {
      if (!seen.has(id)) {
        this.scene.remove(visual.root);
        visual.dispose();
        this.playtestVisuals.delete(id);
      }
    }
    this.chaseRig.update(this.camera, frame);
  }

  resize(width: number, height: number): void {
    resizePerspectiveCamera(this.camera, width, height);
  }

  dispose(): void {
    clearPreviewVisualMaps(this.scene, this.maps);
    clearSceneVisualMap(this.scene, this.playtestVisuals);
    if (this.gridHelper !== null) {
      this.scene.remove(this.gridHelper);
      this.gridHelper.dispose();
    }
    this.scene.remove(this.spawnMarker);
    this.spawnGizmo.dispose();
    this.scene.remove(this.selectionHelper);
    this.selectionHelper.dispose();
  }

  private applyVisibility(): void {
    const isInspect = this.currentMode === "inspect";
    if (this.gridHelper !== null) this.gridHelper.visible = this.overlays.grid;
    this.spawnMarker.visible = isInspect && this.overlays.spawn;
    setMapVisibility(this.maps.propPreviewVisuals, isInspect);
    setMapVisibility(this.maps.platformVisuals, isInspect);
    setMapVisibility(this.maps.triggerVisuals, this.overlays.triggers);
  }

  private getSelectedObject(): Object3D | undefined {
    return resolveSelectedPreviewObject(this.maps, this.spawnMarker, this.selectedId);
  }

  private updateSelectionHelper(): void {
    const target = this.currentMode === "inspect" ? this.getSelectedObject() : undefined;
    if (target === undefined || !target.visible) {
      this.selectionHelper.visible = false;
      return;
    }
    this.scene.updateMatrixWorld(true);
    this.selectionBox.setFromObject(target);
    this.selectionHelper.visible = !this.selectionBox.isEmpty();
  }
}
