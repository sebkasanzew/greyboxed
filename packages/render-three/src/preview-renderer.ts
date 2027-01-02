import * as THREE from "three";
import { GLTFAssetLoader } from "./asset-loader";
import { analyzeFramebufferPixels, type PixelReadableGlContext } from "./scene-diagnostics";

export interface PreviewRenderTelemetry {
  readonly nonBlankPixelCoverage: number;
  readonly width: number;
  readonly height: number;
}

const BG_HEX = 0x1e293b;
export const PREVIEW_BACKGROUND_RGB: readonly [number, number, number] = [0x1e, 0x29, 0x3b];

function isColliderObject(obj: THREE.Object3D): boolean {
  const lower = obj.name.trim().toLowerCase();
  const userData = obj.userData as Record<string, unknown>;
  return lower.includes("collider") || lower.includes("static") || Boolean(userData["collider"]);
}

function isSpawnObject(obj: THREE.Object3D): boolean {
  const lower = obj.name.trim().toLowerCase();
  const userData = obj.userData as Record<string, unknown>;
  return lower.startsWith("spawn") || Boolean(userData["playerSpawn"]);
}

function styleHelpers(root: THREE.Object3D, scene: THREE.Scene): THREE.Box3 {
  const visualBounds = new THREE.Box3();
  const colliderMat = new THREE.MeshBasicMaterial({
    color: 0x22c55e,
    wireframe: true,
    transparent: true,
    opacity: 0.9,
  });

  root.updateMatrixWorld(true);
  root.traverse((obj) => {
    if (isSpawnObject(obj)) {
      const axes = new THREE.AxesHelper(0.5);
      axes.position.copy(obj.getWorldPosition(new THREE.Vector3()));
      scene.add(axes);
      return;
    }
    if (obj instanceof THREE.Mesh) {
      if (isColliderObject(obj)) {
        obj.material = colliderMat;
      } else {
        visualBounds.expandByObject(obj);
      }
    }
  });

  if (visualBounds.isEmpty()) {
    visualBounds.setFromObject(root);
  }
  return visualBounds;
}

function createQuadrantCamera(
  bounds: THREE.Box3,
  direction: readonly [number, number, number],
  up: readonly [number, number, number],
  orthographic: boolean,
): THREE.Camera {
  const size = bounds.getSize(new THREE.Vector3());
  const center = bounds.getCenter(new THREE.Vector3());
  const maxDim = Math.max(size.x, size.y, size.z, 0.5);
  const dist = maxDim * 2.2;
  const dir = new THREE.Vector3(direction[0], direction[1], direction[2]).normalize();

  const half = maxDim * 0.75;
  const cam = orthographic
    ? new THREE.OrthographicCamera(-half, half, half, -half, 0.01, dist * 10)
    : new THREE.PerspectiveCamera(40, 1, 0.01, dist * 10);
  cam.position.copy(center).addScaledVector(dir, dist);
  cam.up.set(up[0], up[1], up[2]);
  cam.lookAt(center);
  return cam;
}

export function measureNonBlankCoverage(
  gl: Pick<PixelReadableGlContext, "RGBA" | "UNSIGNED_BYTE" | "readPixels">,
  w: number,
  h: number,
): number {
  if (w <= 0 || h <= 0) {
    return 0;
  }
  const pixels = new Uint8Array(w * h * 4);
  gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
  return analyzeFramebufferPixels(pixels, PREVIEW_BACKGROUND_RGB).nonBackgroundRatio;
}

/** Renders a 2×2 contact sheet of a `.glb` asset into `canvas` and returns pixel telemetry. */
export async function renderAssetContactSheet(
  canvas: HTMLCanvasElement,
  assetUrl: string,
): Promise<PreviewRenderTelemetry> {
  const width = 1024;
  const height = 1024;
  canvas.width = width;
  canvas.height = height;

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    preserveDrawingBuffer: true,
  });
  renderer.setSize(width, height, false);
  renderer.setClearColor(BG_HEX, 1);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(BG_HEX);
  scene.add(new THREE.HemisphereLight(0xf8fafc, 0x334155, 1.1));
  const key = new THREE.DirectionalLight(0xffffff, 1.4);
  key.position.set(4, 8, 6);
  scene.add(key);
  const fill = new THREE.DirectionalLight(0x94a3b8, 0.6);
  fill.position.set(-5, 3, -4);
  scene.add(fill);

  const loader = new GLTFAssetLoader();
  const root = await loader.loadScene(assetUrl);
  scene.add(root);

  const bounds = styleHelpers(root, scene);
  const gridExtent = Math.max(
    4,
    Math.ceil(
      Math.max(bounds.getSize(new THREE.Vector3()).x, bounds.getSize(new THREE.Vector3()).z) * 2,
    ),
  );
  scene.add(new THREE.GridHelper(gridExtent, gridExtent, 0x64748b, 0x334155));

  const views: readonly { readonly x: number; readonly y: number; readonly cam: THREE.Camera }[] = [
    { x: 0, y: 512, cam: createQuadrantCamera(bounds, [0, 0, 1], [0, 1, 0], true) },
    { x: 512, y: 512, cam: createQuadrantCamera(bounds, [1, 0, 0], [0, 1, 0], true) },
    { x: 0, y: 0, cam: createQuadrantCamera(bounds, [0, 1, 0], [0, 0, -1], true) },
    { x: 512, y: 0, cam: createQuadrantCamera(bounds, [1, 0.75, 1], [0, 1, 0], false) },
  ];

  renderer.setScissorTest(true);
  for (const view of views) {
    renderer.setViewport(view.x, view.y, 512, 512);
    renderer.setScissor(view.x, view.y, 512, 512);
    renderer.render(scene, view.cam);
  }
  renderer.setScissorTest(false);

  const nonBlankPixelCoverage = measureNonBlankCoverage(renderer.getContext(), width, height);
  return { nonBlankPixelCoverage, width, height };
}
