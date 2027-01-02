import type { LevelConfig } from "@greyboxed/contracts";
import {
  Box3,
  Box3Helper,
  type GridHelper,
  type Object3D,
  PerspectiveCamera,
  Raycaster,
  type Scene,
  Vector2,
} from "three";
import type { GlbSceneLoader } from "./asset-loader";
import { OrbitCameraRig } from "./camera-rigs";
import {
  clearPreviewVisualMaps,
  createSpawnMarkerGizmo,
  findEntityIdOnAncestors,
  focusOrbitRigOnObject,
  type ManagedGizmo,
  mountLevelPreviewVisuals,
  type PreviewVisualMaps,
  resolveSelectedPreviewObject,
  setMapVisibility,
  tagObjectEntityId,
} from "./editor-gizmos";
import type { ManagedVisual } from "./visual-factory";

export type ViewMode = "playtest" | "inspect";
export type InspectCameraPreset = "orbit" | "top-down" | "focus";

export interface DebugOverlays {
  readonly grid: boolean;
  readonly spawn: boolean;
  readonly triggers: boolean;
}

/** Interactive scene inspection stage with orbit rig, selection bounds, and debug overlays. */
export class InspectStage {
  readonly selectionHelper: Box3Helper;
  readonly spawnMarker: ManagedGizmo["root"];
  readonly maps: PreviewVisualMaps;
  readonly triggerRoots: Object3D[] = [];

  private readonly scene: Scene;
  private readonly assetLoader: GlbSceneLoader;
  private readonly spawnGizmo: ManagedGizmo;
  private readonly selectionBox = new Box3();
  private readonly raycaster = new Raycaster();
  private readonly ndc = new Vector2();
  private readonly orbitRig: OrbitCameraRig;
  private domElement: HTMLElement | null = null;
  private gridHelper: GridHelper | null = null;
  private groundHalfExtent = 12;
  private selectedId: string | null = null;
  private overlays: DebugOverlays = { grid: true, spawn: true, triggers: true };
  private currentMode: ViewMode = "playtest";

  constructor(scene: Scene, assetLoader: GlbSceneLoader, camera?: PerspectiveCamera) {
    this.scene = scene;
    this.assetLoader = assetLoader;
    this.orbitRig = new OrbitCameraRig(camera ?? new PerspectiveCamera());
    this.maps = {
      staticVisuals: new Map<string, ManagedVisual>(),
      triggerVisuals: new Map<string, ManagedVisual>(),
      platformVisuals: new Map<string, ManagedVisual>(),
      propPreviewVisuals: new Map<string, ManagedVisual>(),
      triggerRoots: this.triggerRoots,
    };

    this.spawnGizmo = createSpawnMarkerGizmo();
    this.spawnMarker = this.spawnGizmo.root;
    this.spawnMarker.visible = false;
    tagObjectEntityId(this.spawnMarker, "SPAWN_PLAYER");

    this.selectionHelper = new Box3Helper(this.selectionBox, 0xfacc15);
    this.selectionHelper.visible = false;
  }

  get mode(): ViewMode {
    return this.currentMode;
  }

  get gridVisible(): boolean {
    return this.gridHelper?.visible ?? false;
  }

  setLevel(level: LevelConfig, gridHelper: GridHelper): void {
    this.gridHelper = gridHelper;
    this.groundHalfExtent = level.groundHalfExtent;
    mountLevelPreviewVisuals(this.scene, level, this.assetLoader, this.maps);
    this.spawnMarker.position.set(level.playerSpawn.x, 0, level.playerSpawn.z);
    this.syncGizmoAttachments();
    this.applyVisibility();
    this.updateSelectionHelper();
  }

  attachControls(domElement: HTMLElement): void {
    this.domElement = domElement;
    if (this.currentMode === "inspect") {
      this.orbitRig.attach(domElement);
    }
  }

  setViewMode(mode: ViewMode, camera: PerspectiveCamera): void {
    this.currentMode = mode;
    if (mode === "inspect") {
      this.orbitRig.apply(camera);
      if (this.domElement !== null) {
        this.orbitRig.attach(this.domElement);
      }
    } else {
      this.orbitRig.detach();
    }
    this.syncGizmoAttachments();
    this.applyVisibility();
    this.updateSelectionHelper();
  }

  setDebugOverlays(next: Partial<DebugOverlays>): void {
    this.overlays = { ...this.overlays, ...next };
    this.applyVisibility();
    this.updateSelectionHelper();
  }

  setSelectedId(id: string | null): void {
    this.selectedId = id;
    this.updateSelectionHelper();
  }

  orbit(deltaYaw: number, deltaPitch: number, camera: PerspectiveCamera): void {
    if (this.currentMode !== "inspect") return;
    this.orbitRig.orbit(deltaYaw, deltaPitch);
    this.orbitRig.apply(camera);
  }

  zoom(deltaDistance: number, camera: PerspectiveCamera): void {
    if (this.currentMode !== "inspect") return;
    this.orbitRig.zoom(deltaDistance);
    this.orbitRig.apply(camera);
  }

  setCameraPreset(preset: InspectCameraPreset, camera: PerspectiveCamera): void {
    if (this.currentMode !== "inspect") return;
    if (preset === "orbit") {
      this.orbitRig.reset();
    } else if (preset === "top-down") {
      this.orbitRig.setTopDown(Math.max(12, this.groundHalfExtent * 2.1));
    } else {
      focusOrbitRigOnObject(this.scene, this.orbitRig, this.getSelectedObject());
    }
    this.orbitRig.apply(camera);
  }

  applyOrbitCamera(camera: PerspectiveCamera, dtSeconds?: number): boolean {
    return this.currentMode === "inspect" ? this.orbitRig.apply(camera, dtSeconds) : false;
  }

  pickObjectAtNdc(ndcX: number, ndcY: number, camera: PerspectiveCamera): string | null {
    this.scene.updateMatrixWorld(true);
    camera.updateMatrixWorld(true);
    this.ndc.set(ndcX, ndcY);
    this.raycaster.setFromCamera(this.ndc, camera);
    const candidates: Object3D[] = [
      ...(this.spawnMarker.visible ? [this.spawnMarker] : []),
      ...Array.from(this.maps.propPreviewVisuals.values(), (entry) => entry.root),
      ...Array.from(this.maps.platformVisuals.values(), (entry) => entry.root),
      ...(this.currentMode === "inspect" && this.overlays.triggers ? this.triggerRoots : []),
      ...Array.from(this.maps.staticVisuals.values(), (entry) => entry.root),
    ];
    for (const hit of this.raycaster.intersectObjects(candidates, true)) {
      const entityId = findEntityIdOnAncestors(hit.object);
      if (entityId !== null) return entityId;
    }
    return null;
  }

  clearLevel(): void {
    clearPreviewVisualMaps(this.scene, this.maps);
    this.gridHelper = null;
    this.selectionHelper.visible = false;
  }

  dispose(): void {
    this.domElement = null;
    this.orbitRig.dispose();
    this.clearLevel();
    this.scene.remove(this.spawnMarker);
    this.spawnGizmo.dispose();
    this.scene.remove(this.selectionHelper);
    this.selectionHelper.dispose();
  }

  private syncGizmoAttachments(): void {
    if (this.currentMode === "inspect") {
      this.scene.add(this.spawnMarker);
      this.scene.add(this.selectionHelper);
      for (const visual of this.maps.propPreviewVisuals.values()) this.scene.add(visual.root);
      for (const visual of this.maps.platformVisuals.values()) this.scene.add(visual.root);
    } else {
      this.scene.remove(this.spawnMarker);
      this.scene.remove(this.selectionHelper);
      for (const visual of this.maps.propPreviewVisuals.values()) this.scene.remove(visual.root);
      for (const visual of this.maps.platformVisuals.values()) this.scene.remove(visual.root);
    }
  }

  private applyVisibility(): void {
    const isInspect = this.currentMode === "inspect";
    if (this.gridHelper !== null) {
      this.gridHelper.visible = isInspect && this.overlays.grid;
    }
    this.spawnMarker.visible = isInspect && this.overlays.spawn;
    setMapVisibility(this.maps.propPreviewVisuals, isInspect);
    setMapVisibility(this.maps.platformVisuals, isInspect);
    setMapVisibility(this.maps.triggerVisuals, isInspect && this.overlays.triggers);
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
