import type { AudioOutputLevel } from "./audio/audio-meter";
import type { WorkbenchAudioStatus } from "./ui/workbench-port";

export interface DevAudioBridge {
  getStatus(): WorkbenchAudioStatus;
  setMuted(muted: boolean): void;
  testSpatialSweep(): Promise<boolean>;
}

export function createDevAudioBridge(
  audio: {
    readonly audioState: WorkbenchAudioStatus["state"];
    readonly muted: boolean;
    getOutputLevel(): AudioOutputLevel;
    setMuted(muted: boolean): void;
    playTestSpatialSweep(): Promise<boolean>;
  },
  onChanged: () => void,
): DevAudioBridge {
  let testing = false;
  return {
    getStatus: () => ({
      state: audio.audioState,
      muted: audio.muted,
      peak: audio.getOutputLevel().peak,
      testing,
    }),
    setMuted: (muted) => audio.setMuted(muted),
    testSpatialSweep: async () => {
      if (audio.muted) audio.setMuted(false);
      testing = true;
      onChanged();
      const played = await audio.playTestSpatialSweep();
      if (!played) {
        testing = false;
        onChanged();
        return false;
      }
      globalThis.setTimeout(() => {
        testing = false;
        onChanged();
      }, 780);
      return true;
    },
  };
}
