import {
  type InputFrame,
  MAX_LOOK_PITCH_RADIANS,
  type PlayerIntent,
  type PlayerIntentInput,
  type Radians,
  radians,
  type Tick,
} from "@greyboxed/contracts";

export const EMPTY_INTENT: PlayerIntent = {
  moveX: 0,
  moveZ: 0,
  lookYaw: radians(0),
  lookPitch: radians(0),
  jump: false,
  interact: false,
  reset: false,
};

function sanitizeAxis(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  if (value > 1) {
    return 1;
  }
  if (value < -1) {
    return -1;
  }
  return value;
}

function sanitizeAngle(value: number | undefined): Radians {
  if (value === undefined || !Number.isFinite(value)) {
    return radians(0);
  }
  const twoPi = Math.PI * 2;
  const wrapped = ((((value + Math.PI) % twoPi) + twoPi) % twoPi) - Math.PI;
  return radians(wrapped);
}

function sanitizePitch(value: number | undefined): Radians {
  if (value === undefined || !Number.isFinite(value)) {
    return radians(0);
  }
  if (value > MAX_LOOK_PITCH_RADIANS) {
    return MAX_LOOK_PITCH_RADIANS;
  }
  const minPitch = 0 - MAX_LOOK_PITCH_RADIANS;
  if (value < minPitch) {
    return radians(minPitch);
  }
  return radians(value);
}

/** Clamps and wraps raw {@link PlayerIntentInput} into a deterministic {@link PlayerIntent}. */
export function sanitizeIntent(intent: PlayerIntentInput): PlayerIntent {
  return {
    moveX: sanitizeAxis(intent.moveX),
    moveZ: sanitizeAxis(intent.moveZ),
    lookYaw: sanitizeAngle(intent.lookYaw),
    lookPitch: sanitizePitch(intent.lookPitch),
    jump: intent.jump,
    interact: Boolean(intent.interact),
    reset: intent.reset,
  };
}

/** Creates a sanitized {@link InputFrame} stamped for `targetTick`. */
export function createInputFrame(targetTick: Tick, intent: PlayerIntentInput): InputFrame {
  return {
    tick: targetTick,
    intent: sanitizeIntent(intent),
  };
}

/** Bounded per-tick queue buffering incoming {@link InputFrame} messages for deterministic consumption. */
export class InputFrameQueue {
  private readonly capacity: number;
  private readonly frames = new Map<Tick, InputFrame>();

  constructor(capacity = 32) {
    if (!Number.isInteger(capacity) || capacity <= 0) {
      throw new RangeError("InputFrameQueue capacity must be a positive integer");
    }
    this.capacity = capacity;
  }

  get size(): number {
    return this.frames.size;
  }

  submit(frame: InputFrame): void {
    const clean = createInputFrame(frame.tick, frame.intent);
    if (!this.frames.has(clean.tick) && this.frames.size >= this.capacity) {
      const oldest = this.frames.keys().next().value;
      if (oldest !== undefined) {
        this.frames.delete(oldest);
      }
    }
    this.frames.set(clean.tick, clean);
  }

  consumeForTick(targetTick: Tick): InputFrame {
    for (const queuedTick of this.frames.keys()) {
      if (queuedTick < targetTick) {
        this.frames.delete(queuedTick);
      }
    }

    const existing = this.frames.get(targetTick);
    if (existing !== undefined) {
      this.frames.delete(targetTick);
      return existing;
    }

    return { tick: targetTick, intent: EMPTY_INTENT };
  }

  clear(): void {
    this.frames.clear();
  }
}
