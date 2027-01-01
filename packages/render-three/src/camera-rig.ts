import { type RenderFrame, selectPrimaryPlayer } from "@greyboxed/contracts";
import { PerspectiveCamera, Vector3 } from "three";

const CAMERA_DISTANCE = 10;
const CAMERA_BASE_HEIGHT = 6.5;
const CAMERA_PITCH_HEIGHT_SCALE = 3;
const CAMERA_LOOK_OFFSET = new Vector3(0, 0.5, 0);
const CAMERA_DAMPING_RATE = 9;

export class FollowCameraRig {
  readonly camera: PerspectiveCamera;
  private readonly desiredPos = new Vector3();
  private readonly lookTarget = new Vector3();
  private initialized = false;

  constructor() {
    this.camera = new PerspectiveCamera(55, 16 / 9, 0.1, 200);
    this.camera.position.set(0, CAMERA_BASE_HEIGHT, CAMERA_DISTANCE);
  }

  reset(): void {
    this.initialized = false;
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
    const yaw = player.state.lookYaw;
    const pitch = player.state.lookPitch;
    this.desiredPos.set(
      player.position.x + Math.sin(yaw) * CAMERA_DISTANCE,
      player.position.y + CAMERA_BASE_HEIGHT - Math.sin(pitch) * CAMERA_PITCH_HEIGHT_SCALE,
      player.position.z + Math.cos(yaw) * CAMERA_DISTANCE,
    );

    const smoothing =
      !this.initialized || frame.dtSeconds <= 0
        ? 1
        : 1 - Math.exp(-CAMERA_DAMPING_RATE * frame.dtSeconds);
    this.camera.position.lerp(this.desiredPos, smoothing);
    this.initialized = true;

    this.lookTarget.set(
      player.position.x + CAMERA_LOOK_OFFSET.x,
      player.position.y + CAMERA_LOOK_OFFSET.y,
      player.position.z + CAMERA_LOOK_OFFSET.z,
    );
    this.camera.lookAt(this.lookTarget);
  }
}
