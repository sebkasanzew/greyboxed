import {
  type EntityId,
  type EntitySpatialDiagnostic,
  type FramebufferHealth,
  meters,
  type SceneDiagnostics,
  type Tick,
  vec3Meters,
} from "@greyboxed/contracts";
import { Box3, Frustum, Matrix4, type Object3D, type PerspectiveCamera, Vector3 } from "three";

export const SCENE_BACKGROUND_HEX = 0x0f172a;
export const SCENE_BACKGROUND_RGB: readonly [number, number, number] = [0x0f, 0x17, 0x2a];

const COLOR_DIFF_THRESHOLD = 18;
const NON_BG_BLANK_THRESHOLD = 0.01;
const VARIANCE_BLANK_THRESHOLD = 1e-6;
const PATCH_SIZE = 4;
const PATCH_CENTERS: readonly number[] = [0.2, 0.5, 0.8];
const ZERO_SIZE = vec3Meters(0, 0, 0);

const PATCH_BUFFER = new Uint8Array(PATCH_SIZE * PATCH_SIZE * 4);
const SAMPLE_BUFFER = new Uint8Array(
  PATCH_CENTERS.length * PATCH_CENTERS.length * PATCH_SIZE * PATCH_SIZE * 4,
);

export interface SceneRenderTelemetry {
  readonly backend: string;
  readonly drawCalls: number;
  readonly triangles: number;
  readonly framebuffer: FramebufferHealth | null;
}

interface SpatialDiagnosticsInput {
  readonly camera: PerspectiveCamera;
  readonly entityRoots: ReadonlyMap<EntityId, Object3D>;
  readonly staticRoots: readonly Object3D[];
  readonly tick: Tick;
  readonly telemetry: SceneRenderTelemetry;
}

export interface PixelReadableGlContext {
  readonly drawingBufferWidth: number;
  readonly drawingBufferHeight: number;
  readonly RGBA: number;
  readonly UNSIGNED_BYTE: number;
  readPixels(
    x: number,
    y: number,
    width: number,
    height: number,
    format: number,
    type: number,
    pixels: Uint8Array,
  ): void;
}

function boxesOverlapXz(a: Box3, b: Box3): boolean {
  return a.max.x >= b.min.x && a.min.x <= b.max.x && a.max.z >= b.min.z && a.min.z <= b.max.z;
}

function computeGroundClearance(
  entityBox: Box3,
  entityCenterY: number,
  staticBoxes: readonly Box3[],
): ReturnType<typeof meters> | null {
  let minClearance: number | null = null;
  for (const staticBox of staticBoxes) {
    if (!boxesOverlapXz(entityBox, staticBox)) {
      continue;
    }
    if (staticBox.max.y > entityCenterY) {
      continue;
    }
    const clearance = entityBox.min.y - staticBox.max.y;
    if (minClearance === null || clearance < minClearance) {
      minClearance = clearance;
    }
  }
  return minClearance === null ? null : meters(minClearance);
}

export function computeSceneDiagnostics(input: SpatialDiagnosticsInput): SceneDiagnostics {
  const { camera, entityRoots, staticRoots, tick, telemetry } = input;
  camera.updateMatrixWorld(true);

  const viewProjection = new Matrix4().multiplyMatrices(
    camera.projectionMatrix,
    camera.matrixWorldInverse,
  );
  const frustum = new Frustum().setFromProjectionMatrix(viewProjection);
  const cameraWorldPos = camera.getWorldPosition(new Vector3());

  const staticBoxes: Box3[] = [];
  for (const root of staticRoots) {
    root.updateMatrixWorld(true);
    const box = new Box3().setFromObject(root);
    if (!box.isEmpty()) {
      staticBoxes.push(box);
    }
  }

  const entities: EntitySpatialDiagnostic[] = [];
  const visibleEntityIds: EntityId[] = [];
  const tempCenter = new Vector3();
  const tempSize = new Vector3();

  for (const [id, root] of entityRoots) {
    root.updateMatrixWorld(true);
    const entityBox = new Box3().setFromObject(root);

    let inFrustum: boolean;
    let groundClearanceMeters: ReturnType<typeof meters> | null;
    let boundingBoxSizeMeters: ReturnType<typeof vec3Meters>;

    if (entityBox.isEmpty()) {
      root.getWorldPosition(tempCenter);
      inFrustum = frustum.containsPoint(tempCenter);
      groundClearanceMeters = null;
      boundingBoxSizeMeters = ZERO_SIZE;
    } else {
      entityBox.getCenter(tempCenter);
      entityBox.getSize(tempSize);
      inFrustum = frustum.intersectsBox(entityBox);
      groundClearanceMeters = computeGroundClearance(entityBox, tempCenter.y, staticBoxes);
      boundingBoxSizeMeters = vec3Meters(tempSize.x, tempSize.y, tempSize.z);
    }

    if (inFrustum) {
      visibleEntityIds.push(id);
    }

    entities.push({
      id,
      inFrustum,
      distanceToCameraMeters: meters(tempCenter.distanceTo(cameraWorldPos)),
      groundClearanceMeters,
      boundingBoxSizeMeters,
    });
  }

  return {
    backend: telemetry.backend,
    tick,
    drawCalls: telemetry.drawCalls,
    triangles: telemetry.triangles,
    cameraPosition: vec3Meters(cameraWorldPos.x, cameraWorldPos.y, cameraWorldPos.z),
    visibleEntityIds,
    entities,
    framebuffer: telemetry.framebuffer,
  };
}

export function analyzeFramebufferPixels(
  pixels: Uint8Array,
  backgroundRgb: readonly [number, number, number] = SCENE_BACKGROUND_RGB,
): FramebufferHealth {
  const sampledPixels = Math.floor(pixels.length / 4);
  if (sampledPixels === 0) {
    return {
      sampledPixels: 0,
      nonBackgroundRatio: 0,
      luminanceVariance: 0,
      isBlank: true,
    };
  }

  let nonBackgroundCount = 0;
  let luminanceSum = 0;
  let luminanceSqSum = 0;

  for (let i = 0; i < sampledPixels; i += 1) {
    const offset = i * 4;
    const r = pixels[offset] ?? 0;
    const g = pixels[offset + 1] ?? 0;
    const b = pixels[offset + 2] ?? 0;

    const diff =
      Math.abs(r - backgroundRgb[0]) +
      Math.abs(g - backgroundRgb[1]) +
      Math.abs(b - backgroundRgb[2]);
    if (diff > COLOR_DIFF_THRESHOLD) {
      nonBackgroundCount += 1;
    }

    const luminance = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
    luminanceSum += luminance;
    luminanceSqSum += luminance * luminance;
  }

  const nonBackgroundRatio = nonBackgroundCount / sampledPixels;
  const meanLuminance = luminanceSum / sampledPixels;
  const luminanceVariance = Math.max(
    0,
    luminanceSqSum / sampledPixels - meanLuminance * meanLuminance,
  );
  const isBlank =
    nonBackgroundRatio < NON_BG_BLANK_THRESHOLD || luminanceVariance < VARIANCE_BLANK_THRESHOLD;

  return {
    sampledPixels,
    nonBackgroundRatio,
    luminanceVariance,
    isBlank,
  };
}

function clampOrigin(centerFraction: number, bufferSize: number, patchSize: number): number {
  const raw = Math.floor(centerFraction * bufferSize - patchSize / 2);
  return Math.max(0, Math.min(raw, bufferSize - patchSize));
}

export function probeWebGlFramebuffer(
  gl: PixelReadableGlContext,
  backgroundRgb: readonly [number, number, number] = SCENE_BACKGROUND_RGB,
): FramebufferHealth | null {
  const width = gl.drawingBufferWidth;
  const height = gl.drawingBufferHeight;
  if (width <= 0 || height <= 0) {
    return null;
  }

  const patchW = Math.min(PATCH_SIZE, width);
  const patchH = Math.min(PATCH_SIZE, height);
  const patchBytes = patchW * patchH * 4;
  const patchView = PATCH_BUFFER.subarray(0, patchBytes);
  let writeOffset = 0;

  for (const cy of PATCH_CENTERS) {
    const y = clampOrigin(cy, height, patchH);
    for (const cx of PATCH_CENTERS) {
      const x = clampOrigin(cx, width, patchW);
      gl.readPixels(x, y, patchW, patchH, gl.RGBA, gl.UNSIGNED_BYTE, patchView);
      SAMPLE_BUFFER.set(patchView, writeOffset);
      writeOffset += patchBytes;
    }
  }

  return analyzeFramebufferPixels(SAMPLE_BUFFER.subarray(0, writeOffset), backgroundRgb);
}
