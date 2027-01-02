import type { HtmlSurfaceSpec } from "@greyboxed/contracts";
import * as THREE from "three";
import { createTvBezel, disposeObjectGroup } from "./html-surface-bezel";
import {
  formatCssNumber,
  getCameraFovPx,
  type SurfaceMatrix16,
  toDomMatrixInit,
  toMatrix16,
} from "./html-surface-math";

export type { SurfaceMatrix16 } from "./html-surface-math";
export { type HtmlInCanvasContextLike, syncCanvasTexture } from "./html-surface-texture";

export interface SurfaceScreenTransform {
  readonly visible: boolean;
  readonly facingCamera: boolean;
  readonly matrix: SurfaceMatrix16;
  readonly domMatrixInit: DOMMatrixInit;
}

export interface Css3dSurfaceTransform {
  readonly visible: boolean;
  readonly facingCamera: boolean;
  readonly cssTransform: string;
  readonly widthPx: number;
  readonly heightPx: number;
  readonly fovPx: number;
}

export interface HtmlSurfacePlaneOptions {
  readonly bezel?: boolean;
  readonly screenColorHex?: number;
  readonly bezelColorHex?: number;
}

const LOCAL_NORMAL_Z = new THREE.Vector3(0, 0, 1);
const UNIT_CORNERS: readonly (readonly [number, number])[] = [
  [-1, 1],
  [1, 1],
  [1, -1],
  [-1, -1],
];

/**
 * Pure Three.js helper representing an in-world HTML Surface screen plane and optional TV bezel.
 * Does not touch the DOM or `@ui-sdk`; callers pair it with `@greyboxed/ui`'s `createHtmlSurfaceHost`.
 */
export class HtmlSurfacePlane {
  readonly spec: HtmlSurfaceSpec;
  readonly group: THREE.Group;
  readonly screenMesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private readonly bezelGroup: THREE.Group | null;
  private readonly scratchMat = new THREE.Matrix4();
  private readonly scratchLocalToMeters = new THREE.Matrix4();
  private readonly scratchViewport = new THREE.Matrix4();
  private readonly scratchCssAdapter = new THREE.Matrix4();
  private readonly scratchScale = new THREE.Matrix4();
  private readonly scratchWorldPos = new THREE.Vector3();
  private readonly scratchCamPos = new THREE.Vector3();
  private readonly scratchWorldQuat = new THREE.Quaternion();
  private readonly scratchNormal = new THREE.Vector3();
  private readonly scratchToCam = new THREE.Vector3();
  private readonly scratchCorner = new THREE.Vector3();
  private readonly scratchProjected = new THREE.Vector3();

  constructor(spec: HtmlSurfaceSpec, options: HtmlSurfacePlaneOptions = {}) {
    this.spec = spec;
    this.group = new THREE.Group();
    this.group.name = `html-surface:${spec.id}`;
    this.group.position.set(spec.position.x, spec.position.y, spec.position.z);
    if (spec.rotation !== undefined) {
      this.group.quaternion.set(spec.rotation.x, spec.rotation.y, spec.rotation.z, spec.rotation.w);
    }

    const screenGeometry = new THREE.PlaneGeometry(spec.widthMeters, spec.heightMeters);
    const screenMaterial = new THREE.MeshBasicMaterial({
      color: options.screenColorHex ?? 0x0b1220,
      toneMapped: false,
    });
    this.screenMesh = new THREE.Mesh(screenGeometry, screenMaterial);
    this.screenMesh.name = `html-surface-screen:${spec.id}`;
    this.group.add(this.screenMesh);

    this.bezelGroup =
      options.bezel === true
        ? createTvBezel(spec.widthMeters, spec.heightMeters, options.bezelColorHex)
        : null;
    if (this.bezelGroup !== null) {
      this.group.add(this.bezelGroup);
    }
    this.group.updateMatrixWorld(true);
  }

  private buildPixelToMetersMatrix(): THREE.Matrix4 {
    const { widthMeters, heightMeters, pixelWidth, pixelHeight } = this.spec;
    return this.scratchLocalToMeters
      .makeTranslation(-widthMeters / 2, heightMeters / 2, 0)
      .multiply(
        this.scratchScale.makeScale(widthMeters / pixelWidth, -heightMeters / pixelHeight, 1),
      );
  }

  private evaluateVisibility(camera: THREE.Camera): {
    readonly visible: boolean;
    readonly facingCamera: boolean;
  } {
    this.screenMesh.updateMatrixWorld(true);
    camera.updateMatrixWorld(true);
    if (camera instanceof THREE.PerspectiveCamera || camera instanceof THREE.OrthographicCamera) {
      camera.updateProjectionMatrix();
    }

    this.screenMesh.getWorldPosition(this.scratchWorldPos);
    camera.getWorldPosition(this.scratchCamPos);
    this.screenMesh.getWorldQuaternion(this.scratchWorldQuat);

    this.scratchNormal.copy(LOCAL_NORMAL_Z).applyQuaternion(this.scratchWorldQuat).normalize();
    this.scratchToCam.subVectors(this.scratchCamPos, this.scratchWorldPos).normalize();
    const facingCamera = this.scratchNormal.dot(this.scratchToCam) > 0;

    const hw = this.spec.widthMeters / 2;
    const hh = this.spec.heightMeters / 2;
    let anyInFront = false;
    let minX = Number.POSITIVE_INFINITY;
    let maxX = Number.NEGATIVE_INFINITY;
    let minY = Number.POSITIVE_INFINITY;
    let maxY = Number.NEGATIVE_INFINITY;

    for (const [ux, uy] of UNIT_CORNERS) {
      this.scratchCorner.set(ux * hw, uy * hh, 0).applyMatrix4(this.screenMesh.matrixWorld);
      this.scratchProjected.copy(this.scratchCorner).applyMatrix4(camera.matrixWorldInverse);
      if (this.scratchProjected.z < 0) anyInFront = true;
      this.scratchProjected.copy(this.scratchCorner).project(camera);
      minX = Math.min(minX, this.scratchProjected.x);
      maxX = Math.max(maxX, this.scratchProjected.x);
      minY = Math.min(minY, this.scratchProjected.y);
      maxY = Math.max(maxY, this.scratchProjected.y);
    }

    return {
      visible: anyInFront && maxX >= -1 && minX <= 1 && maxY >= -1 && minY <= 1,
      facingCamera,
    };
  }

  /**
   * Computes a pixel-to-canvas transform matrix compatible with Chrome 157
   * `canvas.updateElementGeometry(element, { canvasTransform })`.
   */
  computeCanvasTransform(
    camera: THREE.Camera,
    viewportWidth: number,
    viewportHeight: number,
  ): SurfaceScreenTransform {
    const safeW = Math.max(viewportWidth, 1);
    const safeH = Math.max(viewportHeight, 1);
    const { visible, facingCamera } = this.evaluateVisibility(camera);

    const pixelToMeters = this.buildPixelToMetersMatrix();
    this.scratchViewport
      .makeTranslation(safeW / 2, safeH / 2, 0)
      .multiply(this.scratchScale.makeScale(safeW / 2, -safeH / 2, 1));

    this.scratchMat
      .copy(this.scratchViewport)
      .multiply(camera.projectionMatrix)
      .multiply(camera.matrixWorldInverse)
      .multiply(this.screenMesh.matrixWorld)
      .multiply(pixelToMeters);

    const matrix = toMatrix16(this.scratchMat.elements);
    return { visible, facingCamera, matrix, domMatrixInit: toDomMatrixInit(matrix) };
  }

  /**
   * Computes a camera-synced CSS `perspective(...) matrix3d(...)` transform for
   * CSS3D fallback mode (cross-origin iframes and non-Chromium browsers).
   */
  computeCss3dTransform(
    camera: THREE.Camera,
    viewportWidth: number,
    viewportHeight: number,
  ): Css3dSurfaceTransform {
    const safeW = Math.max(viewportWidth, 1);
    const safeH = Math.max(viewportHeight, 1);
    const { visible, facingCamera } = this.evaluateVisibility(camera);
    const fovPx = getCameraFovPx(camera, safeH);

    const pixelToMeters = this.buildPixelToMetersMatrix();
    this.scratchCssAdapter
      .makeTranslation(0, 0, fovPx)
      .multiply(this.scratchScale.makeScale(1, -1, 1));

    this.scratchMat
      .copy(this.scratchCssAdapter)
      .multiply(camera.matrixWorldInverse)
      .multiply(this.screenMesh.matrixWorld)
      .multiply(pixelToMeters);

    const m = toMatrix16(this.scratchMat.elements);
    const cssTransform = `translate(${formatCssNumber(safeW / 2)}px, ${formatCssNumber(safeH / 2)}px) perspective(${formatCssNumber(fovPx)}px) matrix3d(${m.map(formatCssNumber).join(",")})`;

    return {
      visible,
      facingCamera,
      cssTransform,
      widthPx: this.spec.pixelWidth,
      heightPx: this.spec.pixelHeight,
      fovPx,
    };
  }

  dispose(): void {
    this.screenMesh.geometry.dispose();
    this.screenMesh.material.dispose();
    if (this.bezelGroup !== null) {
      disposeObjectGroup(this.bezelGroup);
    }
  }
}
