import {
  type AudioViewPort,
  type EntityId,
  type RenderFrame,
  selectPrimaryPlayer,
  type Vec3Meters,
} from "@greyboxed/contracts";
import {
  type AudioContextHost,
  type AudioContextLike,
  canCreateAudioContext,
  createBrowserAudioContext,
  type GainNodeLike,
} from "./audio-context-like";
import { computeListenerPose, DEFAULT_LISTENER_POSE, writeListenerPose } from "./audio-listener";
import { type AudioOutputLevel, AudioOutputMeter, SILENT_OUTPUT_LEVEL } from "./audio-meter";
import {
  type ListenerPose,
  playSimulationEvent,
  playSpatialCue,
  playTestSpatialSweep,
  type SpatialCueName,
} from "./procedural-voices";

export type AudioRuntimeState = "running" | "suspended" | "blocked" | "unavailable";

export interface AudioGestureTarget {
  addEventListener(type: "keydown" | "pointerdown", listener: () => void): void;
  removeEventListener(type: "keydown" | "pointerdown", listener: () => void): void;
}

interface WebAudioViewOptions {
  readonly context?: AudioContextLike | null;
  readonly host?: AudioContextHost;
  readonly target?: AudioGestureTarget;
  readonly onStateChange?: () => void;
}

const DEFAULT_VOLUME = 0.95;

/** Web Audio spatial {@link AudioViewPort} implementation using procedural ZzFX synthesis. */
export class WebAudioView implements AudioViewPort {
  readonly backend: "webaudio" | "unavailable";
  private context: AudioContextLike | null = null;
  private masterGain: GainNodeLike | null = null;
  private meter: AudioOutputMeter | null = null;
  private readonly host: AudioContextHost;
  private readonly explicitContext: boolean;
  private readonly gestureTarget: AudioGestureTarget | undefined;
  private readonly onStateChange: (() => void) | undefined;
  private lastPose: ListenerPose = DEFAULT_LISTENER_POSE;
  private masterVolume = DEFAULT_VOLUME;
  private isMuted = false;
  private isDisposed = false;
  private isBlocked = false;
  private gesturesAttached = false;

  constructor(options: WebAudioViewOptions = {}) {
    this.host = options.host ?? globalThis;
    this.explicitContext = options.context !== undefined;
    this.gestureTarget = options.target;
    this.onStateChange = options.onStateChange;
    this.backend = this.initBackend(options.context);
    if (this.backend === "webaudio" && this.gestureTarget && this.context?.state !== "running") {
      this.gestureTarget.addEventListener("keydown", this.onGesture);
      this.gestureTarget.addEventListener("pointerdown", this.onGesture);
      this.gesturesAttached = true;
    }
  }

  get muted(): boolean {
    return this.isMuted;
  }

  get volume(): number {
    return this.masterVolume;
  }

  get audioState(): AudioRuntimeState {
    if (this.isDisposed || this.backend === "unavailable") return "unavailable";
    if (this.context === null) return "suspended";
    if (this.context.state === "running") return "running";
    return this.isBlocked ? "blocked" : "suspended";
  }

  getOutputLevel(): AudioOutputLevel {
    if (this.isDisposed || this.meter === null || this.context?.state !== "running") {
      return SILENT_OUTPUT_LEVEL;
    }
    return this.meter.read();
  }

  setMuted(muted: boolean): void {
    this.isMuted = muted;
    this.syncMasterGain();
    this.onStateChange?.();
  }

  setVolume(volume: number): void {
    this.masterVolume = Math.min(Math.max(volume, 0), 1);
    this.syncMasterGain();
    this.onStateChange?.();
  }

  unlock(): Promise<AudioRuntimeState> {
    if (this.isDisposed || this.backend === "unavailable") return Promise.resolve("unavailable");
    const ctx = this.ensureContext();
    if (ctx === null) return Promise.resolve("unavailable");
    if (ctx.state === "running") {
      this.isBlocked = false;
      this.detachGestures();
      return Promise.resolve("running");
    }
    if (ctx.state === "suspended" || ctx.state === "interrupted") {
      // Call resume() synchronously inside the user gesture before any await.
      return ctx.resume().then(
        () => this.onResumeSettled(ctx, ctx.state !== "running"),
        () => this.onResumeSettled(ctx, true),
      );
    }
    return Promise.resolve(this.audioState);
  }

  async playSpatialCue(
    cue: SpatialCueName,
    position?: Vec3Meters,
    options?: { readonly volumeScale?: number; readonly playbackRate?: number },
  ): Promise<boolean> {
    const ctx = await this.preparePlayback();
    if (ctx === null || this.masterGain === null) return false;
    playSpatialCue(ctx, this.masterGain, cue, position, options);
    return true;
  }

  async playTestSpatialSweep(): Promise<boolean> {
    const ctx = await this.preparePlayback();
    if (ctx === null || this.masterGain === null) return false;
    playTestSpatialSweep(ctx, this.masterGain, this.lastPose);
    return true;
  }

  applyFrame(frame: RenderFrame): void {
    if (this.isDisposed) throw new Error("Cannot apply frame to disposed AudioViewPort");
    const player = selectPrimaryPlayer(frame.entities);
    if (player !== undefined) {
      this.lastPose = computeListenerPose(
        player.position,
        player.state.lookYaw,
        player.state.lookPitch,
      );
      if (this.context !== null) writeListenerPose(this.context, this.lastPose);
    }
    this.playEvents(frame);
  }

  dispose(): void {
    if (this.isDisposed) return;
    this.isDisposed = true;
    this.detachGestures();
    this.meter?.dispose();
    this.meter = null;
    this.masterGain?.disconnect();
    this.masterGain = null;
    if (this.context !== null) {
      void this.context.close().catch(() => undefined);
      this.context = null;
    }
  }

  private initBackend(ctx: AudioContextLike | null | undefined): "webaudio" | "unavailable" {
    if (ctx === undefined) return canCreateAudioContext(this.host) ? "webaudio" : "unavailable";
    if (ctx === null) return "unavailable";
    this.attachContext(ctx);
    return "webaudio";
  }

  private onResumeSettled(ctx: AudioContextLike, blocked: boolean): AudioRuntimeState {
    this.isBlocked = !this.isDisposed && blocked;
    if (!this.isDisposed && ctx.state === "running") this.detachGestures();
    this.onStateChange?.();
    return this.audioState;
  }

  private playEvents(frame: RenderFrame): void {
    const ctx = this.context;
    const gain = this.masterGain;
    if (ctx === null || gain === null || ctx.state !== "running" || this.isMuted) return;
    if (frame.events.length === 0) return;
    const positions = new Map<EntityId, Vec3Meters>();
    for (const entity of frame.entities) positions.set(entity.id, entity.position);
    for (const event of frame.events) playSimulationEvent(ctx, gain, event, positions);
  }

  private async preparePlayback(): Promise<AudioContextLike | null> {
    const ctx = this.ensureContext();
    if (ctx === null || this.masterGain === null || this.isMuted) return null;
    const state = ctx.state === "running" ? "running" : await this.unlock();
    return state === "running" && !this.isDisposed && !this.isMuted && this.masterGain !== null
      ? ctx
      : null;
  }

  private ensureContext(): AudioContextLike | null {
    if (this.isDisposed || this.backend === "unavailable") return null;
    if (this.context !== null || this.explicitContext) return this.context;
    const created = createBrowserAudioContext(this.host);
    if (created === null) {
      this.isBlocked = true;
      this.onStateChange?.();
      return null;
    }
    this.attachContext(created);
    this.onStateChange?.();
    return created;
  }

  private attachContext(ctx: AudioContextLike): void {
    this.context = ctx;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(this.isMuted ? 0 : this.masterVolume, ctx.currentTime);
    gain.connect(ctx.destination);
    this.masterGain = gain;
    this.meter = AudioOutputMeter.attach(ctx, gain);
    writeListenerPose(ctx, this.lastPose);
  }

  private syncMasterGain(): void {
    if (!this.isDisposed && this.context !== null && this.masterGain !== null) {
      this.masterGain.gain.setValueAtTime(
        this.isMuted ? 0 : this.masterVolume,
        this.context.currentTime,
      );
    }
  }

  private detachGestures(): void {
    if (!this.gesturesAttached || this.gestureTarget === undefined) return;
    this.gestureTarget.removeEventListener("keydown", this.onGesture);
    this.gestureTarget.removeEventListener("pointerdown", this.onGesture);
    this.gesturesAttached = false;
  }

  private readonly onGesture = (): void => {
    void this.unlock();
  };
}
