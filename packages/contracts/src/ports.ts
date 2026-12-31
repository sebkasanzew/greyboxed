import type { SceneDiagnostics } from "./diagnostics";
import type { LevelConfig, LevelConfigInput } from "./level";
import type { GameConfigInput, InputFrame, Replay, SimRuntimePreference } from "./schemas";
import type { RenderFrame } from "./snapshot";
import type { Tick } from "./units";

export interface InputSource {
  sampleFrame(targetTick: Tick): InputFrame;
  dispose(): void;
}

export interface SimulationBridgeOptions {
  readonly seed?: number;
  readonly level?: Partial<LevelConfigInput>;
  readonly config?: Partial<GameConfigInput>;
}

export interface SimulationBridge {
  readonly runtime: SimRuntimePreference;
  readonly level: LevelConfig;
  advanceFrame(deltaSeconds: number, inputSource: InputSource): RenderFrame;
  loadLevel(level: LevelConfigInput): Promise<LevelConfig>;
  exportReplay(): Promise<Replay>;
  dispose(): void;
}

export interface RenderViewPort {
  readonly backend: string;
  setLevel(level: LevelConfig): void;
  applyFrame(frame: RenderFrame): void;
  resize(width: number, height: number): void;
  inspectScene(): SceneDiagnostics;
  dispose(): void;
}

export interface AudioViewPort {
  readonly backend: string;
  readonly muted: boolean;
  setMuted(muted: boolean): void;
  applyFrame(frame: RenderFrame): void;
  dispose(): void;
}
