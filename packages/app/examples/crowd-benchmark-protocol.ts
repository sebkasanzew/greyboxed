export type CrowdWorkerCommand =
  | {
      readonly type: "configure";
      readonly entityCount: number;
    }
  | {
      readonly type: "step";
      readonly requestId: number;
    }
  | {
      readonly type: "return-buffer";
      readonly buffer: ArrayBuffer;
    }
  | {
      readonly type: "reset";
    };

export interface CrowdWorkerFrameEvent {
  readonly type: "frame-transferable";
  readonly requestId: number;
  readonly count: number;
  readonly buffer: ArrayBuffer;
  readonly poolAllocated: boolean;
  readonly workerStepMs: number;
}

export type CrowdWorkerEvent =
  | CrowdWorkerFrameEvent
  | {
      readonly type: "error";
      readonly requestId: number | null;
      readonly message: string;
    };
