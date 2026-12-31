import type { InputFrame, InputSource, PlayerIntent, Tick } from "@greyboxed/contracts";
import { LookOrientationState } from "./look-orientation";

export class CompositeInputSource implements InputSource {
  private readonly sources: readonly InputSource[];
  private readonly orientation: LookOrientationState;

  constructor(
    sources: readonly InputSource[],
    orientation: LookOrientationState = new LookOrientationState(),
  ) {
    this.sources = sources;
    this.orientation = orientation;
  }

  sampleFrame(targetTick: Tick): InputFrame {
    let moveX = 0;
    let moveZ = 0;
    let jump = false;
    let reset = false;

    for (const source of this.sources) {
      const { intent } = source.sampleFrame(targetTick);
      moveX += intent.moveX;
      moveZ += intent.moveZ;
      jump = jump || intent.jump;
      reset = reset || intent.reset;
    }

    const magnitude = Math.hypot(moveX, moveZ);
    if (magnitude > 1) {
      moveX /= magnitude;
      moveZ /= magnitude;
    }

    if (reset) {
      this.orientation.reset();
    }

    const intent: PlayerIntent = {
      moveX,
      moveZ,
      lookYaw: this.orientation.yaw,
      lookPitch: this.orientation.pitch,
      jump,
      reset,
    };
    return { tick: targetTick, intent };
  }

  dispose(): void {
    for (const source of this.sources) {
      source.dispose();
    }
  }
}
