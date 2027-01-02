export interface AudioParamLike {
  value: number;
  setValueAtTime(value: number, startTime: number): unknown;
  linearRampToValueAtTime(value: number, endTime: number): unknown;
  exponentialRampToValueAtTime(value: number, endTime: number): unknown;
}

export interface AudioNodeLike {
  connect(destination: AudioNodeLike, outputIndex?: number, inputIndex?: number): unknown;
  disconnect(): void;
}

export interface AudioBufferLike {
  readonly sampleRate: number;
  readonly length: number;
  getChannelData(channel: number): Float32Array;
}

export interface AudioBufferSourceNodeLike extends AudioNodeLike {
  buffer: AudioBufferLike | null;
  readonly playbackRate: AudioParamLike;
  loop: boolean;
  addEventListener(type: "ended", listener: () => void): void;
  start(when?: number): void;
  stop(when?: number): void;
}

export interface OscillatorNodeLike extends AudioNodeLike {
  type: "sine" | "square" | "sawtooth" | "triangle";
  readonly frequency: AudioParamLike;
  addEventListener(type: "ended", listener: () => void): void;
  start(when?: number): void;
  stop(when?: number): void;
}

export interface GainNodeLike extends AudioNodeLike {
  readonly gain: AudioParamLike;
}

export interface AnalyserNodeLike extends AudioNodeLike {
  fftSize: number;
  readonly frequencyBinCount: number;
  getFloatTimeDomainData?(array: Float32Array<ArrayBuffer>): void;
  getByteTimeDomainData?(array: Uint8Array<ArrayBuffer>): void;
}

export interface BiquadFilterNodeLike extends AudioNodeLike {
  type: "lowpass" | "highpass" | "bandpass";
  readonly frequency: AudioParamLike;
  readonly Q: AudioParamLike;
}

export interface PannerNodeLike extends AudioNodeLike {
  panningModel: "equalpower" | "HRTF";
  distanceModel: "linear" | "inverse" | "exponential";
  refDistance: number;
  maxDistance: number;
  readonly positionX: AudioParamLike;
  readonly positionY: AudioParamLike;
  readonly positionZ: AudioParamLike;
}

export interface AudioListenerLike {
  readonly positionX?: AudioParamLike;
  readonly positionY?: AudioParamLike;
  readonly positionZ?: AudioParamLike;
  readonly forwardX?: AudioParamLike;
  readonly forwardY?: AudioParamLike;
  readonly forwardZ?: AudioParamLike;
  readonly upX?: AudioParamLike;
  readonly upY?: AudioParamLike;
  readonly upZ?: AudioParamLike;
  setPosition?(x: number, y: number, z: number): void;
  setOrientation?(fx: number, fy: number, fz: number, ux: number, uy: number, uz: number): void;
}

export type AudioContextStateLike = "suspended" | "running" | "closed" | "interrupted";

export interface AudioContextLike {
  readonly currentTime: number;
  readonly state: AudioContextStateLike;
  readonly sampleRate?: number;
  readonly destination: AudioNodeLike;
  readonly listener: AudioListenerLike;
  createBuffer?(channels: number, length: number, sampleRate: number): AudioBufferLike;
  createBufferSource?(): AudioBufferSourceNodeLike;
  createAnalyser?(): AnalyserNodeLike;
  createChannelSplitter?(numberOfOutputs?: number): AudioNodeLike;
  createOscillator(): OscillatorNodeLike;
  createGain(): GainNodeLike;
  createBiquadFilter(): BiquadFilterNodeLike;
  createPanner(): PannerNodeLike;
  resume(): Promise<void>;
  close(): Promise<void>;
}
