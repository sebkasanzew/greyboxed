export interface AudioParamLike {
  value: number;
  setValueAtTime(value: number, startTime: number): unknown;
  linearRampToValueAtTime(value: number, endTime: number): unknown;
  exponentialRampToValueAtTime(value: number, endTime: number): unknown;
}

export interface AudioNodeLike {
  connect(destination: AudioNodeLike): unknown;
  disconnect(): void;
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
  readonly positionX: AudioParamLike;
  readonly positionY: AudioParamLike;
  readonly positionZ: AudioParamLike;
  readonly forwardX: AudioParamLike;
  readonly forwardY: AudioParamLike;
  readonly forwardZ: AudioParamLike;
  readonly upX: AudioParamLike;
  readonly upY: AudioParamLike;
  readonly upZ: AudioParamLike;
}

export type AudioContextStateLike = "suspended" | "running" | "closed" | "interrupted";

export interface AudioContextLike {
  readonly currentTime: number;
  readonly state: AudioContextStateLike;
  readonly destination: AudioNodeLike;
  readonly listener: AudioListenerLike;
  createOscillator(): OscillatorNodeLike;
  createGain(): GainNodeLike;
  createBiquadFilter(): BiquadFilterNodeLike;
  createPanner(): PannerNodeLike;
  resume(): Promise<void>;
  close(): Promise<void>;
}

function wrapNode<T extends AudioNodeLike>(
  rawNodes: WeakMap<AudioNodeLike, AudioNode>,
  raw: AudioNode,
  wrapper: T,
): T {
  rawNodes.set(wrapper, raw);
  return wrapper;
}

function baseNode(rawNodes: WeakMap<AudioNodeLike, AudioNode>, raw: AudioNode): AudioNodeLike {
  return {
    connect(destination: AudioNodeLike): void {
      const target = rawNodes.get(destination);
      if (target !== undefined) {
        raw.connect(target);
      }
    },
    disconnect(): void {
      raw.disconnect();
    },
  };
}

function toOscillatorType(type: OscillatorType): OscillatorNodeLike["type"] {
  if (type === "square" || type === "sawtooth" || type === "triangle") {
    return type;
  }
  return "sine";
}

function toFilterType(type: BiquadFilterType): BiquadFilterNodeLike["type"] {
  if (type === "highpass" || type === "bandpass") {
    return type;
  }
  return "lowpass";
}

function toPanningModel(model: PanningModelType): PannerNodeLike["panningModel"] {
  return model === "HRTF" ? "HRTF" : "equalpower";
}

function toDistanceModel(model: DistanceModelType): PannerNodeLike["distanceModel"] {
  if (model === "linear" || model === "exponential") {
    return model;
  }
  return "inverse";
}

function wrapAudioContext(ctx: AudioContext): AudioContextLike {
  const rawNodes = new WeakMap<AudioNodeLike, AudioNode>();
  const destination = wrapNode(rawNodes, ctx.destination, baseNode(rawNodes, ctx.destination));

  return {
    get currentTime(): number {
      return ctx.currentTime;
    },
    get state(): AudioContextStateLike {
      return ctx.state;
    },
    destination,
    listener: ctx.listener,
    createOscillator(): OscillatorNodeLike {
      const osc = ctx.createOscillator();
      const node: OscillatorNodeLike = {
        ...baseNode(rawNodes, osc),
        get type(): OscillatorNodeLike["type"] {
          return toOscillatorType(osc.type);
        },
        set type(value: OscillatorNodeLike["type"]) {
          osc.type = value;
        },
        frequency: osc.frequency,
        addEventListener(type: "ended", listener: () => void): void {
          osc.addEventListener(type, listener, { once: true });
        },
        start(when?: number): void {
          osc.start(when);
        },
        stop(when?: number): void {
          osc.stop(when);
        },
      };
      return wrapNode(rawNodes, osc, node);
    },
    createGain(): GainNodeLike {
      const gain = ctx.createGain();
      return wrapNode(rawNodes, gain, { ...baseNode(rawNodes, gain), gain: gain.gain });
    },
    createBiquadFilter(): BiquadFilterNodeLike {
      const filter = ctx.createBiquadFilter();
      const node: BiquadFilterNodeLike = {
        ...baseNode(rawNodes, filter),
        get type(): BiquadFilterNodeLike["type"] {
          return toFilterType(filter.type);
        },
        set type(value: BiquadFilterNodeLike["type"]) {
          filter.type = value;
        },
        frequency: filter.frequency,
        Q: filter.Q,
      };
      return wrapNode(rawNodes, filter, node);
    },
    createPanner(): PannerNodeLike {
      const panner = ctx.createPanner();
      const node: PannerNodeLike = {
        ...baseNode(rawNodes, panner),
        get panningModel(): PannerNodeLike["panningModel"] {
          return toPanningModel(panner.panningModel);
        },
        set panningModel(value: PannerNodeLike["panningModel"]) {
          panner.panningModel = value;
        },
        get distanceModel(): PannerNodeLike["distanceModel"] {
          return toDistanceModel(panner.distanceModel);
        },
        set distanceModel(value: PannerNodeLike["distanceModel"]) {
          panner.distanceModel = value;
        },
        get refDistance(): number {
          return panner.refDistance;
        },
        set refDistance(value: number) {
          panner.refDistance = value;
        },
        get maxDistance(): number {
          return panner.maxDistance;
        },
        set maxDistance(value: number) {
          panner.maxDistance = value;
        },
        positionX: panner.positionX,
        positionY: panner.positionY,
        positionZ: panner.positionZ,
      };
      return wrapNode(rawNodes, panner, node);
    },
    resume(): Promise<void> {
      return ctx.resume();
    },
    close(): Promise<void> {
      return ctx.close();
    },
  };
}

export function createBrowserAudioContext(
  host: { readonly AudioContext?: typeof AudioContext } = globalThis,
): AudioContextLike | null {
  const AudioCtor = host.AudioContext;
  if (typeof AudioCtor !== "function") {
    return null;
  }
  try {
    return wrapAudioContext(new AudioCtor());
  } catch {
    return null;
  }
}
