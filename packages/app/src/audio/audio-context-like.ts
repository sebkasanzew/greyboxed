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

interface RawAudioNode {
  connect(destination: object): unknown;
  disconnect(): void;
}

type RawOscillator = RawAudioNode &
  Pick<OscillatorNodeLike, "frequency" | "start" | "stop"> & {
    type: OscillatorType;
    addEventListener(
      type: "ended",
      listener: () => void,
      options?: { readonly once?: boolean },
    ): void;
  };

type RawGain = RawAudioNode & Pick<GainNodeLike, "gain">;

type RawBiquadFilter = RawAudioNode &
  Pick<BiquadFilterNodeLike, "frequency" | "Q"> & { type: BiquadFilterType };

type RawPanner = RawAudioNode &
  Pick<PannerNodeLike, "refDistance" | "maxDistance" | "positionX" | "positionY" | "positionZ"> & {
    panningModel: PanningModelType;
    distanceModel: DistanceModelType;
  };

type RawAudioContext = Pick<
  AudioContextLike,
  "currentTime" | "state" | "listener" | "resume" | "close"
> & {
  readonly destination: RawAudioNode;
  createOscillator(): RawOscillator;
  createGain(): RawGain;
  createBiquadFilter(): RawBiquadFilter;
  createPanner(): RawPanner;
};

function wrapNode<T extends AudioNodeLike>(
  rawNodes: WeakMap<AudioNodeLike, RawAudioNode>,
  raw: RawAudioNode,
  wrapper: T,
): T {
  rawNodes.set(wrapper, raw);
  return wrapper;
}

function baseNode(
  rawNodes: WeakMap<AudioNodeLike, RawAudioNode>,
  raw: RawAudioNode,
): AudioNodeLike {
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

function toOscType(type: OscillatorType): OscillatorNodeLike["type"] {
  return type === "square" || type === "sawtooth" || type === "triangle" ? type : "sine";
}

function toFilterType(type: BiquadFilterType): BiquadFilterNodeLike["type"] {
  return type === "highpass" || type === "bandpass" ? type : "lowpass";
}

function toDistModel(model: DistanceModelType): PannerNodeLike["distanceModel"] {
  return model === "linear" || model === "exponential" ? model : "inverse";
}

function wrapAudioContext(ctx: RawAudioContext): AudioContextLike {
  const rawNodes = new WeakMap<AudioNodeLike, RawAudioNode>();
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
      return wrapNode(rawNodes, osc, {
        ...baseNode(rawNodes, osc),
        get type(): OscillatorNodeLike["type"] {
          return toOscType(osc.type);
        },
        set type(value: OscillatorNodeLike["type"]) {
          osc.type = value;
        },
        frequency: osc.frequency,
        addEventListener(type, listener): void {
          osc.addEventListener(type, listener, { once: true });
        },
        start: (when?: number): void => osc.start(when),
        stop: (when?: number): void => osc.stop(when),
      });
    },
    createGain(): GainNodeLike {
      const gain = ctx.createGain();
      return wrapNode(rawNodes, gain, { ...baseNode(rawNodes, gain), gain: gain.gain });
    },
    createBiquadFilter(): BiquadFilterNodeLike {
      const filter = ctx.createBiquadFilter();
      return wrapNode(rawNodes, filter, {
        ...baseNode(rawNodes, filter),
        get type(): BiquadFilterNodeLike["type"] {
          return toFilterType(filter.type);
        },
        set type(value: BiquadFilterNodeLike["type"]) {
          filter.type = value;
        },
        frequency: filter.frequency,
        Q: filter.Q,
      });
    },
    createPanner(): PannerNodeLike {
      const panner = ctx.createPanner();
      return wrapNode(rawNodes, panner, {
        ...baseNode(rawNodes, panner),
        get panningModel(): PannerNodeLike["panningModel"] {
          return panner.panningModel === "HRTF" ? "HRTF" : "equalpower";
        },
        set panningModel(value: PannerNodeLike["panningModel"]) {
          panner.panningModel = value;
        },
        get distanceModel(): PannerNodeLike["distanceModel"] {
          return toDistModel(panner.distanceModel);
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
      });
    },
    resume: (): Promise<void> => ctx.resume(),
    close: (): Promise<void> => ctx.close(),
  };
}

export function createBrowserAudioContext(
  host: { readonly AudioContext?: new () => RawAudioContext } = globalThis,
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
