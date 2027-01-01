import { type LevelConfigInput, type RenderFrame, selectPrimaryPlayer } from "@greyboxed/contracts";
import type { ThreeRenderViewPort, ViewMode } from "@greyboxed/render-three";
import type { ExternalToolId, WorkbenchTelemetry } from "../ui/workbench-port";

const TOOL_STORAGE_KEY = "greyboxed-preferred-dcc-tool";

function isExternalToolId(value: string | null): value is ExternalToolId {
  return value === "blender" || value === "godot" || value === "ue5";
}

export function readPreferredTool(): ExternalToolId {
  try {
    const saved = window.localStorage.getItem(TOOL_STORAGE_KEY);
    return isExternalToolId(saved) ? saved : "blender";
  } catch {
    return "blender";
  }
}

export function savePreferredTool(tool: ExternalToolId): void {
  try {
    window.localStorage.setItem(TOOL_STORAGE_KEY, tool);
  } catch {
    // Ignore storage access errors in restricted browsing contexts.
  }
}

export async function writeClipboardText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

function countItems(list: readonly unknown[] | undefined): string {
  return String(list?.length ?? 0);
}

export function buildLevelStats(draft: LevelConfigInput): readonly (readonly [string, string])[] {
  const spawn = draft.playerSpawn ?? { x: 0, y: 1.5, z: 0 };
  const gravity = String(draft.gravityY ?? -18);
  const extent = String(draft.groundHalfExtent ?? 12);
  return [
    ["Static", String(draft.staticObjects.length)],
    ["Triggers", countItems(draft.triggerVolumes)],
    ["Platforms", countItems(draft.kinematicPlatforms)],
    ["Props", String(draft.props.length)],
    ["Gravity", `${gravity} m/s²`],
    ["Ground", `±${extent} m`],
    ["Spawn", `${spawn.x.toFixed(1)}, ${spawn.y.toFixed(1)}, ${spawn.z.toFixed(1)}`],
  ];
}

export function formatTelemetry(
  frame: RenderFrame | null,
  lastEvent: string,
  backend: string,
  runtime: string,
): WorkbenchTelemetry {
  if (frame === null) {
    return {
      tick: 0,
      posText: "—",
      speedText: "—",
      groundedText: "—",
      eventText: lastEvent,
      backend,
      runtime,
    };
  }
  const player = selectPrimaryPlayer(frame.entities);
  if (player === undefined) {
    return {
      tick: frame.tick,
      posText: "—",
      speedText: "—",
      groundedText: "—",
      eventText: lastEvent,
      backend,
      runtime,
    };
  }
  const { x, y, z } = player.position;
  const speed = Math.hypot(player.velocity.x, player.velocity.y, player.velocity.z);
  return {
    tick: frame.tick,
    posText: `${x.toFixed(2)}, ${y.toFixed(2)}, ${z.toFixed(2)}`,
    speedText: `${speed.toFixed(2)} m/s`,
    groundedText: player.state.grounded ? "yes" : "no",
    eventText: lastEvent,
    backend,
    runtime,
  };
}

export function bindInspectPointerAndDrop(ctx: {
  readonly canvas: HTMLCanvasElement;
  readonly container: HTMLElement;
  readonly win: Window;
  readonly view: ThreeRenderViewPort;
  readonly getMode: () => ViewMode;
  readonly onPick: (id: string | null) => void;
  readonly onDropFile: (file: File) => void;
}): () => void {
  const { canvas, container, win, view, getMode, onPick, onDropFile } = ctx;
  let dragging = false;
  let moved = false;
  let lastX = 0;
  let lastY = 0;

  const onDown = (e: PointerEvent): void => {
    if (e.target !== canvas || getMode() !== "inspect") return;
    dragging = true;
    moved = false;
    lastX = e.clientX;
    lastY = e.clientY;
  };
  const onMove = (e: PointerEvent): void => {
    if (!dragging || getMode() !== "inspect") return;
    const dx = e.clientX - lastX;
    const dy = e.clientY - lastY;
    if (Math.hypot(dx, dy) > 2) moved = true;
    lastX = e.clientX;
    lastY = e.clientY;
    view.orbitInspect(-dx * 0.008, dy * 0.006);
  };
  const onUp = (e: PointerEvent): void => {
    if (!dragging) return;
    dragging = false;
    if (!moved && getMode() === "inspect") {
      const rect = canvas.getBoundingClientRect();
      const ndcX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const ndcY = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      onPick(view.pickLevelObjectAtNdc(ndcX, ndcY));
    }
  };
  const onWheel = (e: WheelEvent): void => {
    if (e.target !== canvas || getMode() !== "inspect") return;
    e.preventDefault();
    view.zoomInspect(e.deltaY * 0.012);
  };
  const onDragOver = (e: DragEvent): void => {
    e.preventDefault();
    container.classList.add("drag-over");
  };
  const onDragLeave = (): void => {
    container.classList.remove("drag-over");
  };
  const onDrop = (e: DragEvent): void => {
    e.preventDefault();
    container.classList.remove("drag-over");
    const file = e.dataTransfer?.files[0];
    if (file !== undefined) onDropFile(file);
  };

  canvas.addEventListener("pointerdown", onDown);
  win.addEventListener("pointermove", onMove);
  win.addEventListener("pointerup", onUp);
  canvas.addEventListener("wheel", onWheel, { passive: false });
  win.addEventListener("dragover", onDragOver);
  win.addEventListener("dragleave", onDragLeave);
  win.addEventListener("drop", onDrop);
  return () => {
    canvas.removeEventListener("pointerdown", onDown);
    win.removeEventListener("pointermove", onMove);
    win.removeEventListener("pointerup", onUp);
    canvas.removeEventListener("wheel", onWheel);
    win.removeEventListener("dragover", onDragOver);
    win.removeEventListener("dragleave", onDragLeave);
    win.removeEventListener("drop", onDrop);
  };
}
