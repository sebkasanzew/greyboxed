import {
  type LevelConfigInput,
  type RenderFrame,
  type SimulationBridge,
  selectPrimaryPlayer,
} from "@greyboxed/contracts";
import type { EditorPlaygroundView } from "@greyboxed/render-three";
import { createSimulationBridge } from "./bridge";
import { KeyboardInputSource } from "./keyboard-input";

export interface TelemetryRefs {
  readonly telemetryTick: HTMLElement;
  readonly telemetryPos: HTMLElement;
  readonly telemetrySpeed: HTMLElement;
  readonly telemetryGrounded: HTMLElement;
  readonly telemetryEvent: HTMLElement;
}

interface PlaytestSnapshot {
  readonly tick: number;
  readonly playerPosition: { readonly x: number; readonly y: number; readonly z: number } | null;
}

export interface PlaytestRunner {
  readonly step: (dtSeconds: number) => PlaytestSnapshot;
  readonly dispose: () => void;
}

function formatEventLabel(frame: RenderFrame): string | null {
  const latest = frame.events.at(-1);
  return latest === undefined ? null : `${latest.type}@${latest.tick}`;
}

function updateTelemetryDom(refs: TelemetryRefs, frame: RenderFrame, lastEventText: string): void {
  const player = selectPrimaryPlayer(frame.entities);
  refs.telemetryTick.textContent = String(frame.tick);
  refs.telemetryEvent.textContent = lastEventText;
  if (player === undefined) {
    refs.telemetryPos.textContent = "—";
    refs.telemetrySpeed.textContent = "—";
    refs.telemetryGrounded.textContent = "—";
    return;
  }
  const { x, y, z } = player.position;
  const speed = Math.hypot(player.velocity.x, player.velocity.y, player.velocity.z);
  refs.telemetryPos.textContent = `${x.toFixed(2)}, ${y.toFixed(2)}, ${z.toFixed(2)}`;
  refs.telemetrySpeed.textContent = `${speed.toFixed(2)} m/s`;
  refs.telemetryGrounded.textContent = player.state.grounded ? "yes" : "no";
}

export async function createPlaytestRunner(
  level: LevelConfigInput,
  win: Window,
  view: EditorPlaygroundView,
  refs: TelemetryRefs,
): Promise<PlaytestRunner> {
  const bridge: SimulationBridge = await createSimulationBridge("local", { level });
  const input = new KeyboardInputSource(win);
  let lastEventText = "none";
  return {
    step(dtSeconds: number): PlaytestSnapshot {
      const frame = bridge.advanceFrame(dtSeconds, input);
      const player = selectPrimaryPlayer(frame.entities);
      lastEventText = formatEventLabel(frame) ?? lastEventText;
      view.applyPlaytestFrame(frame);
      updateTelemetryDom(refs, frame, lastEventText);
      return {
        tick: frame.tick,
        playerPosition: player ? { ...player.position } : null,
      };
    },
    dispose(): void {
      input.dispose();
      bridge.dispose();
    },
  };
}
