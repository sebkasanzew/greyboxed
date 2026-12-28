import type { InputFrame, InputSource, PlayerIntent, Tick } from "@greyboxed/contracts";

const MOVE_KEYS = {
  right: ["KeyD", "ArrowRight"],
  left: ["KeyA", "ArrowLeft"],
  forward: ["KeyW", "ArrowUp"],
  back: ["KeyS", "ArrowDown"],
} as const;

const PREVENT_DEFAULT_CODES = new Set(["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"]);

export class KeyboardInputSource implements InputSource {
  private readonly target: Window;
  private readonly pressed = new Set<string>();
  private resetPending = false;

  constructor(target: Window) {
    this.target = target;
    target.addEventListener("keydown", this.onKeyDown);
    target.addEventListener("keyup", this.onKeyUp);
    target.addEventListener("blur", this.onBlur);
  }

  sampleFrame(targetTick: Tick): InputFrame {
    const intent: PlayerIntent = {
      moveX: this.axis(MOVE_KEYS.right) - this.axis(MOVE_KEYS.left),
      moveZ: this.axis(MOVE_KEYS.back) - this.axis(MOVE_KEYS.forward),
      jump: this.pressed.has("Space"),
      reset: this.resetPending,
    };
    this.resetPending = false;
    return { tick: targetTick, intent };
  }

  dispose(): void {
    this.target.removeEventListener("keydown", this.onKeyDown);
    this.target.removeEventListener("keyup", this.onKeyUp);
    this.target.removeEventListener("blur", this.onBlur);
  }

  private axis(codes: readonly string[]): number {
    return codes.some((code) => this.pressed.has(code)) ? 1 : 0;
  }

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    this.pressed.add(event.code);
    if (event.code === "KeyR" && !event.repeat) {
      this.resetPending = true;
    }
    if (PREVENT_DEFAULT_CODES.has(event.code)) {
      event.preventDefault();
    }
  };

  private readonly onKeyUp = (event: KeyboardEvent): void => {
    this.pressed.delete(event.code);
  };

  private readonly onBlur = (): void => {
    this.pressed.clear();
    this.resetPending = false;
  };
}
