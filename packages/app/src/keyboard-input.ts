import {
  type InputFrame,
  type InputSource,
  MAX_LOOK_PITCH_RADIANS,
  type PlayerIntent,
  radians,
  type Tick,
} from "@greyboxed/contracts";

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

function wrapAngle(angle: number): number {
  const twoPi = Math.PI * 2;
  return ((((angle + Math.PI) % twoPi) + twoPi) % twoPi) - Math.PI;
}

function clampPitch(angle: number): number {
  return Math.min(Math.max(angle, 0 - MAX_LOOK_PITCH_RADIANS), MAX_LOOK_PITCH_RADIANS);
}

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

export class KeyboardInputSource implements InputSource {
  private readonly target: InputEventTarget;
  private readonly pressed = new Set<string>();
  private jumpLatched = false;
  private interactLatched = false;
  private resetLatched = false;
  private lookYaw = 0;
  private lookPitch = 0;

  constructor(target: InputEventTarget) {
    this.target = target;
    target.addEventListener("keydown", this.onKeyDown);
    target.addEventListener("keyup", this.onKeyUp);
    target.addEventListener("mousemove", this.onMouseMove);
    target.addEventListener("blur", this.onBlur);
  }

  triggerInteract(): void {
    this.interactLatched = true;
  }

  triggerReset(): void {
    this.resetLatched = true;
  }

  sampleFrame(targetTick: Tick): InputFrame {
    const yawDelta =
      (this.axis(MOVE_KEYS.turnLeft) - this.axis(MOVE_KEYS.turnRight)) * KEY_YAW_STEP;
    if (yawDelta !== 0) {
      this.lookYaw = wrapAngle(this.lookYaw + yawDelta);
    }

    const reset = this.resetLatched;
    if (reset) {
      this.lookYaw = 0;
      this.lookPitch = 0;
    }

    const intent: PlayerIntent = {
      moveX: this.axis(MOVE_KEYS.right) - this.axis(MOVE_KEYS.left),
      moveZ: this.axis(MOVE_KEYS.back) - this.axis(MOVE_KEYS.forward),
      lookYaw: radians(this.lookYaw),
      lookPitch: radians(this.lookPitch),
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

  private axis(codes: readonly string[]): number {
    return codes.some((code) => this.pressed.has(code)) ? 1 : 0;
  }

  private readonly onKeyDown = (event: KeyInputEventLike): void => {
    this.pressed.add(event.code);
    if (event.code === "Space" && event.repeat !== true) {
      this.jumpLatched = true;
    }
    if (event.code === "KeyF" && event.repeat !== true) {
      this.interactLatched = true;
    }
    if (event.code === "KeyR" && event.repeat !== true) {
      this.resetLatched = true;
    }
    if (PREVENT_DEFAULT_CODES.has(event.code)) {
      event.preventDefault?.();
    }
  };

  private readonly onKeyUp = (event: KeyInputEventLike): void => {
    this.pressed.delete(event.code);
  };

  private readonly onMouseMove = (event: PointerMoveEventLike): void => {
    const pointerLocked = this.target.document?.pointerLockElement !== null;
    const primaryDragging = (event.buttons & 1) === 1;
    if (!pointerLocked && !primaryDragging) {
      return;
    }
    this.lookYaw = wrapAngle(this.lookYaw - event.movementX * POINTER_LOOK_SENSITIVITY);
    this.lookPitch = clampPitch(this.lookPitch - event.movementY * POINTER_LOOK_SENSITIVITY);
  };

  private readonly onBlur = (): void => {
    this.pressed.clear();
    this.jumpLatched = false;
    this.interactLatched = false;
    this.resetLatched = false;
  };
}
