import type { EntityId, Meters, Tick, Vec3Meters } from "./units";

export interface EntitySpatialDiagnostic {
  readonly id: EntityId;
  readonly inFrustum: boolean;
  readonly distanceToCameraMeters: Meters;
  readonly groundClearanceMeters: Meters | null;
  readonly boundingBoxSizeMeters: Vec3Meters;
}

export interface FramebufferHealth {
  readonly sampledPixels: number;
  readonly nonBackgroundRatio: number;
  readonly luminanceVariance: number;
  readonly isBlank: boolean;
}

export interface SceneDiagnostics {
  readonly backend: string;
  readonly tick: Tick;
  readonly drawCalls: number;
  readonly triangles: number;
  readonly cameraPosition: Vec3Meters;
  readonly visibleEntityIds: readonly EntityId[];
  readonly entities: readonly EntitySpatialDiagnostic[];
  readonly framebuffer: FramebufferHealth | null;
}
