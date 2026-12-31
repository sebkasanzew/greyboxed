import type { RenderFrame } from "@greyboxed/contracts";
import { selectPrimaryPlayer } from "@greyboxed/contracts";

export interface TelemetryRefs {
  readonly telemetryTick: HTMLElement;
  readonly telemetryPos: HTMLElement;
  readonly telemetrySpeed: HTMLElement;
  readonly telemetryGrounded: HTMLElement;
  readonly telemetryEvent: HTMLElement;
}

export function formatEventLabel(frame: RenderFrame): string | null {
  const latest = frame.events.at(-1);
  return latest === undefined ? null : `${latest.type}@${latest.tick}`;
}

export function updateTelemetryDom(
  refs: TelemetryRefs,
  frame: RenderFrame,
  lastEventText: string,
): void {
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
