import { MathUtils, PerspectiveCamera, Spherical, Vector3 } from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

const MIN_PITCH = 0.12;
const MAX_PITCH = 1.54;
const MIN_DISTANCE = 3;
const MAX_DISTANCE = 80;
const MIN_POLAR_ANGLE = Math.PI / 2 - MAX_PITCH;
const MAX_POLAR_ANGLE = Math.PI / 2 - MIN_PITCH;
const DEFAULT_TARGET = new Vector3(0, 1, 0);
const DEFAULT_YAW = 0.65;
const DEFAULT_PITCH = 0.58;
const DEFAULT_DISTANCE = 18;
const DEFAULT_DAMPING_FACTOR = 0.08;
const DAMPING_RATE = 5;
const MAX_DAMPING_DT = 0.1;

function pitchToPolar(pitch: number): number {
  return Math.PI / 2 - MathUtils.clamp(pitch, MIN_PITCH, MAX_PITCH);
}

export class OrbitCameraRig {
  private readonly controls: OrbitControls<PerspectiveCamera>;
  private readonly targetScratch = new Vector3();
  private readonly offsetScratch = new Vector3();
  private readonly sphericalScratch = new Spherical();
  private attachedElement: HTMLElement | null = null;
  private disposed = false;

  constructor(camera: PerspectiveCamera = new PerspectiveCamera(55, 16 / 9, 0.1, 200)) {
    this.controls = new OrbitControls(camera, null);
    this.controls.enabled = false;
    this.controls.enableDamping = true;
    this.controls.dampingFactor = DEFAULT_DAMPING_FACTOR;
    this.controls.enablePan = true;
    this.controls.enableZoom = true;
    this.controls.enableRotate = true;
    this.controls.screenSpacePanning = true;
    this.controls.minPolarAngle = MIN_POLAR_ANGLE;
    this.controls.maxPolarAngle = MAX_POLAR_ANGLE;
    this.controls.minDistance = MIN_DISTANCE;
    this.controls.maxDistance = MAX_DISTANCE;

    this.setDefaultPose();
    this.controls.saveState();
  }

  get isAttached(): boolean {
    return this.attachedElement !== null;
  }

  get enabled(): boolean {
    return this.controls.enabled;
  }

  attach(domElement: HTMLElement): void {
    if (this.disposed) return;
    if (this.attachedElement === domElement) {
      this.controls.enabled = true;
      return;
    }
    this.detach();
    this.controls.connect(domElement);
    this.controls.enabled = true;
    this.attachedElement = domElement;
  }

  detach(): void {
    this.controls.enabled = false;
    if (this.controls.domElement !== null) {
      this.controls.disconnect();
      this.controls.domElement = null;
    }
    this.attachedElement = null;
  }

  orbit(deltaYaw: number, deltaPitch: number): void {
    if (this.disposed) return;
    this.runImmediate(() => {
      this.controls.rotateLeft(-deltaYaw);
      this.controls.rotateUp(deltaPitch);
    });
  }

  zoom(deltaDistance: number): void {
    if (this.disposed) return;
    const current = Math.max(this.controls.getDistance(), MIN_DISTANCE);
    const desired = Math.max(current + deltaDistance, 0.001);
    this.runImmediate(() => {
      if (desired < current) {
        this.controls.dollyIn(desired / current);
      } else if (desired > current) {
        this.controls.dollyOut(current / desired);
      }
    });
  }

  reset(): void {
    if (this.disposed) return;
    this.controls.reset();
  }

  setTopDown(span: number): void {
    if (this.disposed) return;
    this.targetScratch.set(0, 0, 0);
    this.sphericalScratch.set(
      MathUtils.clamp(span * 1.15, MIN_DISTANCE, MAX_DISTANCE),
      MIN_POLAR_ANGLE,
      0,
    );
    this.snapPose(this.targetScratch, this.sphericalScratch);
  }

  focusOn(x: number, y: number, z: number, distance: number): void {
    if (this.disposed) return;
    this.targetScratch.set(x, y, z);
    this.sphericalScratch.set(
      MathUtils.clamp(distance, MIN_DISTANCE, MAX_DISTANCE),
      pitchToPolar(0.5),
      this.controls.getAzimuthalAngle(),
    );
    this.snapPose(this.targetScratch, this.sphericalScratch);
  }

  apply(camera: PerspectiveCamera, dtSeconds?: number): boolean {
    if (this.disposed) return false;
    if (dtSeconds !== undefined && Number.isFinite(dtSeconds) && dtSeconds > 0) {
      this.controls.dampingFactor =
        1 - Math.exp(-DAMPING_RATE * Math.min(dtSeconds, MAX_DAMPING_DT));
    } else {
      this.controls.dampingFactor = DEFAULT_DAMPING_FACTOR;
    }
    const changed = this.controls.update();
    if (camera !== this.controls.object) {
      camera.position.copy(this.controls.object.position);
      camera.lookAt(this.controls.target);
    }
    return changed;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.controls.enabled = false;
    if (this.controls.domElement !== null) {
      this.controls.dispose();
      this.controls.domElement = null;
    }
    this.attachedElement = null;
  }

  private setDefaultPose(): void {
    this.sphericalScratch.set(DEFAULT_DISTANCE, pitchToPolar(DEFAULT_PITCH), DEFAULT_YAW);
    this.controls.target.copy(DEFAULT_TARGET);
    this.controls.object.position
      .copy(DEFAULT_TARGET)
      .add(this.offsetScratch.setFromSpherical(this.sphericalScratch));
    this.runImmediate(() => {
      // Sync OrbitControls internal spherical angles and lookAt with the initial pose.
    });
  }

  private snapPose(target: Vector3, spherical: Spherical): void {
    const savedTarget0 = this.controls.target0.clone();
    const savedPos0 = this.controls.position0.clone();
    this.controls.target0.copy(target);
    this.controls.position0.copy(target).add(this.offsetScratch.setFromSpherical(spherical));
    this.controls.reset();
    this.controls.target0.copy(savedTarget0);
    this.controls.position0.copy(savedPos0);
  }

  private runImmediate(action: () => void): void {
    const wasDamping = this.controls.enableDamping;
    this.controls.enableDamping = false;
    action();
    this.controls.update();
    this.controls.enableDamping = wasDamping;
  }
}
