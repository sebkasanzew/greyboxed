import type { InputFrame, PlayerIntent, Tick } from "@greyboxed/contracts";

export const EMPTY_INTENT: PlayerIntent = {
  moveX: 0,
  moveZ: 0,
  jump: false,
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

export function sanitizeIntent(intent: PlayerIntent): PlayerIntent {
  return {
    moveX: sanitizeAxis(intent.moveX),
    moveZ: sanitizeAxis(intent.moveZ),
    jump: intent.jump,
    reset: intent.reset,
  };
}

export function createInputFrame(targetTick: Tick, intent: PlayerIntent): InputFrame {
  return {
    tick: targetTick,
    intent: sanitizeIntent(intent),
  };
}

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
