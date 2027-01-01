/*
  ZzFX - Zuper Zmall Zound Zynth v1.4.0 by Frank Force
  https://github.com/KilledByAPixel/ZzFX

  MIT License

  Copyright (c) 2019 Frank Force

  Permission is hereby granted, free of charge, to any person obtaining a copy
  of this software and associated documentation files (the "Software"), to deal
  in the Software without restriction, including without limitation the rights
  to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
  copies of the Software, and to permit persons to whom the Software is
  furnished to do so, subject to the following conditions:

  The above copyright notice and this permission notice shall be included in all
  copies or substantial portions of the Software.

  THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
  IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
  FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
  AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
  LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
  OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
  SOFTWARE.
*/

export const ZZFX_SAMPLE_RATE = 44_100;

/**
 * ZzFX v1.4.0 parameter list:
 * [volume, randomness, frequency, attack, sustain, release, shape, shapeCurve,
 *  slide, deltaSlide, pitchJump, pitchJumpTime, repeatTime, noise, modulation,
 *  bitCrush, delay, sustainVolume, decay, tremolo, filter]
 */
export type ZzfxParams = readonly (number | undefined)[];

const TWO_PI = Math.PI * 2;
const MIN_ATTACK_SAMPLES = 9;

interface SynthState {
  frequency: number;
  startFrequency: number;
  slide: number;
  readonly startSlide: number;
  readonly deltaSlide: number;
  readonly pitchJump: number;
  readonly pitchJumpTime: number;
  readonly repeatTime: number;
  readonly noise: number;
  readonly modulation: number;
  readonly bitCrushStep: number;
  readonly delay: number;
  readonly sustainVolume: number;
  readonly attack: number;
  readonly decay: number;
  readonly sustain: number;
  readonly release: number;
  readonly tremolo: number;
  readonly filter: number;
  readonly shape: number;
  readonly shapeCurve: number;
  readonly volume: number;
  readonly length: number;
  readonly a1: number;
  readonly a2: number;
  readonly b0: number;
  readonly b1: number;
  readonly b2: number;
}

function p(params: ZzfxParams, index: number, fallback: number): number {
  return params[index] ?? fallback;
}

function waveSample(t: number, shape: number, shapeCurve: number): number {
  if (shape === 0) return Math.sin(t);
  if (shape === 1) return 1 - 4 * Math.abs(Math.round(t / TWO_PI) - t / TWO_PI);
  if (shape === 2) return 1 - (((((2 * t) / TWO_PI) % 2) + 2) % 2);
  if (shape === 3) return Math.max(Math.min(Math.tan(t), 1), -1);
  if (shape === 4) return Math.sin(t ** 3);
  return (t / TWO_PI) % 1 < shapeCurve / 2 ? 1 : -1;
}

function envelopeGain(i: number, s: SynthState): number {
  if (i < s.attack) return i / s.attack;
  if (i < s.attack + s.decay) return 1 - ((i - s.attack) / s.decay) * (1 - s.sustainVolume);
  if (i < s.attack + s.decay + s.sustain) return s.sustainVolume;
  if (i < s.length - s.delay) {
    return s.release > 0 ? ((s.length - i - s.delay) / s.release) * s.sustainVolume : 0;
  }
  return 0;
}

function createSynthState(params: ZzfxParams): SynthState {
  const sr = ZZFX_SAMPLE_RATE;
  const volume = p(params, 0, 1);
  const attack = p(params, 3, 0) * sr || MIN_ATTACK_SAMPLES;
  const sustain = p(params, 4, 0) * sr;
  const release = p(params, 5, 0.1) * sr;
  const slide = (p(params, 8, 0) * 500 * TWO_PI) / sr / sr;
  const delay = p(params, 16, 0) * sr;
  const decay = p(params, 18, 0) * sr;
  const filter = p(params, 20, 0);
  const filterSign = filter < 0 ? -1 : 1;
  const w = (TWO_PI * Math.abs(filter) * 2) / sr;
  const cos = Math.cos(w);
  const alpha = Math.sin(w) / 4;
  const a0 = 1 + alpha;
  const b0 = (1 + filterSign * cos) / 2 / a0;
  const startFrequency = (p(params, 2, 220) * TWO_PI) / sr;
  const length = Math.trunc(attack + decay + sustain + release + delay);
  return {
    frequency: startFrequency,
    startFrequency,
    slide,
    startSlide: slide,
    deltaSlide: (p(params, 9, 0) * 500 * TWO_PI) / sr ** 3,
    pitchJump: (p(params, 10, 0) * TWO_PI) / sr,
    pitchJumpTime: p(params, 11, 0) * sr,
    repeatTime: Math.trunc(p(params, 12, 0) * sr),
    noise: p(params, 13, 0),
    modulation: (p(params, 14, 0) * TWO_PI) / sr,
    bitCrushStep: Math.trunc(p(params, 15, 0) * 100),
    delay,
    sustainVolume: p(params, 17, 1),
    attack,
    decay,
    sustain,
    release,
    tremolo: p(params, 19, 0),
    filter,
    shape: p(params, 6, 0),
    shapeCurve: p(params, 7, 1),
    volume,
    length: length > 0 ? length : 0,
    a1: (-2 * cos) / a0,
    a2: (1 - alpha) / a0,
    b0,
    b1: -(filterSign + cos) / a0,
    b2: b0,
  };
}

interface SynthRunner {
  modOffset: number;
  repeat: number;
  crush: number;
  jump: number;
  t: number;
  sample: number;
  x2: number;
  x1: number;
  y2: number;
  y1: number;
}

function applyDelay(raw: number, i: number, out: Float32Array, s: SynthState): number {
  if (s.delay <= 0) return raw;
  if (s.delay > i || s.volume === 0) return raw / 2;
  const tail = i < s.length - s.delay ? 1 : (s.length - i) / s.delay;
  return raw / 2 + tail * ((out[Math.trunc(i - s.delay)] ?? 0) / 2 / s.volume);
}

function applyFilter(raw: number, r: SynthRunner, s: SynthState): number {
  if (s.filter === 0) return raw;
  const nextY = s.b2 * r.x2 + s.b1 * r.x1 + s.b0 * raw - s.a2 * r.y2 - s.a1 * r.y1;
  r.x2 = r.x1;
  r.x1 = raw;
  r.y2 = r.y1;
  r.y1 = nextY;
  return nextY;
}

function stepOscillator(i: number, out: Float32Array, r: SynthRunner, s: SynthState): void {
  r.crush += 1;
  if (s.bitCrushStep === 0 || r.crush % s.bitCrushStep === 0) {
    const raw = waveSample(r.t, s.shape, s.shapeCurve);
    const shaped = s.shape > 4 ? raw : (raw < 0 ? -1 : 1) * Math.abs(raw) ** s.shapeCurve;
    const trem = s.repeatTime
      ? 1 - s.tremolo + s.tremolo * Math.sin((TWO_PI * i) / s.repeatTime)
      : 1;
    r.sample = applyFilter(applyDelay(trem * shaped * envelopeGain(i, s), i, out, s), r, s);
  }
  const scaled = r.sample * s.volume;
  out[i] = Number.isFinite(scaled) ? Math.max(-1, Math.min(1, scaled)) : 0;
}

function advancePhase(i: number, r: SynthRunner, s: SynthState): void {
  s.slide += s.deltaSlide;
  s.frequency += s.slide;
  const freq = s.frequency * Math.cos(s.modulation * r.modOffset);
  r.modOffset += 1;
  r.t += freq + freq * s.noise * (((i * i * TWO_PI) % 2) - 1);
  if (r.jump !== 0) {
    r.jump += 1;
    if (r.jump > s.pitchJumpTime) {
      s.frequency += s.pitchJump;
      s.startFrequency += s.pitchJump;
      r.jump = 0;
    }
  }
  if (s.repeatTime !== 0) {
    r.repeat += 1;
    if (r.repeat % s.repeatTime === 0) {
      s.frequency = s.startFrequency;
      s.slide = s.startSlide;
      if (r.jump === 0) r.jump = 1;
    }
  }
}

/**
 * Pure, side-effect-free ZzFX v1.4.0 PCM synthesizer (`buildSamples` algorithm).
 * Produces deterministic, bounded `[-1, 1]` mono Float32Array buffers at 44.1 kHz
 * without creating any `AudioContext`.
 */
export function synthesizeSamples(params: ZzfxParams): Float32Array {
  const s = createSynthState(params);
  const out = new Float32Array(s.length);
  const r: SynthRunner = {
    modOffset: 0,
    repeat: 0,
    crush: 0,
    jump: 1,
    t: 0,
    sample: 0,
    x2: 0,
    x1: 0,
    y2: 0,
    y1: 0,
  };
  for (let i = 0; i < s.length; i += 1) {
    stepOscillator(i, out, r, s);
    advancePhase(i, r, s);
  }
  return out;
}
