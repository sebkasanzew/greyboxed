import type { InputFrame, InputSource, PlayerIntent, Tick } from "@greyboxed/contracts";
import { LookOrientationState } from "./look-orientation";

const DEFAULT_DEADZONE = 0.15;
const DEFAULT_LOOK_SENSITIVITY = 0.04;
const JUMP_BUTTON_INDEX = 0;
const RESET_BUTTON_PRIMARY_INDEX = 3;
const RESET_BUTTON_SECONDARY_INDEX = 8;

interface GamepadButtonLike {
  readonly pressed: boolean;
}

export interface GamepadLike {
  readonly connected?: boolean;
  readonly mapping?: string;
  readonly axes: readonly number[];
  readonly buttons: readonly GamepadButtonLike[];
}

type GamepadProvider = () => readonly (GamepadLike | null | undefined)[];

interface StickVector {
  readonly x: number;
  readonly y: number;
}

interface GamepadInputOptions {
  readonly provider?: GamepadProvider;
  readonly orientation?: LookOrientationState;
  readonly deadzone?: number;
  readonly lookSensitivity?: number;
}

function defaultGamepadProvider(): readonly (GamepadLike | null | undefined)[] {
  if (typeof navigator === "undefined" || typeof navigator.getGamepads !== "function") {
    return [];
  }
  return navigator.getGamepads();
}

export function applyRadialDeadzone(
  rawX: number,
  rawY: number,
  deadzone = DEFAULT_DEADZONE,
): StickVector {
  const x = Number.isFinite(rawX) ? rawX : 0;
  const y = Number.isFinite(rawY) ? rawY : 0;
  const clampedDz = Math.min(Math.max(Number.isFinite(deadzone) ? deadzone : 0, 0), 0.99);
  const magnitude = Math.hypot(x, y);
  if (magnitude <= clampedDz) {
    return { x: 0, y: 0 };
  }
  const scaled = Math.min(1, (magnitude - clampedDz) / (1 - clampedDz));
  const factor = scaled / magnitude;
  return {
    x: x * factor,
    y: y * factor,
  };
}

function selectActiveGamepad(
  pads: readonly (GamepadLike | null | undefined)[],
): GamepadLike | undefined {
  let fallback: GamepadLike | undefined;
  for (const pad of pads) {
    if (pad === null || pad === undefined || pad.connected === false) {
      continue;
    }
    if (pad.mapping === "standard") {
      return pad;
    }
    if (fallback === undefined) {
      fallback = pad;
    }
  }
  return fallback;
}

function isButtonPressed(pad: GamepadLike, index: number): boolean {
  return pad.buttons[index]?.pressed === true;
}

export class GamepadInputSource implements InputSource {
  private readonly provider: GamepadProvider;
  private readonly orientation: LookOrientationState;
  private readonly deadzone: number;
  private readonly lookSensitivity: number;
  private prevResetPrimaryPressed = false;
  private prevResetSecondaryPressed = false;
  private disposed = false;

  constructor(options: GamepadInputOptions = {}) {
    this.provider = options.provider ?? defaultGamepadProvider;
    this.orientation = options.orientation ?? new LookOrientationState();
    this.deadzone = options.deadzone ?? DEFAULT_DEADZONE;
    this.lookSensitivity = options.lookSensitivity ?? DEFAULT_LOOK_SENSITIVITY;
  }

  sampleFrame(targetTick: Tick): InputFrame {
    const pad = this.disposed ? undefined : selectActiveGamepad(this.provider());
    if (pad === undefined) {
      this.prevResetPrimaryPressed = false;
      this.prevResetSecondaryPressed = false;
      return this.buildFrame(targetTick, 0, 0, false, false);
    }

    const move = applyRadialDeadzone(pad.axes[0] ?? 0, pad.axes[1] ?? 0, this.deadzone);
    const look = applyRadialDeadzone(pad.axes[2] ?? 0, pad.axes[3] ?? 0, this.deadzone);
    this.orientation.applyDelta(-look.x * this.lookSensitivity, -look.y * this.lookSensitivity);

    const jump = isButtonPressed(pad, JUMP_BUTTON_INDEX);
    const reset = this.consumeResetEdge(pad);
    if (reset) {
      this.orientation.reset();
    }
    return this.buildFrame(targetTick, move.x, move.y, jump, reset);
  }

  dispose(): void {
    this.disposed = true;
    this.prevResetPrimaryPressed = false;
    this.prevResetSecondaryPressed = false;
  }

  private consumeResetEdge(pad: GamepadLike): boolean {
    const primary = isButtonPressed(pad, RESET_BUTTON_PRIMARY_INDEX);
    const secondary = isButtonPressed(pad, RESET_BUTTON_SECONDARY_INDEX);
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
    reset: boolean,
  ): InputFrame {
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
}
