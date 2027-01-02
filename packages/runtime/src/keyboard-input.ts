import {
  type InputFrame,
  type InputSource,
  type PlayerIntent,
  type Tick,
} from "@greyboxed/contracts";
import { LookOrientationState } from "./look-orientation";

const MOVE_KEYS = {
  right: ["KeyD", "ArrowRight"],
  left: ["KeyA", "ArrowLeft"],
  forward: ["KeyW", "ArrowUp"],
  back: ["KeyS", "ArrowDown"],
  turnLeft: ["KeyQ"],
  turnRight: ["KeyE"],
} as const;

const KEY_YAW_STEP = 0.04;
const POINTER_LOOK_SENSITIVITY = 0.003;

const PREVENT_DEFAULT_CODES = new Set(["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"]);

export interface KeyInputEventLike {
  readonly code: string;
  readonly repeat?: boolean;
  preventDefault?: () => void;
}

export interface PointerMoveEventLike {
  readonly buttons: number;
  readonly movementX: number;
  readonly movementY: number;
}

export interface InputEventTarget {
  readonly document?: {
    readonly pointerLockElement: unknown;
  };
  addEventListener(type: "keydown", listener: (event: KeyInputEventLike) => void): void;
  addEventListener(type: "keyup", listener: (event: KeyInputEventLike) => void): void;
  addEventListener(type: "mousemove", listener: (event: PointerMoveEventLike) => void): void;
  addEventListener(type: "blur", listener: () => void): void;
  removeEventListener(type: "keydown", listener: (event: KeyInputEventLike) => void): void;
  removeEventListener(type: "keyup", listener: (event: KeyInputEventLike) => void): void;
  removeEventListener(type: "mousemove", listener: (event: PointerMoveEventLike) => void): void;
  removeEventListener(type: "blur", listener: () => void): void;
}

interface KeyboardInputOptions {
  readonly canMouseLook?: () => boolean;
}

/** Keyboard and mouse-look {@link InputSource} supporting latched jump, interact, and reset actions. */
export class KeyboardInputSource implements InputSource {
  private readonly target: InputEventTarget;
  private readonly orientation: LookOrientationState;
  private readonly canMouseLook: (() => boolean) | undefined;
  private readonly pressed = new Set<string>();
  private jumpLatched = false;
  private interactLatched = false;
  private resetLatched = false;
  private enabled = true;
  private activityVersion = 0;

  constructor(
    target: InputEventTarget,
    orientation: LookOrientationState = new LookOrientationState(),
    options: KeyboardInputOptions = {},
  ) {
    this.target = target;
    this.orientation = orientation;
    this.canMouseLook = options.canMouseLook;
    target.addEventListener("keydown", this.onKeyDown);
    target.addEventListener("keyup", this.onKeyUp);
    target.addEventListener("mousemove", this.onMouseMove);
    target.addEventListener("blur", this.onBlur);
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.clearState();
    }
  }

  getActivityVersion(): number {
    return this.activityVersion;
  }

  getPressedCodes(): readonly string[] {
    return [...this.pressed];
  }

  triggerInteract(): void {
    this.interactLatched = true;
    this.activityVersion += 1;
  }

  triggerReset(): void {
    this.resetLatched = true;
    this.activityVersion += 1;
  }

  sampleFrame(targetTick: Tick): InputFrame {
    const yawDelta =
      (this.axis(MOVE_KEYS.turnLeft) - this.axis(MOVE_KEYS.turnRight)) * KEY_YAW_STEP;
    this.orientation.applyDelta(yawDelta, 0);

    const reset = this.resetLatched;
    if (reset) {
      this.orientation.reset();
    }

    const intent: PlayerIntent = {
      moveX: this.axis(MOVE_KEYS.right) - this.axis(MOVE_KEYS.left),
      moveZ: this.axis(MOVE_KEYS.back) - this.axis(MOVE_KEYS.forward),
      lookYaw: this.orientation.yaw,
      lookPitch: this.orientation.pitch,
      jump: this.jumpLatched || this.pressed.has("Space"),
      interact: this.interactLatched,
      reset,
    };

    this.jumpLatched = false;
    this.interactLatched = false;
    this.resetLatched = false;
    return { tick: targetTick, intent };
  }

  dispose(): void {
    this.target.removeEventListener("keydown", this.onKeyDown);
    this.target.removeEventListener("keyup", this.onKeyUp);
    this.target.removeEventListener("mousemove", this.onMouseMove);
    this.target.removeEventListener("blur", this.onBlur);
  }

  private clearState(): void {
    this.pressed.clear();
    this.jumpLatched = false;
    this.interactLatched = false;
    this.resetLatched = false;
  }

  private axis(codes: readonly string[]): number {
    return codes.some((code) => this.pressed.has(code)) ? 1 : 0;
  }

  private latchOneShotKey(code: string): void {
    if (code === "Space") {
      this.jumpLatched = true;
    } else if (code === "KeyF") {
      this.interactLatched = true;
    } else if (code === "KeyR") {
      this.resetLatched = true;
    }
  }

  private readonly onKeyDown = (event: KeyInputEventLike): void => {
    if (!this.enabled) {
      return;
    }
    this.pressed.add(event.code);
    this.activityVersion += 1;
    if (event.repeat !== true) {
      this.latchOneShotKey(event.code);
    }
    if (PREVENT_DEFAULT_CODES.has(event.code)) {
      event.preventDefault?.();
    }
  };

  private readonly onKeyUp = (event: KeyInputEventLike): void => {
    this.pressed.delete(event.code);
  };

  private readonly onMouseMove = (event: PointerMoveEventLike): void => {
    if (!this.enabled || (this.canMouseLook !== undefined && !this.canMouseLook())) {
      return;
    }
    const pointerLocked = this.target.document?.pointerLockElement !== null;
    const primaryDragging = (event.buttons & 1) === 1;
    if (!pointerLocked && !primaryDragging) {
      return;
    }
    if (event.movementX !== 0 || event.movementY !== 0) {
      this.activityVersion += 1;
    }
    this.orientation.applyDelta(
      -event.movementX * POINTER_LOOK_SENSITIVITY,
      -event.movementY * POINTER_LOOK_SENSITIVITY,
    );
  };

  private readonly onBlur = (): void => {
    this.clearState();
  };
}
