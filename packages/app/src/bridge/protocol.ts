import type {
  InputFrame,
  LevelConfig,
  LevelConfigInput,
  Replay,
  SimulationBridgeOptions,
  SimulationSnapshot,
  SimulationStepOutput,
} from "@greyboxed/contracts";

export type WorkerCommandMessage =
  | {
      readonly type: "init";
      readonly options: SimulationBridgeOptions;
    }
  | {
      readonly type: "input";
      readonly epoch: number;
      readonly frame: InputFrame;
    }
  | {
      readonly type: "load_level";
      readonly requestId: number;
      readonly epoch: number;
      readonly level: LevelConfigInput;
    }
  | {
      readonly type: "export_replay";
      readonly requestId: number;
    }
  | {
      readonly type: "dispose";
    };

export type WorkerEventMessage =
  | {
      readonly type: "ready";
      readonly epoch: number;
      readonly level: LevelConfig;
      readonly initialSnapshot: SimulationSnapshot;
    }
  | {
      readonly type: "step_output";
      readonly epoch: number;
      readonly output: SimulationStepOutput;
    }
  | {
      readonly type: "level_loaded";
      readonly requestId: number;
      readonly epoch: number;
      readonly level: LevelConfig;
      readonly initialSnapshot: SimulationSnapshot;
    }
  | {
      readonly type: "replay";
      readonly requestId: number;
      readonly replay: Replay;
    }
  | {
      readonly type: "error";
      readonly requestId?: number;
      readonly message: string;
    };
