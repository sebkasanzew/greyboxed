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
  interact: boolean,
  reset: boolean,
  orientation: LookOrientationState,
  lookDeltaYaw = 0,
): InputSource & { disposed: boolean; enabled: boolean; setEnabled(next: boolean): void } {
  const source = {
    disposed: false,
    enabled: true,
    setEnabled(next: boolean): void {
      source.enabled = next;
    },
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
          interact,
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
  it("preserves shared 3D look and tracks active input source across keyboard and gamepad", () => {
    const orientation = new LookOrientationState();
    const kbTarget = createFakeKeyboardTarget();
    const kb = new KeyboardInputSource(kbTarget, orientation);

    let pads: readonly (GamepadLike | null)[] = [];
    const pad = new GamepadInputSource({
      provider: () => pads,
      orientation,
      lookSensitivity: 0.2,
    });

    const composite = new CompositeInputSource(
      [
        { kind: "keyboard", source: kb },
        { kind: "gamepad", source: pad },
      ],
      orientation,
    );

    expect(composite.getActiveSource()).toBe("keyboard");

    // Mouse drags left (+yaw) and up (+pitch)
    kbTarget.drag(-100, -50);
    const f0 = composite.sampleFrame(tick(0));
    expect(f0.intent.lookYaw).toBeCloseTo(0.3, 6);
    expect(f0.intent.lookPitch).toBeCloseTo(0.15, 6);
    expect(composite.getActiveSource()).toBe("keyboard");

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
    expect(composite.getActiveSource()).toBe("gamepad");

    // Reset via keyboard switches active source back and resets orientation to exact 0
    pads = [];
    kbTarget.keyDown("KeyR");
    const f2 = composite.sampleFrame(tick(2));
    expect(f2.intent.reset).toBe(true);
    expect(f2.intent.lookYaw).toBe(radians(0));
    expect(f2.intent.lookPitch).toBe(radians(0));
    expect(composite.getActiveSource()).toBe("keyboard");

    // Disabling returns neutral intent and forwards setEnabled to child sources
    expect(kb.getActivityVersion()).toBeGreaterThan(0);
    expect(pad.getActivityVersion()).toBeGreaterThan(0);
    kb.setEnabled(false);
    pad.setEnabled(false);
    kb.setEnabled(true);
    pad.setEnabled(true);
    composite.setEnabled(false);
    kbTarget.keyDown("Space");
    const disabled = composite.sampleFrame(tick(3));
    expect(disabled.intent.jump).toBe(false);
    expect(disabled.intent.moveX).toBe(0);

    composite.dispose();
  });

  it("normalizes move vector, ORs jump/interact/reset, resets after sibling look deltas, and disposes children", () => {
    const orientation = new LookOrientationState();
    orientation.applyDelta(0.4, 0.2);

    const a = stubSource(1, 0, false, true, true, orientation, 0);
    const b = stubSource(0, 1, true, false, false, orientation, 0.3);
    const disposeSpy = vi.spyOn(a, "dispose");
    const composite = new CompositeInputSource(
      [
        { kind: "keyboard", source: a },
        { kind: "touch", source: b },
      ],
      orientation,
    );

    const frame = composite.sampleFrame(tick(7));
    expect(frame.tick).toBe(tick(7));
    expect(frame.intent.moveX).toBeCloseTo(Math.SQRT1_2, 6);
    expect(frame.intent.moveZ).toBeCloseTo(Math.SQRT1_2, 6);
    expect(frame.intent.jump).toBe(true);
    expect(frame.intent.interact).toBe(true);
    expect(frame.intent.reset).toBe(true);
    expect(frame.intent.lookYaw).toBe(0);
    expect(frame.intent.lookPitch).toBe(0);
    expect(composite.getActiveSource()).toBe("touch");

    composite.setEnabled(false);
    expect(a.enabled).toBe(false);
    expect(b.enabled).toBe(false);

    composite.dispose();
    expect(disposeSpy).toHaveBeenCalledTimes(1);
    expect(a.disposed).toBe(true);
    expect(b.disposed).toBe(true);
  });
});
