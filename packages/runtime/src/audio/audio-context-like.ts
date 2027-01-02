import {
  baseNode,
  type NodeMap,
  type RawAnalyser,
  type RawAudioNode,
  type RawBiquadFilter,
  type RawBufferSource,
  type RawGain,
  type RawOscillator,
  type RawPanner,
  wrapAnalyser,
  wrapBiquadFilter,
  wrapBufferSource,
  wrapNode,
  wrapOscillator,
  wrapPanner,
} from "./audio-node-wrappers";
import type { AudioBufferLike, AudioContextLike } from "./audio-types";

export type * from "./audio-types";

export type RawAudioContext = Pick<
  AudioContextLike,
  "currentTime" | "state" | "sampleRate" | "listener" | "resume" | "close"
> & {
  readonly destination: RawAudioNode;
  createBuffer(channels: number, length: number, sampleRate: number): AudioBufferLike;
  createBufferSource(): RawBufferSource;
  createAnalyser?(): RawAnalyser;
  createChannelSplitter?(numberOfOutputs?: number): RawAudioNode;
  createOscillator(): RawOscillator;
  createGain(): RawGain;
  createBiquadFilter(): RawBiquadFilter;
  createPanner(): RawPanner;
};

export interface AudioContextHost {
  readonly AudioContext?: new () => RawAudioContext;
  readonly webkitAudioContext?: new () => RawAudioContext;
}

function wrapAudioContext(ctx: RawAudioContext): AudioContextLike {
  const map: NodeMap = new WeakMap();
  const destination = wrapNode(map, ctx.destination, baseNode(map, ctx.destination));
  const createAnalyser = ctx.createAnalyser?.bind(ctx);
  const createSplitter = ctx.createChannelSplitter?.bind(ctx);
  return {
    get currentTime() {
      return ctx.currentTime;
    },
    get state() {
      return ctx.state;
    },
    get sampleRate() {
      return ctx.sampleRate ?? 44_100;
    },
    destination,
    listener: ctx.listener,
    createBuffer: (ch, len, sr) => ctx.createBuffer(ch, len, sr),
    createBufferSource: () => wrapBufferSource(map, ctx.createBufferSource()),
    ...(createAnalyser !== undefined
      ? { createAnalyser: () => wrapAnalyser(map, createAnalyser()) }
      : {}),
    ...(createSplitter !== undefined
      ? {
          createChannelSplitter: (outputs = 2) => {
            const sp = createSplitter(outputs);
            return wrapNode(map, sp, baseNode(map, sp));
          },
        }
      : {}),
    createOscillator: () => wrapOscillator(map, ctx.createOscillator()),
    createGain: () => {
      const g = ctx.createGain();
      return wrapNode(map, g, { ...baseNode(map, g), gain: g.gain });
    },
    createBiquadFilter: () => wrapBiquadFilter(map, ctx.createBiquadFilter()),
    createPanner: () => wrapPanner(map, ctx.createPanner()),
    resume: () => ctx.resume(),
    close: () => ctx.close(),
  };
}

export function canCreateAudioContext(host: AudioContextHost = globalThis): boolean {
  return typeof host.AudioContext === "function" || typeof host.webkitAudioContext === "function";
}

/** Creates a wrapped browser `AudioContext`, returning `null` if unavailable or blocked. */
export function createBrowserAudioContext(
  host: AudioContextHost = globalThis,
): AudioContextLike | null {
  const AudioCtor = host.AudioContext ?? host.webkitAudioContext;
  if (typeof AudioCtor !== "function") return null;
  try {
    return wrapAudioContext(new AudioCtor());
  } catch {
    return null;
  }
}
