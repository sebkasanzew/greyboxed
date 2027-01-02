import type { HtmlSurfaceSpec, RenderBackendPreference } from "@greyboxed/contracts";
import * as THREE from "three";
import {
  type Css3dSurfaceTransform,
  HtmlSurfacePlane,
  type SurfaceScreenTransform,
} from "./html-surface-plane";
import { createRenderer, resizePerspectiveCamera } from "./renderer";

export interface HtmlSurfaceShowcaseViewOptions {
  readonly canvas: HTMLCanvasElement;
  readonly spec: HtmlSurfaceSpec;
  readonly backend?: RenderBackendPreference;
}

export interface HtmlSurfaceShowcaseView {
  readonly backend: "webgpu" | "webgl2";
  readonly plane: HtmlSurfacePlane;
  resize(width: number, height: number): void;
  setOrbitAngle(radians: number): void;
  setScreenColor(hex: number): void;
  renderAndComputeTransforms(
    viewportWidth: number,
    viewportHeight: number,
  ): {
    readonly canvasTransform: SurfaceScreenTransform;
    readonly css3dTransform: Css3dSurfaceTransform;
  };
  dispose(): void;
}

/**
 * Pure Three.js view for the 3D-TV **HTML Surface** showcase example.
 * Hosts a lit greybox stage, floor grid, and an `HtmlSurfacePlane` with TV bezel.
 */
export async function createHtmlSurfaceShowcaseView(
  options: HtmlSurfaceShowcaseViewOptions,
): Promise<HtmlSurfaceShowcaseView> {
  const renderer = await createRenderer(options.canvas, options.backend ?? "auto");

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0f172a);
  scene.fog = new THREE.Fog(0x0f172a, 10, 26);

  const camera = new THREE.PerspectiveCamera(48, 16 / 9, 0.1, 60);
  const target = new THREE.Vector3(
    options.spec.position.x,
    options.spec.position.y,
    options.spec.position.z,
  );
  let orbitAngle = 0;
  const applyCamera = (): void => {
    const dist = 3.8;
    camera.position.set(
      target.x + Math.sin(orbitAngle) * dist,
      target.y + 0.28,
      target.z + Math.cos(orbitAngle) * dist,
    );
    camera.lookAt(target);
    camera.updateMatrixWorld(true);
  };
  applyCamera();

  const hemi = new THREE.HemisphereLight(0xe2e8f0, 0x1e293b, 0.85);
  const key = new THREE.DirectionalLight(0xffffff, 1.45);
  key.position.set(3.5, 6, 4.5);
  const rim = new THREE.DirectionalLight(0x38bdf8, 0.55);
  rim.position.set(-4, 3, -3.5);
  scene.add(hemi, key, rim);

  const floorGeo = new THREE.PlaneGeometry(24, 24);
  const floorMat = new THREE.MeshStandardMaterial({
    color: 0x111827,
    roughness: 0.9,
    metalness: 0.08,
  });
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.rotation.x = -Math.PI / 2;
  scene.add(floor);

  const grid = new THREE.GridHelper(24, 24, 0x334155, 0x1e293b);
  grid.position.y = 0.005;
  scene.add(grid);

  const pedestalGeo = new THREE.BoxGeometry(2.6, 0.56, 0.82);
  const pedestalMat = new THREE.MeshStandardMaterial({
    color: 0x1f2937,
    roughness: 0.65,
    metalness: 0.2,
  });
  const pedestal = new THREE.Mesh(pedestalGeo, pedestalMat);
  pedestal.position.set(target.x, 0.28, target.z - 0.08);
  scene.add(pedestal);

  const plane = new HtmlSurfacePlane(options.spec, { bezel: true, screenColorHex: 0x09111f });
  scene.add(plane.group);

  return {
    backend: renderer.backend,
    plane,
    resize(width, height): void {
      const safeW = Math.max(width, 1);
      const safeH = Math.max(height, 1);
      resizePerspectiveCamera(camera, safeW, safeH);
      renderer.setSize(safeW, safeH);
    },
    setOrbitAngle(radians): void {
      orbitAngle = radians;
      applyCamera();
    },
    setScreenColor(hex): void {
      plane.screenMesh.material.color.setHex(hex);
    },
    renderAndComputeTransforms(viewportWidth, viewportHeight) {
      renderer.render(scene, camera);
      return {
        canvasTransform: plane.computeCanvasTransform(camera, viewportWidth, viewportHeight),
        css3dTransform: plane.computeCss3dTransform(camera, viewportWidth, viewportHeight),
      };
    },
    dispose(): void {
      plane.dispose();
      floorGeo.dispose();
      floorMat.dispose();
      pedestalGeo.dispose();
      pedestalMat.dispose();
      grid.dispose();
      renderer.dispose();
    },
  };
}
