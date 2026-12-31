import { type RenderFrame, selectPrimaryPlayer } from "@greyboxed/contracts";
import { type Object3D, PerspectiveCamera } from "three";
import { type CameraArmTelemetry, SpringArmCamera } from "./spring-arm-camera";

const CAMERA_DISTANCE = 10;
const CAMERA_BASE_HEIGHT = 6.5;

export class FollowCameraRig {
  readonly camera: PerspectiveCamera;
  private readonly springArm: SpringArmCamera;

  constructor() {
    this.camera = new PerspectiveCamera(55, 16 / 9, 0.1, 200);
    this.camera.position.set(0, CAMERA_BASE_HEIGHT, CAMERA_DISTANCE);
    this.springArm = new SpringArmCamera(this.camera, []);
  }

  setStaticRoots(roots: Object3D[]): void {
    this.springArm.setStaticRoots(roots);
  }

  getTelemetry(): CameraArmTelemetry {
    return this.springArm.getTelemetry();
  }

  reset(): void {
    this.springArm.reset();
  }

  resize(width: number, height: number): void {
    if (width <= 0 || height <= 0) {
      return;
    }
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  update(frame: RenderFrame): void {
    const player = selectPrimaryPlayer(frame.entities);
    if (player === undefined) {
      return;
    }
    this.springArm.update(
      player.position,
      player.state.lookYaw,
      player.state.lookPitch,
      frame.dtSeconds,
    );
  }
}
