import { MAX_LOOK_PITCH_RADIANS, tick } from "@greyboxed/contracts";
import { describe, expect, it, vi } from "vitest";
import {
  type InputEventTarget,
  KeyboardInputSource,
  type KeyInputEventLike,
  type PointerMoveEventLike,
} from "../src/keyboard-input";

type ListenerArgs =
  | [type: "keydown", listener: (event: KeyInputEventLike) => void]
  | [type: "keyup", listener: (event: KeyInputEventLike) => void]
  | [type: "mousemove", listener: (event: PointerMoveEventLike) => void]
  | [type: "blur", listener: () => void];

class FakeWindowTarget implements InputEventTarget {
  readonly document: { pointerLockElement: unknown } = { pointerLockElement: null };
  private readonly keydownListeners = new Set<(event: KeyInputEventLike) => void>();
  private readonly keyupListeners = new Set<(event: KeyInputEventLike) => void>();
  private readonly mousemoveListeners = new Set<(event: PointerMoveEventLike) => void>();
  private readonly blurListeners = new Set<() => void>();

  addEventListener(...args: ListenerArgs): void {
    if (args[0] === "keydown") {
      this.keydownListeners.add(args[1]);
    } else if (args[0] === "keyup") {
      this.keyupListeners.add(args[1]);
    } else if (args[0] === "mousemove") {
      this.mousemoveListeners.add(args[1]);
    } else {
      this.blurListeners.add(args[1]);
    }
  }

  removeEventListener(...args: ListenerArgs): void {
    if (args[0] === "keydown") {
      this.keydownListeners.delete(args[1]);
    } else if (args[0] === "keyup") {
      this.keyupListeners.delete(args[1]);
    } else if (args[0] === "mousemove") {
      this.mousemoveListeners.delete(args[1]);
    } else {
      this.blurListeners.delete(args[1]);
    }
  }

  emitKeyDown(event: KeyInputEventLike): void {
    for (const listener of this.keydownListeners) {
      listener(event);
    }
  }

  emitKeyUp(event: KeyInputEventLike): void {
    for (const listener of this.keyupListeners) {
      listener(event);
    }
  }

  emitMouseMove(event: PointerMoveEventLike): void {
    for (const listener of this.mousemoveListeners) {
      listener(event);
    }
  }

  emitBlur(): void {
    for (const listener of this.blurListeners) {
      listener();
    }
  }

  get totalListeners(): number {
    return (
      this.keydownListeners.size +
      this.keyupListeners.size +
      this.mousemoveListeners.size +
      this.blurListeners.size
    );
  }
}

describe("KeyboardInputSource", () => {
  it("latches sub-tick Space taps, tracks 3D lookYaw/lookPitch via keys and pointer, and resets cleanly", () => {
    const fakeWin = new FakeWindowTarget();
    const source = new KeyboardInputSource(fakeWin);

    const preventDefault = vi.fn();
    fakeWin.emitKeyDown({ code: "Space", repeat: false, preventDefault });
    fakeWin.emitKeyUp({ code: "Space" });
    expect(preventDefault).toHaveBeenCalledTimes(1);

    const frame0 = source.sampleFrame(tick(0));
    expect(frame0.intent.jump).toBe(true);

    const frame1 = source.sampleFrame(tick(1));
    expect(frame1.intent.jump).toBe(false);

    fakeWin.emitKeyDown({ code: "KeyQ", repeat: false });
    fakeWin.emitMouseMove({ buttons: 1, movementX: -100, movementY: -2000 });
    const frame2 = source.sampleFrame(tick(2));
    expect(frame2.intent.lookYaw).toBeGreaterThan(0.3);
    expect(frame2.intent.lookPitch).toBe(MAX_LOOK_PITCH_RADIANS);

    fakeWin.emitMouseMove({ buttons: 0, movementX: 500, movementY: 500 });
    expect(source.sampleFrame(tick(3)).intent.lookPitch).toBe(MAX_LOOK_PITCH_RADIANS);

    fakeWin.emitKeyDown({ code: "KeyR", repeat: false });
    const resetFrame = source.sampleFrame(tick(4));
    expect(resetFrame.intent.reset).toBe(true);
    expect(resetFrame.intent.lookYaw).toBe(0);
    expect(resetFrame.intent.lookPitch).toBe(0);

    fakeWin.emitKeyDown({ code: "KeyF", repeat: false });
    expect(source.sampleFrame(tick(5)).intent.interact).toBe(true);
    expect(source.sampleFrame(tick(6)).intent.interact).toBe(false);

    fakeWin.emitKeyDown({ code: "KeyF", repeat: true });
    expect(source.sampleFrame(tick(7)).intent.interact).toBe(false);

    fakeWin.emitKeyDown({ code: "KeyF", repeat: false });
    fakeWin.emitKeyDown({ code: "KeyD", repeat: false });
    fakeWin.emitBlur();
    const blurred = source.sampleFrame(tick(8));
    expect(blurred.intent.moveX).toBe(0);
    expect(blurred.intent.interact).toBe(false);

    source.triggerInteract();
    expect(source.sampleFrame(tick(9)).intent.interact).toBe(true);
    expect(source.sampleFrame(tick(10)).intent.interact).toBe(false);

    source.dispose();
    expect(fakeWin.totalListeners).toBe(0);
  });
});
