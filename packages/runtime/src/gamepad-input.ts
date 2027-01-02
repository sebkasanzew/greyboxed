import type { InputFrame, InputSource, Tick } from "@greyboxed/contracts";
import { LookOrientationState } from "./look-orientation";

const DEFAULT_DEADZONE = 0.15;
const DEFAULT_LOOK_SENSITIVITY = 0.04;
const JUMP_BUTTON_INDEX = 0;
const INTERACT_BUTTON_INDEX = 2;
const RESET_BUTTON_PRIMARY_INDEX = 3;
const RESET_BUTTON_SECONDARY_INDEX = 8;

export interface GamepadButtonLike {
  readonly pressed: boolean;
}

export interface GamepadLike {
  readonly id?: string;
  readonly connected?: boolean;
  readonly mapping?: string;
  readonly axes: readonly number[];
  readonly buttons: readonly GamepadButtonLike[];
}

type GamepadProvider = () => readonly (GamepadLike | null | undefined)[];

export interface StickVector {
  readonly x: number;
  readonly y: number;
}

export interface GamepadDebugSnapshot {
  readonly connected: boolean;
  readonly id: string;
  readonly mapping: string;
  readonly deadzone: number;
  readonly rawLeft: StickVector;
  readonly rawRight: StickVector;
  readonly move: StickVector;
  readonly look: StickVector;
  readonly jump: boolean;
  readonly interact: boolean;
  readonly resetPrimary: boolean;
  readonly resetSecondary: boolean;
}

interface GamepadInputOptions {
  readonly provider?: GamepadProvider;
  readonly orientation?: LookOrientationState;
  readonly deadzone?: number;
  readonly lookSensitivity?: number;
}

function defaultGamepadProvider(): readonly (GamepadLike | null | undefined)[] {
  if (typeof navigator === "undefined" || typeof navigator.getGamepads !== "function") return [];
  return navigator.getGamepads();
}

/** Applies a normalized radial deadzone to a 2D analog stick vector. */
export function applyRadialDeadzone(
  rawX: number,
  rawY: number,
  deadzone = DEFAULT_DEADZONE,
): StickVector {
  const x = Number.isFinite(rawX) ? rawX : 0;
  const y = Number.isFinite(rawY) ? rawY : 0;
  const clampedDz = Math.min(Math.max(Number.isFinite(deadzone) ? deadzone : 0, 0), 0.99);
  const magnitude = Math.hypot(x, y);
  if (magnitude <= clampedDz) return { x: 0, y: 0 };
  const factor = Math.min(1, (magnitude - clampedDz) / (1 - clampedDz)) / magnitude;
  return { x: x * factor, y: y * factor };
}

function selectActiveGamepad(
  pads: readonly (GamepadLike | null | undefined)[],
): GamepadLike | undefined {
  let fallback: GamepadLike | undefined;
  for (const pad of pads) {
    if (pad === null || pad === undefined || pad.connected === false) continue;
    if (pad.mapping === "standard") return pad;
    fallback ??= pad;
  }
  return fallback;
}

function isButtonPressed(pad: GamepadLike, index: number): boolean {
  return pad.buttons[index]?.pressed === true;
}

function readStick(axes: readonly number[], xIndex: number, yIndex: number): StickVector {
  return { x: axes[xIndex] ?? 0, y: axes[yIndex] ?? 0 };
}

function hasGamepadActivity(
  move: StickVector,
  look: StickVector,
  buttons: readonly boolean[],
): boolean {
  return Math.hypot(move.x, move.y) > 0 || Math.hypot(look.x, look.y) > 0 || buttons.some(Boolean);
}

function emptyDebugSnapshot(deadzone: number): GamepadDebugSnapshot {
  const z: StickVector = { x: 0, y: 0 };
  return {
    connected: false,
    id: "",
    mapping: "",
    deadzone,
    rawLeft: z,
    rawRight: z,
    move: z,
    look: z,
    jump: false,
    interact: false,
    resetPrimary: false,
    resetSecondary: false,
  };
}

/** Polling Gamepad API {@link InputSource} with radial deadzones and edge-triggered actions. */
export class GamepadInputSource implements InputSource {
  private readonly provider: GamepadProvider;
  private readonly orientation: LookOrientationState;
  private readonly deadzone: number;
  private readonly lookSensitivity: number;
  private prevInteractPressed = false;
  private prevResetPrimaryPressed = false;
  private prevResetSecondaryPressed = false;
  private enabled = true;
  private disposed = false;
  private activityVersion = 0;
  private lastSnapshot: GamepadDebugSnapshot;

  constructor(options: GamepadInputOptions = {}) {
    this.provider = options.provider ?? defaultGamepadProvider;
    this.orientation = options.orientation ?? new LookOrientationState();
    this.deadzone = options.deadzone ?? DEFAULT_DEADZONE;
    this.lookSensitivity = options.lookSensitivity ?? DEFAULT_LOOK_SENSITIVITY;
    this.lastSnapshot = emptyDebugSnapshot(this.deadzone);
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) this.clearEdges();
  }

  getActivityVersion(): number {
    return this.activityVersion;
  }

  getDebugSnapshot(): GamepadDebugSnapshot {
    return this.lastSnapshot;
  }

  sampleFrame(targetTick: Tick): InputFrame {
    const pad = this.resolveActivePad();
    if (pad === undefined) {
      this.clearEdges();
      this.lastSnapshot = emptyDebugSnapshot(this.deadzone);
      return this.buildFrame(targetTick, 0, 0, false, false, false);
    }

    const rawLeft = readStick(pad.axes, 0, 1);
    const rawRight = readStick(pad.axes, 2, 3);
    const move = applyRadialDeadzone(rawLeft.x, rawLeft.y, this.deadzone);
    const look = applyRadialDeadzone(rawRight.x, rawRight.y, this.deadzone);
    this.orientation.applyDelta(-look.x * this.lookSensitivity, -look.y * this.lookSensitivity);

    const jump = isButtonPressed(pad, JUMP_BUTTON_INDEX);
    const interactPressed = isButtonPressed(pad, INTERACT_BUTTON_INDEX);
    const interact = this.consumeInteractEdge(interactPressed);
    const resetPrimary = isButtonPressed(pad, RESET_BUTTON_PRIMARY_INDEX);
    const resetSecondary = isButtonPressed(pad, RESET_BUTTON_SECONDARY_INDEX);
    const reset = this.consumeResetEdge(resetPrimary, resetSecondary);
    if (reset) this.orientation.reset();

    if (hasGamepadActivity(move, look, [jump, interactPressed, resetPrimary, resetSecondary])) {
      this.activityVersion += 1;
    }

    this.lastSnapshot = {
      connected: true,
      id: pad.id ?? "Standard Gamepad",
      mapping: pad.mapping ?? "",
      deadzone: this.deadzone,
      rawLeft,
      rawRight,
      move,
      look,
      jump,
      interact: interactPressed,
      resetPrimary,
      resetSecondary,
    };
    return this.buildFrame(targetTick, move.x, move.y, jump, interact, reset);
  }

  dispose(): void {
    this.disposed = true;
    this.clearEdges();
    this.lastSnapshot = emptyDebugSnapshot(this.deadzone);
  }

  private resolveActivePad(): GamepadLike | undefined {
    return this.disposed || !this.enabled ? undefined : selectActiveGamepad(this.provider());
  }

  private consumeInteractEdge(pressed: boolean): boolean {
    const triggered = pressed && !this.prevInteractPressed;
    this.prevInteractPressed = pressed;
    return triggered;
  }

  private clearEdges(): void {
    this.prevInteractPressed = false;
    this.prevResetPrimaryPressed = false;
    this.prevResetSecondaryPressed = false;
  }

  private consumeResetEdge(primary: boolean, secondary: boolean): boolean {
    const triggered =
      (primary && !this.prevResetPrimaryPressed) || (secondary && !this.prevResetSecondaryPressed);
    this.prevResetPrimaryPressed = primary;
    this.prevResetSecondaryPressed = secondary;
    return triggered;
  }

  private buildFrame(
    targetTick: Tick,
    moveX: number,
    moveZ: number,
    jump: boolean,
    interact: boolean,
    reset: boolean,
  ): InputFrame {
    return {
      tick: targetTick,
      intent: {
        moveX,
        moveZ,
        lookYaw: this.orientation.yaw,
        lookPitch: this.orientation.pitch,
        jump,
        interact,
        reset,
      },
    };
  }
}
