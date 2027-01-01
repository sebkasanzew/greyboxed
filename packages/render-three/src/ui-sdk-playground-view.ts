import {
  type EntityId,
  type LevelConfig,
  type RenderBackendPreference,
  type RenderFrame,
  selectPrimaryPlayer,
} from "@greyboxed/contracts";
import { Box3, BoxHelper, type Object3D, Raycaster, Vector2, Vector3 } from "three";
import { createRenderer } from "./renderer";
import { ThreeSceneView } from "./scene-view";
import { createBoundViewLifecycle } from "./three-view";

export type CameraPreset = "follow" | "top-down" | "close";

export interface ProjectedEntityPoint {
  readonly x: number;
  readonly y: number;
  readonly visible: boolean;
}

export interface UiSdkPlaygroundViewOptions {
  readonly canvas: HTMLCanvasElement;
  readonly level: LevelConfig;
  readonly backend: RenderBackendPreference;
}

export interface UiSdkPlaygroundView {
  readonly backend: string;
  applyFrame(frame: RenderFrame): void;
  resize(width: number, height: number): void;
  setCameraPreset(preset: CameraPreset): void;
  pickEntityAtNdc(ndcX: number, ndcY: number): EntityId | null;
  projectEntityToScreen(id: string, width: number, height: number): ProjectedEntityPoint | null;
  setSelectedEntity(id: string | null): void;
  dispose(): void;
}

const SELECTION_HIGHLIGHT_HEX = 0x38bdf8;
const BADGE_HEAD_MARGIN = 0.35;
const NDC_VISIBLE_MARGIN = 1.05;
const TOP_DOWN_POSITION = new Vector3(0, 20, 4.5);
const TOP_DOWN_TARGET = new Vector3(0, 0, -2);
const CLOSE_OFFSET = new Vector3(3.2, 2.3, 4.2);

function isDescendantOf(candidate: Object3D, ancestor: Object3D): boolean {
  let cursor: Object3D | null = candidate;
  while (cursor !== null) {
    if (cursor === ancestor) {
      return true;
    }
    cursor = cursor.parent;
  }
  return false;
}

function isProjectedPointVisible(point: Vector3): boolean {
  return (
    Math.abs(point.z) <= 1 &&
    Math.abs(point.x) <= NDC_VISIBLE_MARGIN &&
    Math.abs(point.y) <= NDC_VISIBLE_MARGIN
  );
}

export class PlaygroundSceneInspector {
  private readonly sceneView: ThreeSceneView;
  private readonly raycaster = new Raycaster();
  private readonly ndcPointer = new Vector2();
  private readonly worldPoint = new Vector3();
  private readonly bounds = new Box3();
  private readonly closeTarget = new Vector3();
  private readonly closePosition = new Vector3();
  private cameraPreset: CameraPreset = "follow";
  private selectedEntityId: string | null = null;
  private selectionHelper: BoxHelper | null = null;

  constructor(sceneView: ThreeSceneView) {
    this.sceneView = sceneView;
  }

  setCameraPreset(preset: CameraPreset): void {
    this.cameraPreset = preset;
    this.applyCameraOverride();
  }

  setSelectedEntity(id: string | null): void {
    this.selectedEntityId = id;
    this.syncSelectionHelper();
  }

  applyFrame(frame: RenderFrame): void {
    this.sceneView.applyFrame(frame);
    const focus = this.resolveCloseTarget(frame);
    if (focus !== null) {
      this.closeTarget.copy(focus);
    }
    this.applyCameraOverride();
    this.syncSelectionHelper();
  }

  pickEntityAtNdc(ndcX: number, ndcY: number): EntityId | null {
    const entries = this.sceneView.getEntityVisualEntries();
    if (entries.length === 0) {
      return null;
    }
    this.sceneView.camera.updateMatrixWorld();
    this.ndcPointer.set(ndcX, ndcY);
    this.raycaster.setFromCamera(this.ndcPointer, this.sceneView.camera);
    const hits = this.raycaster.intersectObjects(
      entries.map(([, root]) => root),
      true,
    );
    for (const hit of hits) {
      const owner = entries.find(([, root]) => isDescendantOf(hit.object, root));
      if (owner !== undefined) {
        return owner[0];
      }
    }
    return null;
  }

  projectEntityToScreen(id: string, width: number, height: number): ProjectedEntityPoint | null {
    const root = width > 0 && height > 0 ? this.sceneView.getEntityVisualRoot(id) : undefined;
    if (root === undefined) {
      return null;
    }
    this.sceneView.camera.updateMatrixWorld();
    root.updateMatrixWorld(true);
    this.computeBadgeAnchor(root);
    this.worldPoint.project(this.sceneView.camera);
    return {
      x: (this.worldPoint.x * 0.5 + 0.5) * width,
      y: (-this.worldPoint.y * 0.5 + 0.5) * height,
      visible: isProjectedPointVisible(this.worldPoint),
    };
  }

  dispose(): void {
    this.clearSelectionHelper();
  }

  private computeBadgeAnchor(root: Object3D): void {
    this.bounds.setFromObject(root);
    if (this.bounds.isEmpty()) {
      root.getWorldPosition(this.worldPoint);
      this.worldPoint.y += 1;
      return;
    }
    this.bounds.getCenter(this.worldPoint);
    this.worldPoint.y = this.bounds.max.y + BADGE_HEAD_MARGIN;
  }

  private resolveCloseTarget(frame: RenderFrame): Vector3 | null {
    const target =
      this.selectedEntityId === null
        ? selectPrimaryPlayer(frame.entities)
        : (frame.entities.find((entity) => entity.id === this.selectedEntityId) ??
          selectPrimaryPlayer(frame.entities));
    return target === undefined
      ? null
      : this.closeTarget.set(target.position.x, target.position.y, target.position.z);
  }

  private applyCameraOverride(): void {
    if (this.cameraPreset === "top-down") {
      this.sceneView.camera.position.copy(TOP_DOWN_POSITION);
      this.sceneView.camera.lookAt(TOP_DOWN_TARGET);
      this.sceneView.camera.updateMatrixWorld();
      return;
    }
    if (this.cameraPreset === "close") {
      this.closePosition.copy(this.closeTarget).add(CLOSE_OFFSET);
      this.sceneView.camera.position.copy(this.closePosition);
      this.sceneView.camera.lookAt(this.closeTarget);
      this.sceneView.camera.updateMatrixWorld();
    }
  }

  private syncSelectionHelper(): void {
    const root =
      this.selectedEntityId === null
        ? undefined
        : this.sceneView.getEntityVisualRoot(this.selectedEntityId);
    if (root === undefined) {
      this.clearSelectionHelper();
      return;
    }
    if (this.selectionHelper === null) {
      this.selectionHelper = new BoxHelper(root, SELECTION_HIGHLIGHT_HEX);
      this.sceneView.scene.add(this.selectionHelper);
    } else {
      this.selectionHelper.setFromObject(root);
    }
    this.selectionHelper.visible = true;
  }

  private clearSelectionHelper(): void {
    if (this.selectionHelper !== null) {
      this.sceneView.scene.remove(this.selectionHelper);
      this.selectionHelper.dispose();
      this.selectionHelper = null;
    }
  }
}

export async function createUiSdkPlaygroundView(
  options: UiSdkPlaygroundViewOptions,
): Promise<UiSdkPlaygroundView> {
  const renderer = await createRenderer(options.canvas, options.backend);
  const sceneView = new ThreeSceneView(options.level);
  const lifecycle = createBoundViewLifecycle(renderer, sceneView);
  const inspector = new PlaygroundSceneInspector(sceneView);

  return {
    backend: renderer.backend,
    applyFrame(frame: RenderFrame): void {
      inspector.applyFrame(frame);
      lifecycle.render();
    },
    resize: (width, height) => lifecycle.resize(width, height),
    setCameraPreset(preset: CameraPreset): void {
      inspector.setCameraPreset(preset);
      lifecycle.render();
    },
    pickEntityAtNdc: (ndcX, ndcY) => inspector.pickEntityAtNdc(ndcX, ndcY),
    projectEntityToScreen: (id, width, height) =>
      inspector.projectEntityToScreen(id, width, height),
    setSelectedEntity(id: string | null): void {
      inspector.setSelectedEntity(id);
      lifecycle.render();
    },
    dispose(): void {
      inspector.dispose();
      lifecycle.dispose();
    },
  };
}
