import type { EntityId, EntitySnapshot, SimulationSnapshot } from "@greyboxed/contracts";
import {
  BoxGeometry,
  CapsuleGeometry,
  Color,
  DirectionalLight,
  GridHelper,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  Scene,
  SphereGeometry,
} from "three";
import { GLTFAssetLoader } from "./asset-loader";
import { createRenderer, type GameRenderer } from "./renderer";
import { applyEntityTransform, createVisual, type ManagedVisual } from "./visual-factory";

const ARENA_BOUND = 8.5;
const ARENA_WALL_HEIGHT = 1.6;
const ARENA_WALL_THICKNESS = 1;
const FLOOR_SIZE = 24;
const ROLLBACK_FLASH_SECONDS = 0.22;

export interface NetcodePlaygroundView {
  renderSnapshots(
    local: SimulationSnapshot,
    oracle: SimulationSnapshot,
    dtSeconds: number,
    didRollback: boolean,
  ): void;
  setGhostVisible(visible: boolean): void;
  resize(width: number, height: number): void;
  dispose(): void;
}

interface GhostVisual {
  readonly mesh: Mesh;
  readonly material: MeshBasicMaterial;
  dispose(): void;
}

function createGhostVisual(entity: EntitySnapshot): GhostVisual {
  const spec = entity.visual;
  const geometry =
    spec.shape === "sphere"
      ? new SphereGeometry(spec.radius * 1.04, 16, 12)
      : spec.shape === "capsule"
        ? new CapsuleGeometry(spec.radius * 1.05, spec.halfHeight * 2, 6, 12)
        : new BoxGeometry(1, 1, 1);
  const material = new MeshBasicMaterial({
    color: spec.shape === "glb" ? 0x22d3ee : spec.colorHex,
    wireframe: true,
    transparent: true,
    opacity: 0.55,
  });
  const mesh = new Mesh(geometry, material);
  return {
    mesh,
    material,
    dispose(): void {
      geometry.dispose();
      material.dispose();
    },
  };
}

function addArenaGeometry(scene: Scene): readonly (() => void)[] {
  const disposers: (() => void)[] = [];
  const floorGeo = new BoxGeometry(FLOOR_SIZE, 1, FLOOR_SIZE);
  const floorMat = new MeshStandardMaterial({ color: 0x1e293b, roughness: 0.9, metalness: 0.05 });
  const floorMesh = new Mesh(floorGeo, floorMat);
  floorMesh.position.y = -0.5;
  floorMesh.receiveShadow = true;
  scene.add(floorMesh);
  disposers.push(() => {
    floorGeo.dispose();
    floorMat.dispose();
  });

  const wallMat = new MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.6,
    metalness: 0.15,
    transparent: true,
    opacity: 0.55,
  });
  disposers.push(() => wallMat.dispose());

  const walls = [
    { x: 0, z: -ARENA_BOUND, w: ARENA_BOUND * 2, d: ARENA_WALL_THICKNESS },
    { x: 0, z: ARENA_BOUND, w: ARENA_BOUND * 2, d: ARENA_WALL_THICKNESS },
    { x: -ARENA_BOUND, z: 0, w: ARENA_WALL_THICKNESS, d: ARENA_BOUND * 2 },
    { x: ARENA_BOUND, z: 0, w: ARENA_WALL_THICKNESS, d: ARENA_BOUND * 2 },
  ] as const;

  for (const w of walls) {
    const geo = new BoxGeometry(w.w, ARENA_WALL_HEIGHT, w.d);
    const mesh = new Mesh(geo, wallMat);
    mesh.position.set(w.x, ARENA_WALL_HEIGHT / 2, w.z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);
    disposers.push(() => geo.dispose());
  }

  const grid = new GridHelper(FLOOR_SIZE, FLOOR_SIZE, 0x38bdf8, 0x334155);
  grid.position.y = 0.01;
  scene.add(grid);
  disposers.push(() => grid.dispose());
  return disposers;
}

/** Creates a WebGL2 arena view visualizing authoritative, predicted, and remote peer snapshots. */
export async function createNetcodePlaygroundView(
  canvas: HTMLCanvasElement,
): Promise<NetcodePlaygroundView> {
  const renderer: GameRenderer = await createRenderer(canvas, "webgl2");
  const scene = new Scene();
  scene.background = new Color(0x0b1220);

  const camera = new PerspectiveCamera(48, 16 / 9, 0.1, 150);
  camera.position.set(0, 11.5, 16.5);
  camera.lookAt(0, 0.8, 0);

  scene.add(new HemisphereLight(0xe0f2fe, 0x0f172a, 0.9));
  const keyLight = new DirectionalLight(0xffffff, 1.35);
  keyLight.position.set(10, 18, 12);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  scene.add(keyLight);

  const arenaDisposers = addArenaGeometry(scene);
  const loader = new GLTFAssetLoader();
  const solidVisuals = new Map<EntityId, ManagedVisual>();
  const ghostVisuals = new Map<EntityId, GhostVisual>();
  let ghostVisible = true;
  let rollbackFlash = 0;

  const syncSolid = (snapshot: SimulationSnapshot): void => {
    for (const entity of snapshot.entities) {
      let visual = solidVisuals.get(entity.id);
      if (visual === undefined) {
        visual = createVisual(entity.visual, loader);
        solidVisuals.set(entity.id, visual);
        scene.add(visual.root);
      }
      applyEntityTransform(visual, entity);
      if (visual.highlightMaterial !== undefined) {
        const intensity = rollbackFlash > 0 ? (rollbackFlash / ROLLBACK_FLASH_SECONDS) * 0.65 : 0;
        visual.highlightMaterial.emissive.setHex(0xfde047);
        visual.highlightMaterial.emissiveIntensity = intensity;
      }
    }
  };

  const syncGhost = (snapshot: SimulationSnapshot): void => {
    for (const entity of snapshot.entities) {
      let ghost = ghostVisuals.get(entity.id);
      if (ghost === undefined) {
        ghost = createGhostVisual(entity);
        ghostVisuals.set(entity.id, ghost);
        scene.add(ghost.mesh);
      }
      ghost.mesh.visible = ghostVisible;
      ghost.mesh.position.set(entity.position.x, entity.position.y, entity.position.z);
      ghost.mesh.quaternion.set(
        entity.rotation.x,
        entity.rotation.y,
        entity.rotation.z,
        entity.rotation.w,
      );
    }
  };

  const resize = (width: number, height: number): void => {
    if (width <= 0 || height <= 0) {
      return;
    }
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height);
  };

  resize(canvas.clientWidth || 960, canvas.clientHeight || 540);

  return {
    renderSnapshots(local, oracle, dtSeconds, didRollback): void {
      if (didRollback) {
        rollbackFlash = ROLLBACK_FLASH_SECONDS;
      } else {
        rollbackFlash = Math.max(0, rollbackFlash - Math.max(0, dtSeconds));
      }
      syncSolid(local);
      syncGhost(oracle);
      renderer.render(scene, camera);
    },
    setGhostVisible(visible: boolean): void {
      ghostVisible = visible;
      for (const ghost of ghostVisuals.values()) {
        ghost.mesh.visible = visible;
      }
    },
    resize,
    dispose(): void {
      for (const visual of solidVisuals.values()) {
        scene.remove(visual.root);
        visual.dispose();
      }
      solidVisuals.clear();
      for (const ghost of ghostVisuals.values()) {
        scene.remove(ghost.mesh);
        ghost.dispose();
      }
      ghostVisuals.clear();
      for (const cleanup of arenaDisposers) {
        cleanup();
      }
      renderer.dispose();
    },
  };
}
