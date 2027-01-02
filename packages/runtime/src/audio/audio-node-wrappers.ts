import type {
  AnalyserNodeLike,
  AudioBufferLike,
  AudioBufferSourceNodeLike,
  AudioNodeLike,
  AudioParamLike,
  BiquadFilterNodeLike,
  GainNodeLike,
  OscillatorNodeLike,
  PannerNodeLike,
} from "./audio-types";

export interface RawAudioNode {
  connect(destination: object, outputIndex?: number, inputIndex?: number): unknown;
  disconnect(): void;
}

export type RawEndedNode = RawAudioNode & {
  addEventListener(
    type: "ended",
    listener: () => void,
    options?: { readonly once?: boolean },
  ): void;
  start(when?: number): void;
  stop(when?: number): void;
};

export type RawAnalyser = RawAudioNode &
  Pick<
    AnalyserNodeLike,
    "fftSize" | "frequencyBinCount" | "getFloatTimeDomainData" | "getByteTimeDomainData"
  >;

export type RawBufferSource = RawEndedNode & {
  buffer: AudioBufferLike | null;
  readonly playbackRate: AudioParamLike;
  loop: boolean;
};

export type RawOscillator = RawEndedNode & {
  type: OscillatorType;
  readonly frequency: AudioParamLike;
};

export type RawGain = RawAudioNode & Pick<GainNodeLike, "gain">;

export type RawBiquadFilter = RawAudioNode &
  Pick<BiquadFilterNodeLike, "frequency" | "Q"> & { type: BiquadFilterType };

export type RawPanner = RawAudioNode &
  Pick<PannerNodeLike, "refDistance" | "maxDistance" | "positionX" | "positionY" | "positionZ"> & {
    panningModel: PanningModelType;
    distanceModel: DistanceModelType;
  };

export type NodeMap = WeakMap<AudioNodeLike, RawAudioNode>;

export function wrapNode<T extends AudioNodeLike>(map: NodeMap, raw: RawAudioNode, wrapper: T): T {
  map.set(wrapper, raw);
  return wrapper;
}

export function baseNode(map: NodeMap, raw: RawAudioNode): AudioNodeLike {
  return {
    connect(destination: AudioNodeLike, outputIndex?: number, inputIndex?: number): void {
      const target = map.get(destination);
      if (target === undefined) return;
      if (outputIndex !== undefined) raw.connect(target, outputIndex, inputIndex);
      else raw.connect(target);
    },
    disconnect: () => raw.disconnect(),
  };
}

function toOscType(t: OscillatorType): OscillatorNodeLike["type"] {
  return t === "square" || t === "sawtooth" || t === "triangle" ? t : "sine";
}

function toFilterType(t: BiquadFilterType): BiquadFilterNodeLike["type"] {
  return t === "highpass" || t === "bandpass" ? t : "lowpass";
}

function toDistModel(m: DistanceModelType): PannerNodeLike["distanceModel"] {
  return m === "linear" || m === "exponential" ? m : "inverse";
}

export function wrapAnalyser(map: NodeMap, analyser: RawAnalyser): AnalyserNodeLike {
  return wrapNode(map, analyser, {
    ...baseNode(map, analyser),
    get fftSize() {
      return analyser.fftSize;
    },
    set fftSize(v: number) {
      analyser.fftSize = v;
    },
    get frequencyBinCount() {
      return analyser.frequencyBinCount;
    },
    ...(analyser.getFloatTimeDomainData !== undefined
      ? {
          getFloatTimeDomainData: (arr: Float32Array<ArrayBuffer>) =>
            analyser.getFloatTimeDomainData?.(arr),
        }
      : {}),
    ...(analyser.getByteTimeDomainData !== undefined
      ? {
          getByteTimeDomainData: (arr: Uint8Array<ArrayBuffer>) =>
            analyser.getByteTimeDomainData?.(arr),
        }
      : {}),
  });
}

export function wrapBufferSource(map: NodeMap, src: RawBufferSource): AudioBufferSourceNodeLike {
  return wrapNode(map, src, {
    ...baseNode(map, src),
    get buffer() {
      return src.buffer;
    },
    set buffer(v: AudioBufferLike | null) {
      src.buffer = v;
    },
    playbackRate: src.playbackRate,
    get loop() {
      return src.loop;
    },
    set loop(v: boolean) {
      src.loop = v;
    },
    addEventListener: (type, fn) => src.addEventListener(type, fn, { once: true }),
    start: (when?: number) => src.start(when),
    stop: (when?: number) => src.stop(when),
  });
}

export function wrapOscillator(map: NodeMap, osc: RawOscillator): OscillatorNodeLike {
  return wrapNode(map, osc, {
    ...baseNode(map, osc),
    get type() {
      return toOscType(osc.type);
    },
    set type(v: OscillatorNodeLike["type"]) {
      osc.type = v;
    },
    frequency: osc.frequency,
    addEventListener: (type, fn) => osc.addEventListener(type, fn, { once: true }),
    start: (when?: number) => osc.start(when),
    stop: (when?: number) => osc.stop(when),
  });
}

export function wrapBiquadFilter(map: NodeMap, f: RawBiquadFilter): BiquadFilterNodeLike {
  return wrapNode(map, f, {
    ...baseNode(map, f),
    get type() {
      return toFilterType(f.type);
    },
    set type(v: BiquadFilterNodeLike["type"]) {
      f.type = v;
    },
    frequency: f.frequency,
    Q: f.Q,
  });
}

export function wrapPanner(map: NodeMap, p: RawPanner): PannerNodeLike {
  return wrapNode(map, p, {
    ...baseNode(map, p),
    get panningModel() {
      return p.panningModel === "HRTF" ? "HRTF" : "equalpower";
    },
    set panningModel(v: PannerNodeLike["panningModel"]) {
      p.panningModel = v;
    },
    get distanceModel() {
      return toDistModel(p.distanceModel);
    },
    set distanceModel(v: PannerNodeLike["distanceModel"]) {
      p.distanceModel = v;
    },
    get refDistance() {
      return p.refDistance;
    },
    set refDistance(v: number) {
      p.refDistance = v;
    },
    get maxDistance() {
      return p.maxDistance;
    },
    set maxDistance(v: number) {
      p.maxDistance = v;
    },
    positionX: p.positionX,
    positionY: p.positionY,
    positionZ: p.positionZ,
  });
}
