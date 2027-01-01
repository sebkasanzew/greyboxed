import { LANDMARK_PROP_ENTITY_ID } from "@greyboxed/contracts";
import type { CameraPreset } from "@greyboxed/render-three";
import { type AgentComponent, createAgent } from "@ui-sdk/web/agent";

export type PlaygroundAgent = ReturnType<typeof createAgent>;

export interface PlaygroundEntityTelemetry {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly screenX: number | null;
  readonly screenY: number | null;
  readonly visible: boolean;
}

export interface PlaygroundDebugState {
  readonly paused: boolean;
  readonly cameraPreset: CameraPreset;
  readonly selectedEntityId: string | null;
  readonly resetCount: number;
  readonly tick: number;
  readonly backend: string;
  readonly runtime: string;
  readonly lastEventSource: string;
  readonly entities: readonly PlaygroundEntityTelemetry[];
}

declare global {
  interface Window {
    __UI_SDK_AGENT__?: PlaygroundAgent;
    __UI_SDK_PLAYGROUND_STATE__?: PlaygroundDebugState;
  }
}

export function createPlaygroundAgent(): PlaygroundAgent {
  const agent = createAgent();
  window["__UI_SDK_AGENT__"] = agent;
  return agent;
}

export function formatSnapshotSummary(components: readonly AgentComponent[]): string {
  const slim = components.map((item) => ({
    ref: item.ref,
    component: item.component,
    label: item.label,
    checked: item["checked"],
    value: item["value"],
    selected: item["selected"],
    actions: item.actions,
  }));
  return JSON.stringify(slim, null, 2);
}

type AgentActResult = Awaited<ReturnType<PlaygroundAgent["act"]>>;

function formatActResult(result: AgentActResult): string {
  if (result.ok) {
    return `act ok (${String(result.steps.length)} steps applied)`;
  }
  const error = result.error;
  return error === undefined
    ? "act error: unknown"
    : `act error step ${String(error.step)}: ${error.message}`;
}

export async function runPlaygroundAgentDemo(agent: PlaygroundAgent): Promise<string> {
  const result = await agent.act({
    steps: [
      { ref: "Simulation Paused", action: "setChecked", args: [true] },
      { ref: "Camera View Preset", action: "setValue", args: ["top-down"] },
      { ref: LANDMARK_PROP_ENTITY_ID, action: "setSelected", args: [true] },
    ],
  });
  return formatActResult(result);
}
