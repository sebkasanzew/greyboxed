import type { DebugOverlays, InspectCameraPreset, ViewMode } from "@greyboxed/render-three";
import type { RoundTripReport } from "../level-gltf/browser-io";
import type { SpatialLintFinding } from "../level-spatial-lint";
import type { InspectedEntityKind } from "../playground-editor-state";
import type { ReplayControllerState } from "../replay-helpers";

export type ExternalToolId = "blender" | "godot" | "ue5";

interface OutlinerItemView {
  readonly id: string;
  readonly kind: InspectedEntityKind;
  readonly badge: string;
  readonly gltfName: string;
}

interface InspectedEntityView {
  readonly id: string;
  readonly kind: InspectedEntityKind;
  readonly category: string;
  readonly gltfName: string;
  readonly position: { readonly x: number; readonly y: number; readonly z: number };
  readonly rotation?: {
    readonly x: number;
    readonly y: number;
    readonly z: number;
    readonly w: number;
  };
  readonly colliderSummary: string;
  readonly visualSummary: string;
  readonly details: readonly (readonly [string, string])[];
  readonly customProperties: readonly (readonly [string, string])[];
}

export interface WorkbenchLevelOption {
  readonly id: string;
  readonly label: string;
  readonly detail: string;
}

type WorkbenchAudioState = "running" | "suspended" | "blocked" | "unavailable";

export interface WorkbenchAudioStatus {
  readonly state: WorkbenchAudioState;
  readonly muted: boolean;
  readonly peak?: number;
  readonly testing?: boolean;
}

export interface WorkbenchTelemetry {
  readonly tick: number;
  readonly posText: string;
  readonly speedText: string;
  readonly groundedText: string;
  readonly eventText: string;
  readonly inputText: string;
  readonly backend: string;
  readonly runtime: string;
}

export interface WorkbenchSnapshot {
  readonly mode: ViewMode;
  readonly levelId: string;
  readonly levels: readonly WorkbenchLevelOption[];
  readonly sourceLabel: string;
  readonly statusMessage: string;
  readonly schemaValid: boolean;
  readonly schemaError: string | null;
  readonly lintFindings: readonly SpatialLintFinding[];
  readonly stats: readonly (readonly [string, string])[];
  readonly outliner: readonly OutlinerItemView[];
  readonly selectedId: string | null;
  readonly selectedEntity: InspectedEntityView | null;
  readonly overlays: DebugOverlays;
  readonly perfEnabled: boolean;
  readonly audio: WorkbenchAudioStatus;
  readonly exportedJson: string;
  readonly telemetry: WorkbenchTelemetry;
  readonly preferredTool: ExternalToolId;
  readonly exportStatus: string;
  readonly importStatus: string;
  readonly lastGlbReport: RoundTripReport | null;
  readonly replay: ReplayControllerState;
}

export interface WorkbenchActions {
  selectLevel(levelId: string): void;
  setMode(mode: ViewMode): void;
  setCameraPreset(preset: InspectCameraPreset): void;
  setOverlay(partial: Partial<DebugOverlays>): void;
  setPerfEnabled(enabled: boolean): void;
  setAudioMuted(muted: boolean): void;
  testAudio(): void;
  selectEntity(id: string | null): void;
  setPreferredTool(tool: ExternalToolId): void;
  downloadGlb(): Promise<void>;
  runRoundTripSelfTest(): Promise<void>;
  importFile(file: File): Promise<void>;
  startReplayRecording(): Promise<void>;
  stopReplayRecording(): void;
  loadReplayFile(file: File): Promise<void>;
  playLoadedReplay(): Promise<void>;
  stopReplayPlayback(): void;
  downloadReplay(): void;
  copyJson(): Promise<boolean>;
  copyCli(command: string): Promise<boolean>;
  closeWorkbench(): void;
}

export interface DevWorkbenchUiHandle {
  update(snapshot: WorkbenchSnapshot): void;
  dispose(): void;
}

/**
 * Replaceable UI seam for the dev workbench. Downstream projects can override `--ui-*` /
 * `--gb-*` CSS tokens on the default `@ui-sdk/web` adapter, or pass their own React+shadcn,
 * Svelte, Solid, or custom DOM implementation to `bootstrapGame(root, { devWorkbenchUi })`.
 */
export interface DevWorkbenchUiAdapter {
  readonly id: string;
  mount(
    container: HTMLElement,
    snapshot: WorkbenchSnapshot,
    actions: WorkbenchActions,
  ): DevWorkbenchUiHandle;
}

export interface GreyboxedDevController {
  open(): Promise<void>;
  close(): void;
  toggle(): Promise<void>;
  isOpen(): boolean;
}

const EDITABLE_TAGS = new Set(["input", "textarea", "select"]);

export function isEditableEventTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) {
    return false;
  }
  if (EDITABLE_TAGS.has(target.tagName.toLowerCase())) {
    return true;
  }
  return target.closest("[contenteditable=''], [contenteditable='true']") !== null;
}
