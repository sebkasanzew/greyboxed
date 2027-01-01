import { vi } from "vitest";
import type {
  AnalyserNodeLike,
  AudioBufferLike,
  AudioBufferSourceNodeLike,
  AudioContextLike,
  AudioContextStateLike,
  AudioListenerLike,
  AudioNodeLike,
  AudioParamLike,
  BiquadFilterNodeLike,
  GainNodeLike,
  OscillatorNodeLike,
  PannerNodeLike,
} from "../src/audio/audio-context-like";
import type { AudioGestureTarget } from "../src/audio/web-audio-view";

interface RecordedRamp {
  readonly kind: "set" | "linear" | "exponential";
  readonly value: number;
  readonly time: number;
}

class FakeAudioParam implements AudioParamLike {
  value: number;
  readonly events: RecordedRamp[] = [];

  constructor(initial = 0) {
    this.value = initial;
  }

  setValueAtTime(value: number, startTime: number): void {
    this.value = value;
    this.events.push({ kind: "set", value, time: startTime });
  }

  linearRampToValueAtTime(value: number, endTime: number): void {
    this.value = value;
    this.events.push({ kind: "linear", value, time: endTime });
  }

  exponentialRampToValueAtTime(value: number, endTime: number): void {
    if (value <= 0) throw new RangeError("exponentialRampToValueAtTime target must be positive");
    this.value = value;
    this.events.push({ kind: "exponential", value, time: endTime });
  }
}

class FakeAudioNode implements AudioNodeLike {
  readonly connections: AudioNodeLike[] = [];
  disconnected = false;

  connect(destination: AudioNodeLike): void {
    this.connections.push(destination);
  }

  disconnect(): void {
    this.disconnected = true;
  }
}

class FakeAudioBuffer implements AudioBufferLike {
  readonly sampleRate: number;
  readonly length: number;
  private readonly channels: Float32Array[];

  constructor(channelCount: number, length: number, sampleRate: number) {
    this.length = length;
    this.sampleRate = sampleRate;
    this.channels = Array.from({ length: channelCount }, () => new Float32Array(length));
  }

  getChannelData(channel: number): Float32Array {
    const data = this.channels[channel];
    if (data === undefined) throw new RangeError(`Channel ${channel} out of bounds`);
    return data;
  }
}

class FakeEndedNode extends FakeAudioNode {
  private readonly endedListeners: (() => void)[] = [];
  startedAt: number | undefined;
  stoppedAt: number | undefined;

  addEventListener(_type: "ended", listener: () => void): void {
    this.endedListeners.push(listener);
  }
  start(when = 0): void {
    this.startedAt = when;
  }
  stop(when = 0): void {
    this.stoppedAt = when;
  }
}

class FakeAudioBufferSourceNode extends FakeEndedNode implements AudioBufferSourceNodeLike {
  buffer: AudioBufferLike | null = null;
  readonly playbackRate = new FakeAudioParam(1);
  loop = false;
}

class FakeOscillatorNode extends FakeEndedNode implements OscillatorNodeLike {
  type: "sine" | "square" | "sawtooth" | "triangle" = "sine";
  readonly frequency = new FakeAudioParam(440);
}

class FakeAnalyserNode extends FakeAudioNode implements AnalyserNodeLike {
  fftSize = 256;
  readonly frequencyBinCount = 128;
  simulatedPeak = 0;

  getFloatTimeDomainData(array: Float32Array<ArrayBuffer>): void {
    array.fill(0);
    if (array.length > 0) array[0] = this.simulatedPeak;
  }
}

class FakeGainNode extends FakeAudioNode implements GainNodeLike {
  readonly gain = new FakeAudioParam(1);
}

class FakeBiquadFilterNode extends FakeAudioNode implements BiquadFilterNodeLike {
  type: "lowpass" | "highpass" | "bandpass" = "lowpass";
  readonly frequency = new FakeAudioParam(350);
  readonly Q = new FakeAudioParam(1);
}

class FakePannerNode extends FakeAudioNode implements PannerNodeLike {
  panningModel: "equalpower" | "HRTF" = "equalpower";
  distanceModel: "linear" | "inverse" | "exponential" = "inverse";
  refDistance = 1;
  maxDistance = 10000;
  readonly positionX = new FakeAudioParam(0);
  readonly positionY = new FakeAudioParam(0);
  readonly positionZ = new FakeAudioParam(0);
}

class FakeAudioListener implements AudioListenerLike {
  readonly positionX = new FakeAudioParam(0);
  readonly positionY = new FakeAudioParam(0);
  readonly positionZ = new FakeAudioParam(0);
  readonly forwardX = new FakeAudioParam(0);
  readonly forwardY = new FakeAudioParam(0);
  readonly forwardZ = new FakeAudioParam(-1);
  readonly upX = new FakeAudioParam(0);
  readonly upY = new FakeAudioParam(1);
  readonly upZ = new FakeAudioParam(0);
}

export class FakeAudioContext implements AudioContextLike {
  currentTime = 1.0;
  sampleRate = 44_100;
  state: AudioContextStateLike;
  readonly destination = new FakeAudioNode();
  readonly listener = new FakeAudioListener();
  readonly buffers: FakeAudioBuffer[] = [];
  readonly bufferSources: FakeAudioBufferSourceNode[] = [];
  readonly oscillators: FakeOscillatorNode[] = [];
  readonly analysers: FakeAnalyserNode[] = [];
  readonly splitters: FakeAudioNode[] = [];
  readonly gains: FakeGainNode[] = [];
  readonly filters: FakeBiquadFilterNode[] = [];
  readonly panners: FakePannerNode[] = [];
  readonly resume = vi.fn<() => Promise<void>>(() => {
    this.state = "running";
    return Promise.resolve();
  });
  readonly close = vi.fn<() => Promise<void>>(() => {
    this.state = "closed";
    return Promise.resolve();
  });

  constructor(initialState: AudioContextStateLike = "suspended") {
    this.state = initialState;
  }

  createBuffer(channels: number, length: number, sampleRate: number): AudioBufferLike {
    const buffer = new FakeAudioBuffer(channels, length, sampleRate);
    this.buffers.push(buffer);
    return buffer;
  }

  createBufferSource(): AudioBufferSourceNodeLike {
    const src = new FakeAudioBufferSourceNode();
    this.bufferSources.push(src);
    return src;
  }

  createOscillator(): OscillatorNodeLike {
    const node = new FakeOscillatorNode();
    this.oscillators.push(node);
    return node;
  }

  createAnalyser(): AnalyserNodeLike {
    const node = new FakeAnalyserNode();
    this.analysers.push(node);
    return node;
  }

  createChannelSplitter(): AudioNodeLike {
    const node = new FakeAudioNode();
    this.splitters.push(node);
    return node;
  }

  createGain(): GainNodeLike {
    const node = new FakeGainNode();
    this.gains.push(node);
    return node;
  }

  createBiquadFilter(): BiquadFilterNodeLike {
    const node = new FakeBiquadFilterNode();
    this.filters.push(node);
    return node;
  }

  createPanner(): PannerNodeLike {
    const node = new FakePannerNode();
    this.panners.push(node);
    return node;
  }
}

export class FakeGestureTarget implements AudioGestureTarget {
  private readonly listeners = new Map<string, Set<() => void>>();

  addEventListener(type: "keydown" | "pointerdown", listener: () => void): void {
    const set = this.listeners.get(type) ?? new Set<() => void>();
    set.add(listener);
    this.listeners.set(type, set);
  }

  removeEventListener(type: "keydown" | "pointerdown", listener: () => void): void {
    this.listeners.get(type)?.delete(listener);
  }

  emit(type: "keydown" | "pointerdown"): void {
    const set = this.listeners.get(type);
    if (set === undefined) return;
    for (const listener of set) listener();
  }

  listenerCount(type: "keydown" | "pointerdown"): number {
    return this.listeners.get(type)?.size ?? 0;
  }
}
