import type { AnalyserNodeLike, AudioContextLike, AudioNodeLike } from "./audio-types";

export interface AudioOutputLevel {
  readonly peak: number;
  readonly leftPeak: number;
  readonly rightPeak: number;
}

export const SILENT_OUTPUT_LEVEL: AudioOutputLevel = {
  peak: 0,
  leftPeak: 0,
  rightPeak: 0,
};

const METER_FFT_SIZE = 256;

function readAnalyserPeak(
  analyser: AnalyserNodeLike,
  floatBuf: Float32Array<ArrayBuffer>,
  byteBuf: Uint8Array<ArrayBuffer>,
): number {
  if (analyser.getFloatTimeDomainData !== undefined) {
    analyser.getFloatTimeDomainData(floatBuf);
    let max = 0;
    for (const sample of floatBuf) {
      const mag = Math.abs(sample);
      if (mag > max) max = mag;
    }
    return Math.min(1, max);
  }
  if (analyser.getByteTimeDomainData !== undefined) {
    analyser.getByteTimeDomainData(byteBuf);
    let max = 0;
    for (const sample of byteBuf) {
      const mag = Math.abs((sample - 128) / 128);
      if (mag > max) max = mag;
    }
    return Math.min(1, max);
  }
  return 0;
}

export class AudioOutputMeter {
  private readonly splitter: AudioNodeLike | null;
  private readonly leftAnalyser: AnalyserNodeLike;
  private readonly rightAnalyser: AnalyserNodeLike | null;
  private readonly floatBuf: Float32Array<ArrayBuffer>;
  private readonly byteBuf: Uint8Array<ArrayBuffer>;

  private constructor(
    splitter: AudioNodeLike | null,
    leftAnalyser: AnalyserNodeLike,
    rightAnalyser: AnalyserNodeLike | null,
  ) {
    this.splitter = splitter;
    this.leftAnalyser = leftAnalyser;
    this.rightAnalyser = rightAnalyser;
    this.floatBuf = new Float32Array(new ArrayBuffer(METER_FFT_SIZE * 4));
    this.byteBuf = new Uint8Array(new ArrayBuffer(METER_FFT_SIZE));
  }

  static attach(ctx: AudioContextLike, source: AudioNodeLike): AudioOutputMeter | null {
    if (ctx.createAnalyser === undefined) return null;
    const leftAnalyser = ctx.createAnalyser();
    leftAnalyser.fftSize = METER_FFT_SIZE;
    if (ctx.createChannelSplitter !== undefined) {
      const rightAnalyser = ctx.createAnalyser();
      rightAnalyser.fftSize = METER_FFT_SIZE;
      const splitter = ctx.createChannelSplitter(2);
      source.connect(splitter);
      splitter.connect(leftAnalyser, 0, 0);
      splitter.connect(rightAnalyser, 1, 0);
      return new AudioOutputMeter(splitter, leftAnalyser, rightAnalyser);
    }
    source.connect(leftAnalyser);
    return new AudioOutputMeter(null, leftAnalyser, null);
  }

  read(): AudioOutputLevel {
    const leftPeak = readAnalyserPeak(this.leftAnalyser, this.floatBuf, this.byteBuf);
    const rightPeak =
      this.rightAnalyser !== null
        ? readAnalyserPeak(this.rightAnalyser, this.floatBuf, this.byteBuf)
        : leftPeak;
    return {
      peak: Math.max(leftPeak, rightPeak),
      leftPeak,
      rightPeak,
    };
  }

  dispose(): void {
    this.splitter?.disconnect();
    this.leftAnalyser.disconnect();
    this.rightAnalyser?.disconnect();
  }
}
