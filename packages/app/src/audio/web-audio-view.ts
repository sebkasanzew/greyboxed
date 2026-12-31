import {
  type AudioViewPort,
  type EntityId,
  type RenderFrame,
  selectPrimaryPlayer,
  type Vec3Meters,
} from "@greyboxed/contracts";
import {
  type AudioContextLike,
  createBrowserAudioContext,
  type GainNodeLike,
} from "./audio-context-like";
import { playSimulationEvent } from "./procedural-voices";

export interface AudioGestureTarget {
  addEventListener(type: "keydown" | "pointerdown", listener: () => void): void;
  removeEventListener(type: "keydown" | "pointerdown", listener: () => void): void;
}

interface WebAudioViewOptions {
  readonly context?: AudioContextLike | null;
  readonly target?: AudioGestureTarget;
}

function syncListener(
  ctx: AudioContextLike,
  position: Vec3Meters,
  lookYaw: number,
  lookPitch: number,
): void {
  const now = ctx.currentTime;
  const cosPitch = Math.cos(lookPitch);
  const sinPitch = Math.sin(lookPitch);
  const sinYaw = Math.sin(lookYaw);
  const cosYaw = Math.cos(lookYaw);

  ctx.listener.positionX.setValueAtTime(position.x, now);
  ctx.listener.positionY.setValueAtTime(position.y, now);
  ctx.listener.positionZ.setValueAtTime(position.z, now);

  ctx.listener.forwardX.setValueAtTime(-sinYaw * cosPitch, now);
  ctx.listener.forwardY.setValueAtTime(sinPitch, now);
  ctx.listener.forwardZ.setValueAtTime(-cosYaw * cosPitch, now);

  ctx.listener.upX.setValueAtTime(sinYaw * sinPitch, now);
  ctx.listener.upY.setValueAtTime(cosPitch, now);
  ctx.listener.upZ.setValueAtTime(cosYaw * sinPitch, now);
}

export class WebAudioView implements AudioViewPort {
  readonly backend: "webaudio" | "unavailable";
  private readonly context: AudioContextLike | null;
  private readonly masterGain: GainNodeLike | null;
  private readonly gestureTarget: AudioGestureTarget | undefined;
  private isMuted = false;
  private isDisposed = false;
  private gesturesAttached = false;

  constructor(options: WebAudioViewOptions = {}) {
    this.context = options.context !== undefined ? options.context : createBrowserAudioContext();
    this.gestureTarget = options.target;

    if (this.context === null) {
      this.backend = "unavailable";
      this.masterGain = null;
      return;
    }

    this.backend = "webaudio";
    this.masterGain = this.context.createGain();
    this.masterGain.gain.setValueAtTime(1, this.context.currentTime);
    this.masterGain.connect(this.context.destination);

    if (this.gestureTarget !== undefined && this.context.state === "suspended") {
      this.gestureTarget.addEventListener("keydown", this.onGesture);
      this.gestureTarget.addEventListener("pointerdown", this.onGesture);
      this.gesturesAttached = true;
    }
  }

  get muted(): boolean {
    return this.isMuted;
  }

  setMuted(muted: boolean): void {
    this.isMuted = muted;
    if (!this.isDisposed && this.context !== null && this.masterGain !== null) {
      this.masterGain.gain.setValueAtTime(muted ? 0 : 1, this.context.currentTime);
    }
  }

  applyFrame(frame: RenderFrame): void {
    if (this.isDisposed) {
      throw new Error("Cannot apply frame to disposed AudioViewPort");
    }
    if (this.context === null || this.masterGain === null) {
      return;
    }

    const player = selectPrimaryPlayer(frame.entities);
    if (player !== undefined) {
      syncListener(this.context, player.position, player.state.lookYaw, player.state.lookPitch);
    }

    if (this.isMuted || frame.events.length === 0) {
      return;
    }

    const positions = new Map<EntityId, Vec3Meters>();
    for (const entity of frame.entities) {
      positions.set(entity.id, entity.position);
    }
    for (const event of frame.events) {
      playSimulationEvent(this.context, this.masterGain, event, positions);
    }
  }

  dispose(): void {
    if (this.isDisposed) {
      return;
    }
    this.isDisposed = true;
    this.detachGestures();
    this.masterGain?.disconnect();
    if (this.context !== null) {
      void this.context.close().catch(() => undefined);
    }
  }

  private detachGestures(): void {
    if (!this.gesturesAttached || this.gestureTarget === undefined) {
      return;
    }
    this.gestureTarget.removeEventListener("keydown", this.onGesture);
    this.gestureTarget.removeEventListener("pointerdown", this.onGesture);
    this.gesturesAttached = false;
  }

  private readonly onGesture = (): void => {
    if (this.isDisposed || this.context === null) {
      return;
    }
    if (this.context.state === "running") {
      this.detachGestures();
      return;
    }
    if (this.context.state === "suspended") {
      void this.context
        .resume()
        .then(() => {
          if (!this.isDisposed && this.context?.state === "running") {
            this.detachGestures();
          }
        })
        .catch(() => undefined);
    }
  };
}
