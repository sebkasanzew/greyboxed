import { type InputSource, radians, tick } from "@greyboxed/contracts";
import { describe, expect, it, vi } from "vitest";
import { CompositeInputSource } from "../src/composite-input";
import { GamepadInputSource, type GamepadLike } from "../src/gamepad-input";
import {
  type InputEventTarget,
  KeyboardInputSource,
  type KeyInputEventLike,
  type PointerMoveEventLike,
} from "../src/keyboard-input";
import { LookOrientationState } from "../src/look-orientation";

type ListenerArgs =
  | [type: "keydown", listener: (event: KeyInputEventLike) => void]
  | [type: "keyup", listener: (event: KeyInputEventLike) => void]
  | [type: "mousemove", listener: (event: PointerMoveEventLike) => void]
  | [type: "blur", listener: () => void];

function createFakeKeyboardTarget(): InputEventTarget & {
  drag(movementX: number, movementY: number): void;
  keyDown(code: string): void;
} {
  const moveListeners = new Set<(event: PointerMoveEventLike) => void>();
  const keyListeners = new Set<(event: KeyInputEventLike) => void>();
  return {
    document: { pointerLockElement: null },
    addEventListener(...args: ListenerArgs): void {
      if (args[0] === "mousemove") {
        moveListeners.add(args[1]);
      } else if (args[0] === "keydown") {
        keyListeners.add(args[1]);
      }
    },
    removeEventListener(...args: ListenerArgs): void {
      if (args[0] === "mousemove") {
        moveListeners.delete(args[1]);
      } else if (args[0] === "keydown") {
        keyListeners.delete(args[1]);
      }
    },
    drag(movementX: number, movementY: number): void {
      for (const listener of moveListeners) {
        listener({ buttons: 1, movementX, movementY });
      }
    },
    keyDown(code: string): void {
      for (const listener of keyListeners) {
        listener({ code, repeat: false });
      }
    },
  };
}

function stubSource(
  moveX: number,
  moveZ: number,
  jump: boolean,
  reset: boolean,
  orientation: LookOrientationState,
  lookDeltaYaw = 0,
): InputSource & { disposed: boolean } {
  const source = {
    disposed: false,
    sampleFrame(targetTick: ReturnType<typeof tick>) {
      orientation.applyDelta(lookDeltaYaw, 0);
      return {
        tick: targetTick,
        intent: {
          moveX,
          moveZ,
          lookYaw: orientation.yaw,
          lookPitch: orientation.pitch,
          jump,
          reset,
        },
      };
    },
    dispose(): void {
      source.disposed = true;
    },
  };
  return source;
}

describe("CompositeInputSource", () => {
  it("preserves shared 3D look across mouse drag, gamepad right-stick, and touch without snapping to zero", () => {
    const orientation = new LookOrientationState();
    const kbTarget = createFakeKeyboardTarget();
    const kb = new KeyboardInputSource(kbTarget, orientation);

    let pads: readonly (GamepadLike | null)[] = [];
    const pad = new GamepadInputSource({
      provider: () => pads,
      orientation,
      lookSensitivity: 0.2,
    });

    const composite = new CompositeInputSource([kb, pad], orientation);

    // Mouse drags left (+yaw) and up (+pitch)
    kbTarget.drag(-100, -50);
    const f0 = composite.sampleFrame(tick(0));
    expect(f0.intent.lookYaw).toBeCloseTo(0.3, 6);
    expect(f0.intent.lookPitch).toBeCloseTo(0.15, 6);

    // Gamepad connects and pushes right stick right (-yaw) from current orientation (no snap to 0!)
    pads = [
      {
        connected: true,
        mapping: "standard",
        axes: [0, 0, 1, 0],
        buttons: [{ pressed: false }],
      },
    ];
    const f1 = composite.sampleFrame(tick(1));
    expect(f1.intent.lookYaw).toBeCloseTo(0.1, 6);
    expect(f1.intent.lookPitch).toBeCloseTo(0.15, 6);

    // Touch applies delta directly onto shared orientation (no snap to 0!)
    pads = [];
    orientation.applyDelta(0.25, -0.05);
    const f2 = composite.sampleFrame(tick(2));
    expect(f2.intent.lookYaw).toBeCloseTo(0.35, 6);
    expect(f2.intent.lookPitch).toBeCloseTo(0.1, 6);

    // Reset via keyboard resets shared orientation to exact 0
    kbTarget.keyDown("KeyR");
    const f3 = composite.sampleFrame(tick(3));
    expect(f3.intent.reset).toBe(true);
    expect(f3.intent.lookYaw).toBe(radians(0));
    expect(f3.intent.lookPitch).toBe(radians(0));

    composite.dispose();
  });

  it("normalizes combined move vector, ORs jump/reset, resets after sibling look deltas, and disposes children", () => {
    const orientation = new LookOrientationState();
    orientation.applyDelta(0.4, 0.2);

    const a = stubSource(1, 0, false, true, orientation, 0);
    const b = stubSource(0, 1, true, false, orientation, 0.3);
    const disposeSpy = vi.spyOn(a, "dispose");
    const composite = new CompositeInputSource([a, b], orientation);

    const frame = composite.sampleFrame(tick(7));
    expect(frame.tick).toBe(tick(7));
    expect(frame.intent.moveX).toBeCloseTo(Math.SQRT1_2, 6);
    expect(frame.intent.moveZ).toBeCloseTo(Math.SQRT1_2, 6);
    expect(frame.intent.jump).toBe(true);
    expect(frame.intent.reset).toBe(true);
    expect(frame.intent.lookYaw).toBe(0);
    expect(frame.intent.lookPitch).toBe(0);
    expect(orientation.yaw).toBe(0);
    expect(orientation.pitch).toBe(0);

    composite.dispose();
    expect(disposeSpy).toHaveBeenCalledTimes(1);
    expect(a.disposed).toBe(true);
    expect(b.disposed).toBe(true);
  });
});
