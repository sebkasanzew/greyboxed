import type { LevelConfig, LevelConfigInput, RenderFrame } from "@greyboxed/contracts";
import type { ThreeRenderViewPort, ViewMode } from "@greyboxed/render-three";
import type { ReplayControllerPort } from "./replay-helpers";

export type DevAudioState = "running" | "suspended" | "blocked" | "unavailable";

export interface DevAudioStatus {
  readonly state: DevAudioState;
  readonly muted: boolean;
  readonly peak?: number;
  readonly testing?: boolean;
}

export interface DevAudioBridge {
  getStatus(): DevAudioStatus;
  setMuted(muted: boolean): void;
  testSpatialSweep(): Promise<boolean>;
}

export interface LevelCatalogEntry {
  readonly id: string;
  readonly label: string;
  readonly detail: string;
  readonly level: LevelConfig;
}

export interface GreyboxedDevController {
  open(): Promise<void>;
  close(): void;
  toggle(): Promise<void>;
  isOpen(): boolean;
}

export interface WorkbenchHostContext extends ReplayControllerPort {
  readonly root: HTMLElement;
  readonly canvas: HTMLCanvasElement;
  readonly view: ThreeRenderViewPort;
  readonly runtime: string;
  readonly audio: DevAudioBridge;
  readonly levels: readonly LevelCatalogEntry[];
  readonly getCurrentLevel: () => LevelConfig;
  readonly getActiveInputSource?: () => string;
  readonly loadLevel: (level: LevelConfigInput) => Promise<LevelConfig>;
  readonly onModeChange: (mode: ViewMode) => void;
  readonly onClose: () => void;
}

export interface WorkbenchControllerHandle {
  onLevelChanged(level: LevelConfig): void;
  onAudioChanged(): void;
  onFrame(frame: RenderFrame, width: number, height: number): void;
  notifyReplayChanged(): void;
  setMode(mode: ViewMode): void;
}

export interface MountedWorkbenchHandle {
  readonly controller: WorkbenchControllerHandle;
  dispose(): void;
}

export type WorkbenchLoader = (host: WorkbenchHostContext) => Promise<MountedWorkbenchHandle>;

const EDITABLE_TAGS = new Set(["input", "textarea", "select"]);

/** Returns true when `target` is a text input, textarea, select, or contenteditable element. */
export function isEditableEventTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) {
    return false;
  }
  if (EDITABLE_TAGS.has(target.tagName.toLowerCase())) {
    return true;
  }
  return target.closest("[contenteditable=''], [contenteditable='true']") !== null;
}
