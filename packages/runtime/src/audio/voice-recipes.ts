import type { ZzfxParams } from "./zzfx-synth";

export type SpatialCueName =
  "jump" | "land" | "collide" | "trigger" | "pickup" | "respawn" | "beacon" | "reset";

export type VoiceRecipeId =
  | SpatialCueName
  | "trigger_goal"
  | "trigger_checkpoint"
  | "trigger_hazard"
  | "trigger_exit"
  | "interact";

export interface VoiceRecipe {
  readonly params: ZzfxParams;
  readonly baseGain: number;
  readonly fallbackHz: number;
  readonly fallbackDuration: number;
}

/**
 * Curated ZzFX v1.4.0 parameter presets tuned for unmistakable 3D spatial playback
 * on laptop speakers and headphones without external audio asset files.
 */
export const VOICE_RECIPES: Readonly<Record<VoiceRecipeId, VoiceRecipe>> = {
  jump: {
    params: [0.92, 0, 260, 0.01, 0.04, 0.14, 1, 1.2, 18, 0, 120, 0.05, 0, 0, 0, 0, 0, 0.92, 0.02],
    baseGain: 0.9,
    fallbackHz: 330,
    fallbackDuration: 0.16,
  },
  land: {
    params: [1.0, 0, 120, 0.005, 0.03, 0.16, 1, 1.5, -14, 0, 0, 0, 0, 0.35, 0, 0, 0, 0.88, 0.04],
    baseGain: 0.98,
    fallbackHz: 110,
    fallbackDuration: 0.18,
  },
  collide: {
    params: [0.92, 0, 320, 0.004, 0.02, 0.1, 2, 1.6, -12, 0, 0, 0, 0, 0.55, 0, 0.1, 0, 0.82, 0.03],
    baseGain: 0.88,
    fallbackHz: 320,
    fallbackDuration: 0.12,
  },
  trigger: {
    params: [0.9, 0, 523.25, 0.01, 0.06, 0.22, 0, 1, 0, 0, 136, 0.07, 0, 0, 0, 0, 0.04, 0.92, 0.02],
    baseGain: 0.92,
    fallbackHz: 523.25,
    fallbackDuration: 0.24,
  },
  trigger_goal: {
    params: [
      0.98, 0, 523.25, 0.01, 0.09, 0.32, 0, 1, 0, 0, 260, 0.08, 0, 0, 0, 0, 0.06, 0.95, 0.02,
    ],
    baseGain: 0.98,
    fallbackHz: 659.25,
    fallbackDuration: 0.36,
  },
  trigger_checkpoint: {
    params: [0.9, 0, 440, 0.01, 0.05, 0.22, 1, 1, 0, 0, 220, 0.07, 0, 0, 0, 0, 0.05, 0.88, 0.02],
    baseGain: 0.9,
    fallbackHz: 440,
    fallbackDuration: 0.24,
  },
  trigger_hazard: {
    params: [
      0.95, 0, 165, 0.01, 0.08, 0.22, 2, 1.4, -10, 0, -45, 0.08, 0, 0.45, 0, 0.2, 0, 0.85, 0.04,
    ],
    baseGain: 0.92,
    fallbackHz: 140,
    fallbackDuration: 0.28,
  },
  trigger_exit: {
    params: [0.85, 0, 392, 0.01, 0.03, 0.14, 0, 1, -8, 0, 0, 0, 0, 0, 0, 0, 0, 0.8, 0.02],
    baseGain: 0.85,
    fallbackHz: 350,
    fallbackDuration: 0.15,
  },
  interact: {
    params: [0.88, 0, 680, 0.005, 0.02, 0.11, 5, 0.8, 6, 0, 180, 0.04, 0, 0.1, 0, 0, 0, 0.85, 0.02],
    baseGain: 0.86,
    fallbackHz: 680,
    fallbackDuration: 0.12,
  },
  pickup: {
    params: [
      0.95, 0, 659.25, 0.008, 0.05, 0.26, 0, 1, 2, 0, 328, 0.07, 0, 0, 0, 0, 0.04, 0.92, 0.02,
    ],
    baseGain: 0.94,
    fallbackHz: 880,
    fallbackDuration: 0.26,
  },
  respawn: {
    params: [
      0.92, 0, 220, 0.02, 0.12, 0.34, 1, 1, 12, 0, 220, 0.12, 0, 0.1, 0, 0, 0.08, 0.92, 0.05,
    ],
    baseGain: 0.94,
    fallbackHz: 330,
    fallbackDuration: 0.38,
  },
  beacon: {
    params: [0.95, 0, 587.33, 0.008, 0.05, 0.24, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0.06, 0.9, 0.03],
    baseGain: 0.96,
    fallbackHz: 587.33,
    fallbackDuration: 0.26,
  },
  reset: {
    params: [0.9, 0, 523.25, 0.01, 0.07, 0.26, 0, 1, 0, 0, 136, 0.09, 0, 0, 0, 0, 0.05, 0.88, 0.03],
    baseGain: 0.88,
    fallbackHz: 523.25,
    fallbackDuration: 0.28,
  },
};
