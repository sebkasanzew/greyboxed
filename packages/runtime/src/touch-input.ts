import type { InputFrame, InputSource, PlayerIntent, Tick } from "@greyboxed/contracts";
import { LookOrientationState } from "./look-orientation";
import { TouchButtonTracker } from "./touch-buttons";
import {
  bindTouchOverlayListeners,
  computeStickOutput,
  createTouchOverlay,
  resolveStickGeometry,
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
  readonly alwaysVisible?: boolean;
}

export interface TouchDebugSnapshot {
  readonly visible: boolean;
  readonly moveX: number;
  readonly moveZ: number;
  readonly stickActive: boolean;
  readonly lookActive: boolean;
  readonly jump: boolean;
  readonly interact: boolean;
  readonly reset: boolean;
}

/** On-screen touch joystick and action button {@link InputSource} for coarse-pointer devices. */
export class TouchInputSource<TNode extends TouchElementLike<TNode>> implements InputSource {
  private readonly orientation: LookOrientationState;
  private readonly lookSensitivity: number;
  private readonly maxStickRadiusPx: number;
  private readonly win: TouchWindowLike | null;
  private readonly elements: TouchOverlayElements<TNode>;
  private readonly buttons = new TouchButtonTracker<TNode>();
  private readonly unbind: () => void;

  private stickPointerId: number | null = null;
  private stickOriginX = 0;
  private stickOriginY = 0;
  private stickRadius = DEFAULT_MAX_STICK_RADIUS_PX;
  private moveX = 0;
  private moveZ = 0;
  private lookPointerId: number | null = null;
  private lastLookX = 0;
  private lastLookY = 0;
  private visible = false;
  private enabled = true;
  private activityVersion = 0;

  constructor(root: TouchRootElement<TNode>, options: TouchInputOptions = {}) {
    this.win = root.ownerDocument.defaultView;
    this.orientation = options.orientation ?? new LookOrientationState();
    this.lookSensitivity = options.lookSensitivity ?? DEFAULT_LOOK_SENSITIVITY;
    this.maxStickRadiusPx = options.maxStickRadiusPx ?? DEFAULT_MAX_STICK_RADIUS_PX;
    this.elements = createTouchOverlay(root);
    this.buttons.register("jump", this.elements.jumpBtn);
    this.buttons.register("interact", this.elements.interactBtn);
    this.buttons.register("reset", this.elements.resetBtn);

    if (
      options.alwaysVisible === true ||
      this.win?.matchMedia?.("(pointer: coarse)").matches === true
    ) {
      this.activate();
    }
    this.unbind = bindTouchOverlayListeners(this.elements, this.win, {
      onStickDown: this.onStickDown,
      onLookDown: this.onLookDown,
      onJumpDown: (event) => this.handleButtonDown("jump", true, event),
      onInteractDown: (event) => this.handleButtonDown("interact", false, event),
      onResetDown: (event) => this.handleButtonDown("reset", false, event),
      onWinPointerDown: (event) => {
        if (this.enabled && event.pointerType === "touch") this.activate();
      },
      onPointerMove: this.onPointerMove,
      onPointerEnd: this.onPointerEnd,
      onBlur: () => this.clearActiveState(),
    });
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (enabled) {
      this.elements.overlay.classList.remove("is-disabled");
    } else {
      this.elements.overlay.classList.add("is-disabled");
      this.clearActiveState();
    }
  }

  getActivityVersion(): number {
    return this.activityVersion;
  }

  hasActivePointer(): boolean {
    return this.stickPointerId !== null || this.lookPointerId !== null || this.buttons.hasAnyHeld();
  }

  getDebugSnapshot(): TouchDebugSnapshot {
    return {
      visible: this.visible,
      moveX: this.moveX,
      moveZ: this.moveZ,
      stickActive: this.stickPointerId !== null,
      lookActive: this.lookPointerId !== null,
      jump: this.buttons.isHeld("jump"),
      interact: this.buttons.isHeld("interact"),
      reset: this.buttons.isHeld("reset"),
    };
  }

  sampleFrame(targetTick: Tick): InputFrame {
    const reset = this.buttons.consume("reset", false);
    if (reset) this.orientation.reset();
    const intent: PlayerIntent = {
      moveX: this.moveX,
      moveZ: this.moveZ,
      lookYaw: this.orientation.yaw,
      lookPitch: this.orientation.pitch,
      jump: this.buttons.consume("jump", true),
      interact: this.buttons.consume("interact", false),
      reset,
    };
    return { tick: targetTick, intent };
  }

  dispose(): void {
    this.clearActiveState();
    this.unbind();
    this.elements.overlay.remove();
  }

  private activate(): void {
    this.visible = true;
    this.elements.overlay.classList.add("is-visible");
  }

  private beginControlEvent(event: TouchPointerEventLike, stopPropagation: boolean): boolean {
    if (!this.enabled) return false;
    if (event.pointerType === "touch") this.activate();
    this.activityVersion += 1;
    event.preventDefault?.();
    if (stopPropagation) event.stopPropagation?.();
    return true;
  }

  private handleButtonDown(name: string, latchAlways: boolean, event: TouchPointerEventLike): void {
    if (this.beginControlEvent(event, true)) {
      this.buttons.press(name, event.pointerId, latchAlways);
    }
  }

  private clearActiveState(): void {
    this.stickPointerId = null;
    this.moveX = 0;
    this.moveZ = 0;
    this.elements.knob.style.transform = ZERO_TRANSFORM;
    this.lookPointerId = null;
    this.buttons.clear();
  }

  private updateStick(clientX: number, clientY: number): void {
    const next = computeStickOutput(
      clientX,
      clientY,
      this.stickOriginX,
      this.stickOriginY,
      this.stickRadius,
    );
    this.moveX = next.moveX;
    this.moveZ = next.moveZ;
    this.elements.knob.style.transform = next.transform;
  }

  private readonly onStickDown = (event: TouchPointerEventLike): void => {
    if (!this.beginControlEvent(event, true) || this.stickPointerId !== null) return;
    this.stickPointerId = event.pointerId;
    const geom = resolveStickGeometry(
      this.elements.stick.getBoundingClientRect(),
      event,
      this.maxStickRadiusPx,
    );
    this.stickOriginX = geom.originX;
    this.stickOriginY = geom.originY;
    this.stickRadius = geom.radius;
    this.updateStick(event.clientX, event.clientY);
  };

  private readonly onLookDown = (event: TouchPointerEventLike): void => {
    if (!this.beginControlEvent(event, false) || this.lookPointerId !== null) return;
    this.lookPointerId = event.pointerId;
    this.lastLookX = event.clientX;
    this.lastLookY = event.clientY;
  };

  private readonly onPointerMove = (event: TouchPointerEventLike): void => {
    if (!this.enabled) return;
    if (event.pointerId === this.stickPointerId) {
      this.activityVersion += 1;
      this.updateStick(event.clientX, event.clientY);
    } else if (event.pointerId === this.lookPointerId) {
      this.activityVersion += 1;
      this.orientation.applyDelta(
        -(event.clientX - this.lastLookX) * this.lookSensitivity,
        -(event.clientY - this.lastLookY) * this.lookSensitivity,
      );
      this.lastLookX = event.clientX;
      this.lastLookY = event.clientY;
    }
  };

  private readonly onPointerEnd = (event: TouchPointerEventLike): void => {
    if (event.pointerId === this.stickPointerId) {
      this.stickPointerId = null;
      this.moveX = 0;
      this.moveZ = 0;
      this.elements.knob.style.transform = ZERO_TRANSFORM;
    }
    if (event.pointerId === this.lookPointerId) this.lookPointerId = null;
    this.buttons.release(event.pointerId);
  };
}
