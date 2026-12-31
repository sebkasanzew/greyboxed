import {
  type EntitySpatialDiagnostic,
  INITIAL_TICK,
  type LevelConfig,
  meters,
  type RenderFrame,
  type RenderViewPort,
  type SceneDiagnostics,
  type Vec3Meters,
  type VisualSpec,
  vec3Meters,
} from "../src";

const SYNTHETIC_CAMERA_POS = vec3Meters(0, 6.5, 10);

function estimateBoundingBoxSize(visual: VisualSpec): Vec3Meters {
  if (visual.shape === "box") {
    return vec3Meters(visual.halfExtents.x * 2, visual.halfExtents.y * 2, visual.halfExtents.z * 2);
  }
  if (visual.shape === "sphere") {
    const diameter = visual.radius * 2;
    return vec3Meters(diameter, diameter, diameter);
  }
  if (visual.shape === "capsule") {
    const diameter = visual.radius * 2;
    return vec3Meters(diameter, (visual.halfHeight + visual.radius) * 2, diameter);
  }
  return visual.scale;
}

export class NullRenderView implements RenderViewPort {
  readonly backend = "null";
  private currentLevel: LevelConfig;
  private latestFrame: RenderFrame | undefined;
  private appliedCount = 0;
  private size = { width: 0, height: 0 };
  private isDisposed = false;

  constructor(level: LevelConfig) {
    this.currentLevel = level;
  }

  get level(): LevelConfig {
    return this.currentLevel;
  }

  get lastFrame(): RenderFrame | undefined {
    return this.latestFrame;
  }

  get frameCount(): number {
    return this.appliedCount;
  }

  get viewport(): { readonly width: number; readonly height: number } {
    return this.size;
  }

  get disposed(): boolean {
    return this.isDisposed;
  }

  setLevel(level: LevelConfig): void {
    if (this.isDisposed) {
      throw new Error("Cannot set level on disposed RenderViewPort");
    }
    this.currentLevel = level;
  }

  applyFrame(frame: RenderFrame): void {
    if (this.isDisposed) {
      throw new Error("Cannot apply frame to disposed RenderViewPort");
    }
    this.latestFrame = frame;
    this.appliedCount += 1;
  }

  resize(width: number, height: number): void {
    if (width <= 0 || height <= 0) {
      return;
    }
    this.size = { width, height };
  }

  inspectScene(): SceneDiagnostics {
    const entities = this.latestFrame?.entities ?? [];
    const diagnostics: EntitySpatialDiagnostic[] = entities.map((entity) => {
      const size = estimateBoundingBoxSize(entity.visual);
      const dx = entity.position.x - SYNTHETIC_CAMERA_POS.x;
      const dy = entity.position.y - SYNTHETIC_CAMERA_POS.y;
      const dz = entity.position.z - SYNTHETIC_CAMERA_POS.z;
      return {
        id: entity.id,
        inFrustum: true,
        distanceToCameraMeters: meters(Math.hypot(dx, dy, dz)),
        groundClearanceMeters: meters(entity.position.y - size.y / 2),
        boundingBoxSizeMeters: size,
      };
    });

    return {
      backend: this.backend,
      tick: this.latestFrame?.tick ?? INITIAL_TICK,
      drawCalls: entities.length,
      triangles: entities.length * 12,
      cameraPosition: SYNTHETIC_CAMERA_POS,
      visibleEntityIds: diagnostics.map((entry) => entry.id),
      entities: diagnostics,
      framebuffer: {
        sampledPixels: 144,
        nonBackgroundRatio: 1,
        luminanceVariance: 0.05,
        isBlank: false,
      },
    };
  }

  dispose(): void {
    this.isDisposed = true;
  }
}
