import type { InputFrame, InputSource, PlayerIntent, Tick } from "@greyboxed/contracts";
import { LookOrientationState } from "./look-orientation";
import {
  createTouchOverlay,
  type TouchElementLike,
  type TouchOverlayElements,
  type TouchPointerEventLike,
  type TouchRootElement,
  type TouchWindowLike,
} from "./touch-dom";

const DEFAULT_LOOK_SENSITIVITY = 0.006;
const DEFAULT_MAX_STICK_RADIUS_PX = 48;
const ZERO_TRANSFORM = "translate3d(0px, 0px, 0px)";

interface TouchInputOptions {
  readonly orientation?: LookOrientationState;
  readonly lookSensitivity?: number;
  readonly maxStickRadiusPx?: number;
}

export class TouchInputSource<TNode extends TouchElementLike<TNode>> implements InputSource {
  private readonly orientation: LookOrientationState;
  private readonly lookSensitivity: number;
  private readonly maxStickRadiusPx: number;
  private readonly win: TouchWindowLike | null;
  private readonly elements: TouchOverlayElements<TNode>;

  private stickPointerId: number | null = null;
  private stickOriginX = 0;
  private stickOriginY = 0;
  private stickRadius = DEFAULT_MAX_STICK_RADIUS_PX;
  private moveX = 0;
  private moveZ = 0;

  private lookPointerId: number | null = null;
  private lastLookX = 0;
  private lastLookY = 0;

  private readonly jumpPointers = new Set<number>();
  private readonly resetPointers = new Set<number>();
  private jumpLatched = false;
  private resetLatched = false;

  constructor(root: TouchRootElement<TNode>, options: TouchInputOptions = {}) {
    this.win = root.ownerDocument.defaultView;
    this.orientation = options.orientation ?? new LookOrientationState();
    this.lookSensitivity = options.lookSensitivity ?? DEFAULT_LOOK_SENSITIVITY;
    this.maxStickRadiusPx = options.maxStickRadiusPx ?? DEFAULT_MAX_STICK_RADIUS_PX;
    this.elements = createTouchOverlay(root);

    if (this.win?.matchMedia?.("(pointer: coarse)").matches === true) {
      this.activate();
    }
    this.bindListeners();
  }

  sampleFrame(targetTick: Tick): InputFrame {
    const reset = this.resetLatched;
    if (reset) {
      this.orientation.reset();
    }
    const intent: PlayerIntent = {
      moveX: this.moveX,
      moveZ: this.moveZ,
      lookYaw: this.orientation.yaw,
      lookPitch: this.orientation.pitch,
      jump: this.jumpLatched || this.jumpPointers.size > 0,
      reset,
    };
    this.jumpLatched = false;
    this.resetLatched = false;
    return { tick: targetTick, intent };
  }

  dispose(): void {
    this.clearActiveState();
    this.elements.stick.removeEventListener("pointerdown", this.onStickDown);
    this.elements.lookPad.removeEventListener("pointerdown", this.onLookDown);
    this.elements.jumpBtn.removeEventListener("pointerdown", this.onJumpDown);
    this.elements.resetBtn.removeEventListener("pointerdown", this.onResetDown);
    this.win?.removeEventListener("pointerdown", this.onWinPointerDown);
    this.win?.removeEventListener("pointermove", this.onPointerMove);
    this.win?.removeEventListener("pointerup", this.onPointerEnd);
    this.win?.removeEventListener("pointercancel", this.onPointerEnd);
    this.win?.removeEventListener("blur", this.onBlur);
    this.elements.overlay.remove();
  }

  private activate(): void {
    this.elements.overlay.classList.add("is-visible");
  }

  private bindListeners(): void {
    this.elements.stick.addEventListener("pointerdown", this.onStickDown);
    this.elements.lookPad.addEventListener("pointerdown", this.onLookDown);
    this.elements.jumpBtn.addEventListener("pointerdown", this.onJumpDown);
    this.elements.resetBtn.addEventListener("pointerdown", this.onResetDown);
    this.win?.addEventListener("pointerdown", this.onWinPointerDown);
    this.win?.addEventListener("pointermove", this.onPointerMove);
    this.win?.addEventListener("pointerup", this.onPointerEnd);
    this.win?.addEventListener("pointercancel", this.onPointerEnd);
    this.win?.addEventListener("blur", this.onBlur);
  }

  private beginControlEvent(event: TouchPointerEventLike, stopPropagation: boolean): void {
    if (event.pointerType === "touch") {
      this.activate();
    }
    event.preventDefault?.();
    if (stopPropagation) {
      event.stopPropagation?.();
    }
  }

  private clearActiveState(): void {
    this.stickPointerId = null;
    this.moveX = 0;
    this.moveZ = 0;
    this.elements.knob.style.transform = ZERO_TRANSFORM;
    this.lookPointerId = null;
    this.jumpPointers.clear();
    this.resetPointers.clear();
    this.elements.jumpBtn.classList.remove("is-pressed");
    this.elements.resetBtn.classList.remove("is-pressed");
    this.jumpLatched = false;
    this.resetLatched = false;
  }

  private updateStick(clientX: number, clientY: number): void {
    const dx = clientX - this.stickOriginX;
    const dy = clientY - this.stickOriginY;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(dist, this.stickRadius);
    const scale = dist > 0 ? clamped / dist : 0;
    const offsetX = dx * scale;
    const offsetY = dy * scale;
    this.moveX = this.stickRadius > 0 ? offsetX / this.stickRadius : 0;
    this.moveZ = this.stickRadius > 0 ? offsetY / this.stickRadius : 0;
    this.elements.knob.style.transform = `translate3d(${offsetX.toFixed(1)}px, ${offsetY.toFixed(1)}px, 0px)`;
  }

  private readonly onWinPointerDown = (event: TouchPointerEventLike): void => {
    if (event.pointerType === "touch") {
      this.activate();
    }
  };

  private readonly onStickDown = (event: TouchPointerEventLike): void => {
    this.beginControlEvent(event, true);
    if (this.stickPointerId !== null) {
      return;
    }
    this.stickPointerId = event.pointerId;
    const rect = this.elements.stick.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      this.stickOriginX = rect.left + rect.width / 2;
      this.stickOriginY = rect.top + rect.height / 2;
      this.stickRadius = Math.min(this.maxStickRadiusPx, Math.min(rect.width, rect.height) / 2);
    } else {
      this.stickOriginX = event.clientX;
      this.stickOriginY = event.clientY;
      this.stickRadius = this.maxStickRadiusPx;
    }
    this.updateStick(event.clientX, event.clientY);
  };

  private readonly onLookDown = (event: TouchPointerEventLike): void => {
    this.beginControlEvent(event, false);
    if (this.lookPointerId !== null) {
      return;
    }
    this.lookPointerId = event.pointerId;
    this.lastLookX = event.clientX;
    this.lastLookY = event.clientY;
  };

  private readonly onJumpDown = (event: TouchPointerEventLike): void => {
    this.beginControlEvent(event, true);
    this.jumpPointers.add(event.pointerId);
    this.jumpLatched = true;
    this.elements.jumpBtn.classList.add("is-pressed");
  };

  private readonly onResetDown = (event: TouchPointerEventLike): void => {
    this.beginControlEvent(event, true);
    if (this.resetPointers.size === 0) {
      this.resetLatched = true;
    }
    this.resetPointers.add(event.pointerId);
    this.elements.resetBtn.classList.add("is-pressed");
  };

  private readonly onPointerMove = (event: TouchPointerEventLike): void => {
    if (event.pointerId === this.stickPointerId) {
      this.updateStick(event.clientX, event.clientY);
      return;
    }
    if (event.pointerId === this.lookPointerId) {
      const dx = event.clientX - this.lastLookX;
      const dy = event.clientY - this.lastLookY;
      this.lastLookX = event.clientX;
      this.lastLookY = event.clientY;
      this.orientation.applyDelta(-dx * this.lookSensitivity, -dy * this.lookSensitivity);
    }
  };

  private readonly onPointerEnd = (event: TouchPointerEventLike): void => {
    if (event.pointerId === this.stickPointerId) {
      this.stickPointerId = null;
      this.moveX = 0;
      this.moveZ = 0;
      this.elements.knob.style.transform = ZERO_TRANSFORM;
    }
    if (event.pointerId === this.lookPointerId) {
      this.lookPointerId = null;
    }
    if (this.jumpPointers.delete(event.pointerId) && this.jumpPointers.size === 0) {
      this.elements.jumpBtn.classList.remove("is-pressed");
    }
    if (this.resetPointers.delete(event.pointerId) && this.resetPointers.size === 0) {
      this.elements.resetBtn.classList.remove("is-pressed");
    }
  };

  private readonly onBlur = (): void => {
    this.clearActiveState();
  };
}
