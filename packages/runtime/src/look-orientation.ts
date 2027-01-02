import { MAX_LOOK_PITCH_RADIANS, type Radians, radians } from "@greyboxed/contracts";

const TWO_PI = Math.PI * 2;
const MIN_LOOK_PITCH = 0 - MAX_LOOK_PITCH_RADIANS;

/** Wraps an angle in radians into `[-π, π)`. */
export function wrapAngle(angle: number): number {
  return ((((angle + Math.PI) % TWO_PI) + TWO_PI) % TWO_PI) - Math.PI;
}

/** Clamps pitch in radians within `[-MAX_LOOK_PITCH_RADIANS, MAX_LOOK_PITCH_RADIANS]`. */
export function clampPitch(angle: number): number {
  return Math.min(Math.max(angle, MIN_LOOK_PITCH), MAX_LOOK_PITCH_RADIANS);
}

/** Shared yaw/pitch orientation accumulator read by keyboard, gamepad, and touch inputs. */
export class LookOrientationState {
  private yawValue = 0;
  private pitchValue = 0;

  get yaw(): Radians {
    return radians(this.yawValue);
  }

  get pitch(): Radians {
    return radians(this.pitchValue);
  }

  applyDelta(deltaYaw: number, deltaPitch: number): void {
    if (Number.isFinite(deltaYaw) && deltaYaw !== 0) {
      this.yawValue = wrapAngle(this.yawValue + deltaYaw);
    }
    if (Number.isFinite(deltaPitch) && deltaPitch !== 0) {
      this.pitchValue = clampPitch(this.pitchValue + deltaPitch);
    }
  }

  reset(): void {
    this.yawValue = 0;
    this.pitchValue = 0;
  }
}
