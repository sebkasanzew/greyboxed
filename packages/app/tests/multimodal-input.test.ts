import { MAX_LOOK_PITCH_RADIANS, tick } from "@greyboxed/contracts";
import { describe, expect, it } from "vitest";
import { applyRadialDeadzone, GamepadInputSource, type GamepadLike } from "../src/gamepad-input";
import { clampPitch, LookOrientationState, wrapAngle } from "../src/look-orientation";
import { TouchInputSource } from "../src/touch-input";
import { FakeDocument, FakeWindow, makePointer } from "./fake-touch-dom";

function createPad(overrides: Partial<GamepadLike> = {}): GamepadLike {
  return {
    connected: true,
    mapping: "standard",
    axes: [0, 0, 0, 0],
    buttons: Array.from({ length: 12 }, () => ({ pressed: false })),
    ...overrides,
  };
}

function padWithButtons(
  pressedIndices: readonly number[],
  axes: readonly number[] = [0, 0, 0, 0],
): GamepadLike {
  const pressedSet = new Set(pressedIndices);
  return createPad({
    axes,
    buttons: Array.from({ length: 12 }, (_, idx) => ({ pressed: pressedSet.has(idx) })),
  });
}

describe("LookOrientationState", () => {
  it("wraps yaw into [-pi, pi], clamps pitch to MAX_LOOK_PITCH_RADIANS, and resets to zero", () => {
    expect(wrapAngle(Math.PI * 2.5)).toBeCloseTo(Math.PI * 0.5, 10);
    expect(wrapAngle(-Math.PI * 2.5)).toBeCloseTo(-Math.PI * 0.5, 10);
    expect(clampPitch(10)).toBe(MAX_LOOK_PITCH_RADIANS);
    expect(clampPitch(-10)).toBe(0 - MAX_LOOK_PITCH_RADIANS);

    const orientation = new LookOrientationState();
    orientation.applyDelta(Math.PI * 1.25, 0.5);
    expect(orientation.yaw).toBeCloseTo(-Math.PI * 0.75, 10);
    expect(orientation.pitch).toBeCloseTo(0.5, 10);

    orientation.applyDelta(0, 5);
    expect(orientation.pitch).toBe(MAX_LOOK_PITCH_RADIANS);

    orientation.reset();
    expect(orientation.yaw).toBe(0);
    expect(orientation.pitch).toBe(0);
  });
});

describe("GamepadInputSource", () => {
  it("applies a continuous scaled radial deadzone clamped to unit magnitude", () => {
    expect(applyRadialDeadzone(0.1, 0.1, 0.15)).toEqual({ x: 0, y: 0 });
    expect(applyRadialDeadzone(0.15, 0, 0.15)).toEqual({ x: 0, y: 0 });

    const edge = applyRadialDeadzone(0.16, 0, 0.15);
    expect(edge.x).toBeGreaterThan(0);
    expect(edge.x).toBeCloseTo(0.01 / 0.85, 6);
    expect(edge.y).toBe(0);

    const mid = applyRadialDeadzone(0.575, 0, 0.15);
    expect(mid.x).toBeCloseTo(0.5, 6);

    const diag = applyRadialDeadzone(1, 1, 0.15);
    expect(Math.hypot(diag.x, diag.y)).toBeCloseTo(1, 6);
    expect(diag.x).toBeCloseTo(Math.SQRT1_2, 6);
    expect(diag.y).toBeCloseTo(Math.SQRT1_2, 6);
  });

  it("prefers standard-mapped gamepads, orbits 3D look, holds jump, latches reset on buttons 3/8, and cleans up on dispose", () => {
    let pads: readonly (GamepadLike | null)[] = [
      createPad({ mapping: "", axes: [1, 0, 0, 0] }),
      padWithButtons([], [0.575, 0, 0, -0.575]),
    ];
    const orientation = new LookOrientationState();
    const source = new GamepadInputSource({
      provider: () => pads,
      orientation,
      deadzone: 0.15,
      lookSensitivity: 0.1,
    });

    const f0 = source.sampleFrame(tick(0));
    expect(f0.intent.moveX).toBeCloseTo(0.5, 6);
    expect(f0.intent.moveZ).toBe(0);
    expect(f0.intent.lookYaw).toBe(0);
    expect(f0.intent.lookPitch).toBeCloseTo(0.05, 6);
    expect(f0.intent.jump).toBe(false);
    expect(f0.intent.reset).toBe(false);

    // Right stick X positive turns right (decreases lookYaw)
    pads = [padWithButtons([], [0, 0.575, 1, 0])];
    const f0b = source.sampleFrame(tick(0));
    expect(f0b.intent.moveX).toBe(0);
    expect(f0b.intent.moveZ).toBeCloseTo(0.5, 6);
    expect(f0b.intent.lookYaw).toBeCloseTo(-0.1, 6);
    expect(f0b.intent.lookPitch).toBeCloseTo(0.05, 6);

    // Held jump emits true every tick; interact (button 2) and reset (button 3) latch on rising edge
    pads = [padWithButtons([0, 2, 3])];
    const f1 = source.sampleFrame(tick(1));
    expect(f1.intent.jump).toBe(true);
    expect(f1.intent.interact).toBe(true);
    expect(f1.intent.reset).toBe(true);
    expect(f1.intent.lookYaw).toBe(0);
    expect(f1.intent.lookPitch).toBe(0);

    const f2 = source.sampleFrame(tick(2));
    expect(f2.intent.jump).toBe(true);
    expect(f2.intent.interact).toBe(false);
    expect(f2.intent.reset).toBe(false);

    // Button 8 also triggers rising-edge reset even on same tick button 3 releases
    pads = [padWithButtons([8], [0, 0, -1, 0])];
    const f3 = source.sampleFrame(tick(3));
    expect(f3.intent.reset).toBe(true);
    expect(f3.intent.jump).toBe(false);
    expect(f3.intent.lookYaw).toBe(0);

    // Disconnect clears latched state; reconnect triggers fresh rising edge
    pads = [null];
    const f4 = source.sampleFrame(tick(4));
    expect(f4.intent.moveX).toBe(0);
    expect(f4.intent.reset).toBe(false);

    pads = [padWithButtons([8])];
    expect(source.sampleFrame(tick(5)).intent.reset).toBe(true);

    // Dispose stops polling
    source.dispose();
    pads = [padWithButtons([0], [1, 1, 1, 1])];
    const f6 = source.sampleFrame(tick(6));
    expect(f6.intent.moveX).toBe(0);
    expect(f6.intent.jump).toBe(false);
  });
});

describe("TouchInputSource", () => {
  it("stays hidden for mouse pointerdown and reveals on first touch pointerdown", () => {
    const win = new FakeWindow(false);
    const doc = new FakeDocument(win);
    const root = doc.createElement("div");
    const source = new TouchInputSource(root);
    const overlay = root.findByTestId("touch-controls");

    expect(overlay?.classList.contains("is-visible")).toBe(false);
    win.dispatch("pointerdown", makePointer(1, 10, 10, "mouse"));
    expect(overlay?.classList.contains("is-visible")).toBe(false);

    win.dispatch("pointerdown", makePointer(1, 10, 10, "touch"));
    expect(overlay?.classList.contains("is-visible")).toBe(true);
    source.dispose();
    expect(overlay?.removed).toBe(true);
    expect(win.listenerCount).toBe(0);
  });

  it("tracks independent pointerIds across stick, look, jump, reset, cancel, and blur", () => {
    const win = new FakeWindow(true);
    const doc = new FakeDocument(win);
    const root = doc.createElement("div");
    const source = new TouchInputSource(root, {
      orientation: new LookOrientationState(),
      maxStickRadiusPx: 50,
      lookSensitivity: 0.01,
    });

    const stick = root.findByTestId("touch-stick-move");
    const lookPad = root.findByTestId("touch-pad-look");
    const jumpBtn = root.findByTestId("touch-btn-jump");
    const resetBtn = root.findByTestId("touch-btn-reset");
    const knob = stick?.children[0];

    stick?.dispatch("pointerdown", makePointer(10, 50, 50));
    win.dispatch("pointermove", makePointer(10, 125, 50));
    lookPad?.dispatch("pointerdown", makePointer(11, 300, 200));
    win.dispatch("pointermove", makePointer(11, 320, 190));
    jumpBtn?.dispatch("pointerdown", makePointer(12, 400, 400));

    expect(knob?.style.transform).toBe("translate3d(50.0px, 0.0px, 0px)");
    const f0 = source.sampleFrame(tick(0));
    expect(f0.intent.moveX).toBeCloseTo(1, 5);
    expect(f0.intent.moveZ).toBeCloseTo(0, 5);
    expect(f0.intent.lookYaw).toBeCloseTo(-0.2, 5);
    expect(f0.intent.lookPitch).toBeCloseTo(0.1, 5);
    expect(f0.intent.jump).toBe(true);

    win.dispatch("pointerup", makePointer(11, 320, 190));
    expect(source.sampleFrame(tick(1)).intent.moveX).toBeCloseTo(1, 5);

    win.dispatch("pointercancel", makePointer(10, 125, 50));
    expect(knob?.style.transform).toBe("translate3d(0px, 0px, 0px)");
    const f2 = source.sampleFrame(tick(2));
    expect(f2.intent.moveX).toBe(0);
    expect(f2.intent.jump).toBe(true);

    resetBtn?.dispatch("pointerdown", makePointer(13, 350, 400));
    expect(source.sampleFrame(tick(3)).intent.reset).toBe(true);
    expect(source.sampleFrame(tick(4)).intent.reset).toBe(false);
    win.dispatch("pointerup", makePointer(13, 350, 400));

    win.dispatch("blur", makePointer(0, 0, 0));
    expect(source.sampleFrame(tick(5)).intent.jump).toBe(false);
    source.dispose();
  });

  it("auto-activates immediately when (pointer: coarse) matches or alwaysVisible is set", () => {
    const win = new FakeWindow(true);
    const doc = new FakeDocument(win);
    const root = doc.createElement("div");
    const source = new TouchInputSource(root);
    expect(root.findByTestId("touch-controls")?.classList.contains("is-visible")).toBe(true);
    source.setEnabled(false);
    expect(root.findByTestId("touch-controls")?.classList.contains("is-disabled")).toBe(true);
    source.setEnabled(true);
    expect(root.findByTestId("touch-controls")?.classList.contains("is-disabled")).toBe(false);
    source.dispose();

    const fineWin = new FakeWindow(false);
    const fineDoc = new FakeDocument(fineWin);
    const stage = fineDoc.createElement("div");
    const showcaseTouch = new TouchInputSource(stage, { alwaysVisible: true });
    expect(stage.findByTestId("touch-controls")?.classList.contains("is-visible")).toBe(true);
    const interactBtn = stage.findByTestId("touch-btn-interact");
    interactBtn?.dispatch("pointerdown", makePointer(20, 10, 10, "mouse"));
    expect(showcaseTouch.getActivityVersion()).toBeGreaterThan(0);
    expect(showcaseTouch.hasActivePointer()).toBe(true);
    expect(showcaseTouch.sampleFrame(tick(0)).intent.interact).toBe(true);
    expect(showcaseTouch.sampleFrame(tick(1)).intent.interact).toBe(false);
    fineWin.dispatch("pointerup", makePointer(20, 10, 10, "mouse"));
    expect(showcaseTouch.hasActivePointer()).toBe(false);
    showcaseTouch.dispose();
  });
});
