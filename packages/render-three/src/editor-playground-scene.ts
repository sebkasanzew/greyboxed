import type { EntityId, LevelConfig, RenderFrame } from "@greyboxed/contracts";
import {
  Box3,
  Box3Helper,
  type DirectionalLight,
  GridHelper,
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
  createSpawnMarkerGizmo,
  findEntityIdOnAncestors,
  type ManagedGizmo,
  tagObjectEntityId,
} from "./editor-gizmos";
import { createVisual, type ManagedVisual } from "./visual-factory";

export type EditorMode = "edit" | "playtest";

export class EditorPlaygroundScene {
  readonly scene: Scene;
  readonly camera: PerspectiveCamera;
  readonly selectionHelper: Box3Helper;
  readonly spawnMarker: ManagedGizmo["root"];

  private readonly assetLoader: GlbSceneLoader;
  private readonly spawnGizmo: ManagedGizmo;
  private readonly selectionBox = new Box3();
  private readonly raycaster = new Raycaster();
  private readonly ndc = new Vector2();
  private readonly staticVisuals = new Map<string, ManagedVisual>();
  private readonly propPreviewVisuals = new Map<string, ManagedVisual>();
  private readonly playtestVisuals = new Map<EntityId, ManagedVisual>();
  private readonly orbitRig = new OrbitCameraRig();
  private readonly chaseRig = new ChaseCameraRig();
  private readonly keyLight: DirectionalLight;

  private gridHelper: GridHelper;
  private selectedId: string | null = null;
  private currentMode: EditorMode = "edit";

  constructor(level: LevelConfig, assetLoader: GlbSceneLoader = new GLTFAssetLoader()) {
    this.assetLoader = assetLoader;
    const stage = createStageSceneAndCamera(250);
    this.scene = stage.scene;
    this.camera = stage.camera;

    this.keyLight = attachEditorLighting(this.scene);

    this.gridHelper = new GridHelper(24, 24, 0x38bdf8, 0x334155);
    this.gridHelper.position.y = 0.01;
    this.scene.add(this.gridHelper);

    this.spawnGizmo = createSpawnMarkerGizmo();
    this.spawnMarker = this.spawnGizmo.root;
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

  setLevel(level: LevelConfig): void {
    this.clearVisualMap(this.staticVisuals);
    this.clearVisualMap(this.propPreviewVisuals);

    const span = Math.max(2, Math.round(level.groundHalfExtent * 2));
    this.scene.remove(this.gridHelper);
    this.gridHelper.dispose();
    this.gridHelper = new GridHelper(span, span, 0x38bdf8, 0x334155);
    this.gridHelper.position.y = 0.01;
    this.scene.add(this.gridHelper);

    const bound = level.groundHalfExtent + 4;
    this.keyLight.shadow.camera.left = -bound;
    this.keyLight.shadow.camera.right = bound;
    this.keyLight.shadow.camera.top = bound;
    this.keyLight.shadow.camera.bottom = -bound;

    for (const staticObj of level.staticObjects) {
      this.mountEditVisual(staticObj, this.staticVisuals, true);
    }
    for (const prop of level.props) {
      this.mountEditVisual(prop, this.propPreviewVisuals, this.currentMode === "edit");
    }

    this.spawnMarker.position.set(level.playerSpawn.x, 0, level.playerSpawn.z);
    this.spawnMarker.visible = this.currentMode === "edit";
    this.updateSelectionHelper();
  }

  setMode(nextMode: EditorMode): void {
    if (this.currentMode === nextMode) {
      return;
    }
    this.currentMode = nextMode;
    const isEdit = nextMode === "edit";
    for (const visual of this.propPreviewVisuals.values()) {
      visual.root.visible = isEdit;
    }
    this.spawnMarker.visible = isEdit;
    if (isEdit) {
      this.clearVisualMap(this.playtestVisuals);
      this.chaseRig.reset();
      this.orbitRig.apply(this.camera);
      this.updateSelectionHelper();
    } else {
      this.selectionHelper.visible = false;
    }
  }

  setSelectedId(id: string | null): void {
    this.selectedId = id;
    this.updateSelectionHelper();
  }

  orbit(deltaYaw: number, deltaPitch: number): void {
    if (this.currentMode !== "edit") {
      return;
    }
    this.orbitRig.orbit(deltaYaw, deltaPitch);
    this.orbitRig.apply(this.camera);
  }

  zoom(deltaDistance: number): void {
    if (this.currentMode !== "edit") {
      return;
    }
    this.orbitRig.zoom(deltaDistance);
    this.orbitRig.apply(this.camera);
  }

  resetCamera(): void {
    this.orbitRig.reset();
    this.orbitRig.apply(this.camera);
  }

  pickObjectAtNdc(ndcX: number, ndcY: number): string | null {
    this.scene.updateMatrixWorld(true);
    this.camera.updateMatrixWorld(true);
    this.ndc.set(ndcX, ndcY);
    this.raycaster.setFromCamera(this.ndc, this.camera);
    const candidates = [
      ...Array.from(this.propPreviewVisuals.values(), (entry) => entry.root),
      ...Array.from(this.staticVisuals.values(), (entry) => entry.root),
    ];
    for (const hit of this.raycaster.intersectObjects(candidates, true)) {
      const entityId = findEntityIdOnAncestors(hit.object);
      if (entityId !== null) {
        return entityId;
      }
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
    this.clearVisualMap(this.staticVisuals);
    this.clearVisualMap(this.propPreviewVisuals);
    this.clearVisualMap(this.playtestVisuals);
    this.scene.remove(this.gridHelper);
    this.gridHelper.dispose();
    this.scene.remove(this.spawnMarker);
    this.spawnGizmo.dispose();
    this.scene.remove(this.selectionHelper);
    this.selectionHelper.dispose();
  }

  private updateSelectionHelper(): void {
    if (this.currentMode !== "edit" || this.selectedId === null) {
      this.selectionHelper.visible = false;
      return;
    }
    const target =
      this.propPreviewVisuals.get(this.selectedId) ?? this.staticVisuals.get(this.selectedId);
    if (target === undefined) {
      this.selectionHelper.visible = false;
      return;
    }
    this.scene.updateMatrixWorld(true);
    this.selectionBox.setFromObject(target.root);
    this.selectionHelper.visible = !this.selectionBox.isEmpty();
  }

  private mountEditVisual(
    spec: LevelConfig["staticObjects"][number] | LevelConfig["props"][number],
    targetMap: Map<string, ManagedVisual>,
    visible: boolean,
  ): void {
    const visual = createVisual(spec.visual, this.assetLoader);
    const rotation = "rotation" in spec ? spec.rotation : undefined;
    applyObjectTransform(visual.root, spec.position, rotation);
    visual.root.visible = visible;
    tagObjectEntityId(visual.root, spec.id);
    this.scene.add(visual.root);
    targetMap.set(spec.id, visual);
  }

  private clearVisualMap(map: Map<string, ManagedVisual>): void {
    for (const visual of map.values()) {
      this.scene.remove(visual.root);
      visual.dispose();
    }
    map.clear();
  }
}
