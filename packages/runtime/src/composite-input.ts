import type { InputFrame, InputSource, PlayerIntent, Tick } from "@greyboxed/contracts";
import { LookOrientationState } from "./look-orientation";

export type InputSourceKind = "keyboard" | "gamepad" | "touch";

interface ActivityInputSource extends InputSource {
  setEnabled?(enabled: boolean): void;
  getActivityVersion?(): number;
}

interface NamedInputSource {
  readonly kind: InputSourceKind;
  readonly source: ActivityInputSource;
}

interface CompositeAccumulator {
  moveX: number;
  moveZ: number;
  jump: boolean;
  interact: boolean;
  reset: boolean;
}

function hasIntentActivity(intent: PlayerIntent): boolean {
  return intent.moveX !== 0 || intent.moveZ !== 0 || intent.jump || intent.interact || intent.reset;
}

function readActivityVersion(source: ActivityInputSource): number {
  return source.getActivityVersion?.() ?? 0;
}

function normalizeMove(moveX: number, moveZ: number): readonly [number, number] {
  const magnitude = Math.hypot(moveX, moveZ);
  return magnitude > 1 ? [moveX / magnitude, moveZ / magnitude] : [moveX, moveZ];
}

/** Combines multiple named input sources (keyboard, gamepad, touch) into one {@link InputSource}. */
export class CompositeInputSource implements InputSource {
  private readonly entries: readonly NamedInputSource[];
  private readonly orientation: LookOrientationState;
  private readonly lastVersions: number[];
  private activeSource: InputSourceKind;
  private enabled = true;

  constructor(
    entries: readonly NamedInputSource[],
    orientation: LookOrientationState = new LookOrientationState(),
  ) {
    this.entries = entries;
    this.orientation = orientation;
    this.lastVersions = entries.map((entry) => readActivityVersion(entry.source));
    this.activeSource = entries[0]?.kind ?? "keyboard";
  }

  getActiveSource(): InputSourceKind {
    return this.activeSource;
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    for (const entry of this.entries) {
      entry.source.setEnabled?.(enabled);
    }
  }

  sampleFrame(targetTick: Tick): InputFrame {
    if (!this.enabled) {
      return this.buildFrame(targetTick, 0, 0, false, false, false);
    }

    const acc: CompositeAccumulator = {
      moveX: 0,
      moveZ: 0,
      jump: false,
      interact: false,
      reset: false,
    };

    for (let i = 0; i < this.entries.length; i += 1) {
      const entry = this.entries[i];
      if (entry !== undefined) {
        this.mergeEntry(i, entry, targetTick, acc);
      }
    }

    const [moveX, moveZ] = normalizeMove(acc.moveX, acc.moveZ);
    if (acc.reset) {
      this.orientation.reset();
    }
    return this.buildFrame(targetTick, moveX, moveZ, acc.jump, acc.interact, acc.reset);
  }

  dispose(): void {
    for (const entry of this.entries) {
      entry.source.dispose();
    }
  }

  private mergeEntry(
    index: number,
    entry: NamedInputSource,
    targetTick: Tick,
    acc: CompositeAccumulator,
  ): void {
    const yawBefore = this.orientation.yaw;
    const pitchBefore = this.orientation.pitch;
    const { intent } = entry.source.sampleFrame(targetTick);
    const nextVersion = readActivityVersion(entry.source);
    const versionChanged = nextVersion !== (this.lastVersions[index] ?? 0);
    this.lastVersions[index] = nextVersion;
    const lookChanged =
      this.orientation.yaw !== yawBefore || this.orientation.pitch !== pitchBefore;

    if (versionChanged || lookChanged || hasIntentActivity(intent)) {
      this.activeSource = entry.kind;
    }

    acc.moveX += intent.moveX;
    acc.moveZ += intent.moveZ;
    acc.jump = acc.jump || intent.jump;
    acc.interact = acc.interact || intent.interact;
    acc.reset = acc.reset || intent.reset;
  }

  private buildFrame(
    targetTick: Tick,
    moveX: number,
    moveZ: number,
    jump: boolean,
    interact: boolean,
    reset: boolean,
  ): InputFrame {
    const intent: PlayerIntent = {
      moveX,
      moveZ,
      lookYaw: this.orientation.yaw,
      lookPitch: this.orientation.pitch,
      jump,
      interact,
      reset,
    };
    return { tick: targetTick, intent };
  }
}
