import { type PerspectiveCamera, Vector3 } from "three";

const MIN_PITCH = 0.12;
const MAX_PITCH = 1.54;
const MIN_DISTANCE = 3;
const MAX_DISTANCE = 80;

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
