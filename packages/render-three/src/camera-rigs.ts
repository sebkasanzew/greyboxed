import type { RenderFrame } from "@greyboxed/contracts";
import { selectPrimaryPlayer } from "@greyboxed/contracts";
import { Color, PerspectiveCamera, Scene, Vector3 } from "three";

const MIN_PITCH = 0.12;
const MAX_PITCH = 1.54;
const MIN_DISTANCE = 3;
const MAX_DISTANCE = 80;
const CHASE_DISTANCE = 10;
const CHASE_BASE_HEIGHT = 6.5;
const CHASE_PITCH_HEIGHT_SCALE = 3;
const CHASE_DAMPING_RATE = 9;
const CHASE_LOOK_OFFSET_Y = 0.5;

export function createStageSceneAndCamera(far = 250): {
  readonly scene: Scene;
  readonly camera: PerspectiveCamera;
} {
  const scene = new Scene();
  scene.background = new Color(0x0f172a);
  const camera = new PerspectiveCamera(55, 16 / 9, 0.1, far);
  return { scene, camera };
}

export function resizePerspectiveCamera(
  camera: PerspectiveCamera,
  width: number,
  height: number,
): void {
  if (width <= 0 || height <= 0) {
    return;
  }
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
}

export class ChaseCameraRig {
  private readonly desired = new Vector3();
  private readonly target = new Vector3();
  private initialized = false;

  reset(): void {
    this.initialized = false;
  }

  update(camera: PerspectiveCamera, frame: RenderFrame): void {
    const player = selectPrimaryPlayer(frame.entities);
    if (player === undefined) {
      return;
    }
    const { lookYaw, lookPitch } = player.state;
    this.desired.set(
      player.position.x + Math.sin(lookYaw) * CHASE_DISTANCE,
      player.position.y + CHASE_BASE_HEIGHT - Math.sin(lookPitch) * CHASE_PITCH_HEIGHT_SCALE,
      player.position.z + Math.cos(lookYaw) * CHASE_DISTANCE,
    );
    const smoothing =
      !this.initialized || frame.dtSeconds <= 0
        ? 1
        : 1 - Math.exp(-CHASE_DAMPING_RATE * frame.dtSeconds);
    camera.position.lerp(this.desired, smoothing);
    this.initialized = true;
    this.target.set(player.position.x, player.position.y + CHASE_LOOK_OFFSET_Y, player.position.z);
    camera.lookAt(this.target);
  }
}

export class OrbitCameraRig {
  private readonly target = new Vector3(0, 1, 0);
  private yaw = 0.65;
  private pitch = 0.58;
  private distance = 18;

  orbit(deltaYaw: number, deltaPitch: number): void {
    this.yaw += deltaYaw;
    this.pitch = Math.min(Math.max(this.pitch + deltaPitch, MIN_PITCH), MAX_PITCH);
  }

  zoom(deltaDistance: number): void {
    this.distance = Math.min(Math.max(this.distance + deltaDistance, MIN_DISTANCE), MAX_DISTANCE);
  }

  reset(): void {
    this.target.set(0, 1, 0);
    this.yaw = 0.65;
    this.pitch = 0.58;
    this.distance = 18;
  }

  setTopDown(span: number): void {
    this.target.set(0, 0, 0);
    this.yaw = 0;
    this.pitch = MAX_PITCH;
    this.distance = Math.min(Math.max(span * 1.15, MIN_DISTANCE), MAX_DISTANCE);
  }

  focusOn(x: number, y: number, z: number, distance: number): void {
    this.target.set(x, y, z);
    this.pitch = 0.5;
    this.distance = Math.min(Math.max(distance, MIN_DISTANCE), MAX_DISTANCE);
  }

  apply(camera: PerspectiveCamera): void {
    const cosPitch = Math.cos(this.pitch);
    camera.position.set(
      this.target.x + this.distance * cosPitch * Math.sin(this.yaw),
      this.target.y + this.distance * Math.sin(this.pitch),
      this.target.z + this.distance * cosPitch * Math.cos(this.yaw),
    );
    camera.lookAt(this.target);
  }
}
