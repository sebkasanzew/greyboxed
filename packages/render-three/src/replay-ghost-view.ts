import {
  type EntityId,
  type LevelConfig,
  type RenderBackendPreference,
  type SimulationSnapshot,
  selectPrimaryPlayer,
  type Vec3Meters,
  type VisualSpec,
} from "@greyboxed/contracts";
import {
  BoxGeometry,
  BufferGeometry,
  type GridHelper,
  Line,
  LineBasicMaterial,
  Mesh,
  MeshBasicMaterial,
  type PerspectiveCamera,
  type Scene,
  Vector3,
} from "three";
import { GLTFAssetLoader, type GlbSceneLoader } from "./asset-loader";
import { createRenderer, type GameRenderer, resizePerspectiveCamera } from "./renderer";
import { createBaseLevelScene, disposeManagedVisuals, syncEntityVisuals } from "./scene-setup";
import { buildPrimitiveGeometry, createVisual, type ManagedVisual } from "./visual-factory";

const PRIMARY_LINE_HEX = 0x22d3ee;
const GHOST_HEX = 0xe879f9;
const DIVERGENCE_LINE_HEX = 0xf43f5e;
const CAMERA_DISTANCE = 13;
const CAMERA_HEIGHT = 8;

export interface ReplayGhostFrame {
  readonly primary: SimulationSnapshot;
  readonly ghost?: SimulationSnapshot;
  readonly orbitYaw?: number;
  readonly orbitPitch?: number;
}

export interface ReplayGhostViewOptions {
  readonly canvas: HTMLCanvasElement;
  readonly level: LevelConfig;
  readonly backend: RenderBackendPreference;
}

export interface ReplayGhostViewHandle {
  readonly backend: string;
  setTrajectories(primaryPoints: readonly Vec3Meters[], ghostPoints: readonly Vec3Meters[]): void;
  applyReplayFrame(frame: ReplayGhostFrame): void;
  resize(width: number, height: number): void;
  dispose(): void;
}

function createGhostVisual(spec: VisualSpec, colorHex: number): ManagedVisual {
  const geometry =
    spec.shape === "glb"
      ? new BoxGeometry(spec.scale.x, spec.scale.y, spec.scale.z)
      : buildPrimitiveGeometry(spec);
  const material = new MeshBasicMaterial({
    color: colorHex,
    wireframe: true,
    transparent: true,
    opacity: 0.72,
  });
  return {
    root: new Mesh(geometry, material),
    dispose(): void {
      geometry.dispose();
      material.dispose();
    },
  };
}

function createTrajectoryLine(colorHex: number, opacity: number): Line {
  const line = new Line(
    new BufferGeometry(),
    new LineBasicMaterial({ color: colorHex, transparent: true, opacity }),
  );
  line.visible = false;
  return line;
}

function updateLinePoints(line: Line, points: readonly Vec3Meters[]): void {
  line.geometry.dispose();
  line.geometry = new BufferGeometry().setFromPoints(points.map((p) => new Vector3(p.x, p.y, p.z)));
  line.visible = points.length >= 2;
}

/** Three.js scene comparing primary and ghost replay snapshots with trajectory lines. */
export class ReplayGhostScene {
  readonly scene: Scene;
  readonly camera: PerspectiveCamera;
  readonly primaryLine: Line;
  readonly ghostLine: Line;
  readonly divergenceLine: Line;
  private readonly assetLoader: GlbSceneLoader;
  private readonly staticVisuals: ManagedVisual[];
  private readonly gridHelper: GridHelper;
  private readonly primaryVisuals = new Map<EntityId, ManagedVisual>();
  private readonly ghostVisuals = new Map<EntityId, ManagedVisual>();
  private readonly lookTarget = new Vector3();

  constructor(level: LevelConfig, assetLoader: GlbSceneLoader = new GLTFAssetLoader()) {
    this.assetLoader = assetLoader;
    const base = createBaseLevelScene(level, assetLoader, CAMERA_DISTANCE, CAMERA_HEIGHT);
    this.scene = base.scene;
    this.camera = base.camera;
    this.staticVisuals = base.staticVisuals;
    this.gridHelper = base.gridHelper;
    this.primaryLine = createTrajectoryLine(PRIMARY_LINE_HEX, 0.9);
    this.ghostLine = createTrajectoryLine(GHOST_HEX, 0.9);
    this.divergenceLine = createTrajectoryLine(DIVERGENCE_LINE_HEX, 1);
    this.scene.add(this.primaryLine, this.ghostLine, this.divergenceLine);
  }

  get primaryEntityCount(): number {
    return this.primaryVisuals.size;
  }

  get ghostEntityCount(): number {
    return this.ghostVisuals.size;
  }

  setTrajectories(primaryPoints: readonly Vec3Meters[], ghostPoints: readonly Vec3Meters[]): void {
    updateLinePoints(this.primaryLine, primaryPoints);
    updateLinePoints(this.ghostLine, ghostPoints);
  }

  private updateCameraAndDivergence(frame: ReplayGhostFrame): void {
    const playerA = selectPrimaryPlayer(frame.primary.entities);
    const playerB = frame.ghost ? selectPrimaryPlayer(frame.ghost.entities) : undefined;
    this.divergenceLine.visible = false;
    if (playerA && playerB) {
      const gap = Math.hypot(
        playerB.position.x - playerA.position.x,
        playerB.position.y - playerA.position.y,
        playerB.position.z - playerA.position.z,
      );
      if (gap > 0.001) {
        updateLinePoints(this.divergenceLine, [playerA.position, playerB.position]);
      }
      this.lookTarget.set(
        (playerA.position.x + playerB.position.x) * 0.5,
        Math.max(0.5, (playerA.position.y + playerB.position.y) * 0.5),
        (playerA.position.z + playerB.position.z) * 0.5,
      );
    } else if (playerA) {
      this.lookTarget.set(
        playerA.position.x,
        Math.max(0.5, playerA.position.y),
        playerA.position.z,
      );
    }
    const yaw = frame.orbitYaw ?? 0.35;
    const pitch = frame.orbitPitch ?? 0.52;
    const horiz = Math.cos(pitch) * CAMERA_DISTANCE;
    this.camera.position.set(
      this.lookTarget.x + Math.sin(yaw) * horiz,
      this.lookTarget.y + Math.sin(pitch) * CAMERA_DISTANCE,
      this.lookTarget.z + Math.cos(yaw) * horiz,
    );
    this.camera.lookAt(this.lookTarget);
  }

  applyReplayFrame(frame: ReplayGhostFrame): void {
    syncEntityVisuals(this.scene, this.primaryVisuals, frame.primary.entities, (spec) =>
      createVisual(spec, this.assetLoader),
    );
    syncEntityVisuals(this.scene, this.ghostVisuals, frame.ghost?.entities ?? [], (spec) =>
      createGhostVisual(spec, GHOST_HEX),
    );
    this.updateCameraAndDivergence(frame);
  }

  resize(width: number, height: number): void {
    resizePerspectiveCamera(this.camera, width, height);
  }

  dispose(): void {
    disposeManagedVisuals(this.scene, this.primaryVisuals.values());
    disposeManagedVisuals(this.scene, this.ghostVisuals.values());
    disposeManagedVisuals(this.scene, this.staticVisuals);
    this.primaryVisuals.clear();
    this.ghostVisuals.clear();
    this.staticVisuals.length = 0;
    this.gridHelper.dispose();
    for (const line of [this.primaryLine, this.ghostLine, this.divergenceLine]) {
      this.scene.remove(line);
      line.geometry.dispose();
      if (line.material instanceof LineBasicMaterial) {
        line.material.dispose();
      }
    }
  }
}

/** Creates a renderer-backed handle for inspecting primary vs. ghost replay divergence. */
export async function createReplayGhostView(
  options: ReplayGhostViewOptions,
): Promise<ReplayGhostViewHandle> {
  const renderer: GameRenderer = await createRenderer(options.canvas, options.backend);
  const ghostScene = new ReplayGhostScene(options.level);
  return {
    get backend(): string {
      return renderer.backend;
    },
    setTrajectories(primaryPoints, ghostPoints): void {
      ghostScene.setTrajectories(primaryPoints, ghostPoints);
    },
    applyReplayFrame(frame): void {
      ghostScene.applyReplayFrame(frame);
      renderer.render(ghostScene.scene, ghostScene.camera);
    },
    resize(width, height): void {
      renderer.setSize(width, height);
      ghostScene.resize(width, height);
    },
    dispose(): void {
      ghostScene.dispose();
      renderer.dispose();
    },
  };
}
