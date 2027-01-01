import { describe, expect, it, vi } from "vitest";
import { VOICE_RECIPES } from "../src/audio/voice-recipes";
import { synthesizeSamples, ZZFX_SAMPLE_RATE } from "../src/audio/zzfx-synth";

function computeRms(samples: Float32Array): number {
  let sumSq = 0;
  for (const s of samples) sumSq += s * s;
  return Math.sqrt(sumSq / samples.length);
}

describe("zzfx-synth (pure-TS ZzFX v1.4.0)", () => {
  it("generates finite, bounded [-1, 1], audible PCM (rms > 0.05) for every voice recipe", () => {
    expect(ZZFX_SAMPLE_RATE).toBe(44_100);
    for (const [id, recipe] of Object.entries(VOICE_RECIPES)) {
      const samples = synthesizeSamples(recipe.params);
      expect(samples, id).toBeInstanceOf(Float32Array);
      expect(samples.length, `${id} length`).toBeGreaterThan(100);

      let maxAbs = 0;
      for (const sample of samples) {
        expect(Number.isFinite(sample), `${id} finite`).toBe(true);
        const abs = Math.abs(sample);
        expect(abs, `${id} bounded`).toBeLessThanOrEqual(1);
        if (abs > maxAbs) maxAbs = abs;
      }

      const rms = computeRms(samples);
      expect(rms, `${id} rms=${rms.toFixed(4)}`).toBeGreaterThan(0.05);
      expect(maxAbs, `${id} peak=${maxAbs.toFixed(4)}`).toBeGreaterThan(0.15);
    }
  });

  it("is 100% deterministic and never accesses AudioContext during synthesis", () => {
    const ctorSpy = vi.fn();
    vi.stubGlobal("AudioContext", ctorSpy);
    try {
      const first = synthesizeSamples(VOICE_RECIPES.beacon.params);
      const second = synthesizeSamples(VOICE_RECIPES.beacon.params);
      expect(Array.from(first)).toEqual(Array.from(second));
      expect(ctorSpy).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
