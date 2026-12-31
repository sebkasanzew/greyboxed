import type { Radians, Seconds, Vec3Meters } from "@greyboxed/contracts";
import { type Object3D, type PerspectiveCamera, Raycaster, Vector3 } from "three";

const CAMERA_DISTANCE = 10;
const CAMERA_BASE_HEIGHT = 6.5;
const CAMERA_PITCH_HEIGHT_SCALE = 3;
const CAMERA_LOOK_OFFSET_Y = 0.5;
const MIN_ARM_DISTANCE = 1.2;
const WALL_SKIN_METERS = 0.35;
const ARM_PULL_IN_RATE = 30;
const ARM_EASE_OUT_RATE = 8;
const LOOK_TARGET_FOLLOW_RATE = 12;

function expSmoothingFactor(rate: number, dtSeconds: number): number {
  return 1 - Math.exp(-rate * dtSeconds);
}

export interface CameraArmTelemetry {
  readonly idealDistance: number;
  readonly currentDistance: number;
  readonly occluded: boolean;
}

export class SpringArmCamera {
  private readonly camera: PerspectiveCamera;
  private staticRoots: Object3D[];
  private readonly raycaster = new Raycaster();
  private readonly desiredLookTarget = new Vector3();
  private readonly currentLookTarget = new Vector3();
  private readonly idealCameraPos = new Vector3();
  private readonly armDirection = new Vector3();
  private currentArm = CAMERA_DISTANCE;
  private lastIdealDistance = CAMERA_DISTANCE;
  private lastOccluded = false;
  private initialized = false;

  constructor(camera: PerspectiveCamera, staticRoots: Object3D[] = []) {
    this.camera = camera;
    this.staticRoots = staticRoots;
    this.raycaster.near = 0;
  }

  setStaticRoots(roots: Object3D[]): void {
    this.staticRoots = roots;
  }

  getTelemetry(): CameraArmTelemetry {
    return {
      idealDistance: this.lastIdealDistance,
      currentDistance: this.currentArm,
      occluded: this.lastOccluded,
    };
  }

  reset(): void {
    this.initialized = false;
  }

  update(
    playerPosition: Vec3Meters,
    lookYaw: Radians,
    lookPitch: Radians,
    dtSeconds: Seconds,
  ): void {
    this.desiredLookTarget.set(
      playerPosition.x,
      playerPosition.y + CAMERA_LOOK_OFFSET_Y,
      playerPosition.z,
    );
    this.idealCameraPos.set(
      playerPosition.x + Math.sin(lookYaw) * CAMERA_DISTANCE,
      playerPosition.y + CAMERA_BASE_HEIGHT - Math.sin(lookPitch) * CAMERA_PITCH_HEIGHT_SCALE,
      playerPosition.z + Math.cos(lookYaw) * CAMERA_DISTANCE,
    );

    this.armDirection.subVectors(this.idealCameraPos, this.desiredLookTarget);
    const idealDistance = this.armDirection.length();
    if (idealDistance > 1e-6) {
      this.armDirection.divideScalar(idealDistance);
    }

    const targetArm = this.resolveTargetArm(idealDistance);

    if (!this.initialized || dtSeconds <= 0) {
      this.currentLookTarget.copy(this.desiredLookTarget);
      this.currentArm = targetArm;
      this.initialized = true;
    } else {
      const followAlpha = expSmoothingFactor(LOOK_TARGET_FOLLOW_RATE, dtSeconds);
      this.currentLookTarget.lerp(this.desiredLookTarget, followAlpha);
      const armRate = targetArm < this.currentArm ? ARM_PULL_IN_RATE : ARM_EASE_OUT_RATE;
      const armAlpha = expSmoothingFactor(armRate, dtSeconds);
      this.currentArm += (targetArm - this.currentArm) * armAlpha;
    }

    this.camera.position
      .copy(this.currentLookTarget)
      .addScaledVector(this.armDirection, this.currentArm);
    this.camera.lookAt(this.currentLookTarget);
  }

  private resolveTargetArm(idealDistance: number): number {
    this.lastIdealDistance = idealDistance;
    if (this.staticRoots.length === 0 || idealDistance <= 1e-6) {
      this.lastOccluded = false;
      return idealDistance;
    }
    this.raycaster.far = idealDistance;
    this.raycaster.set(this.desiredLookTarget, this.armDirection);
    const hits = this.raycaster.intersectObjects(this.staticRoots, true);
    const nearest = hits[0];
    if (nearest === undefined) {
      this.lastOccluded = false;
      return idealDistance;
    }
    this.lastOccluded = true;
    return Math.min(idealDistance, Math.max(MIN_ARM_DISTANCE, nearest.distance - WALL_SKIN_METERS));
  }
}
