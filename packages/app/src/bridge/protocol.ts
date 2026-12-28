import type {
  InputFrame,
  LevelConfig,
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
      readonly frame: InputFrame;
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
      readonly level: LevelConfig;
      readonly initialSnapshot: SimulationSnapshot;
    }
  | {
      readonly type: "step_output";
      readonly output: SimulationStepOutput;
    }
  | {
      readonly type: "replay";
      readonly requestId: number;
      readonly replay: Replay;
    }
  | {
      readonly type: "error";
      readonly message: string;
    };
