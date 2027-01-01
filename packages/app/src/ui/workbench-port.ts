import type { DebugOverlays, InspectCameraPreset, ViewMode } from "@greyboxed/render-three";
import type { RoundTripReport } from "../level-gltf/browser-io";
import type { SpatialLintFinding } from "../level-spatial-lint";
import type { InspectedEntityKind } from "../playground-editor-state";

export type WorkbenchVariantId = "A" | "B" | "C" | "D";

export const WORKBENCH_VARIANTS: readonly WorkbenchVariantId[] = ["A", "B", "C", "D"];

export const VARIANT_LABELS: Readonly<Record<WorkbenchVariantId, string>> = {
  A: "Glass Pill",
  B: "Command Rail",
  C: "Corner Islands",
  D: "Hybrid",
};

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

export interface WorkbenchTelemetry {
  readonly tick: number;
  readonly posText: string;
  readonly speedText: string;
  readonly groundedText: string;
  readonly eventText: string;
  readonly backend: string;
  readonly runtime: string;
}

export interface WorkbenchSnapshot {
  readonly variant: WorkbenchVariantId;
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
  readonly exportedJson: string;
  readonly telemetry: WorkbenchTelemetry;
  readonly preferredTool: ExternalToolId;
  readonly exportStatus: string;
  readonly importStatus: string;
  readonly lastGlbReport: RoundTripReport | null;
}

export interface WorkbenchActions {
  setVariant(variant: WorkbenchVariantId): void;
  cycleVariant(delta: 1 | -1): void;
  selectLevel(levelId: string): void;
  setMode(mode: ViewMode): void;
  setCameraPreset(preset: InspectCameraPreset): void;
  setOverlay(partial: Partial<DebugOverlays>): void;
  selectEntity(id: string | null): void;
  setPreferredTool(tool: ExternalToolId): void;
  downloadGlb(): Promise<void>;
  runRoundTripSelfTest(): Promise<void>;
  importFile(file: File): Promise<void>;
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
  open(variant?: WorkbenchVariantId): Promise<void>;
  close(): void;
  toggle(): Promise<void>;
  setVariant(variant: WorkbenchVariantId): void;
  isOpen(): boolean;
  getVariant(): WorkbenchVariantId;
}

export function isWorkbenchVariantId(
  value: string | null | undefined,
): value is WorkbenchVariantId {
  return value === "A" || value === "B" || value === "C" || value === "D";
}

export function stepWorkbenchVariant(
  current: WorkbenchVariantId,
  delta: 1 | -1,
): WorkbenchVariantId {
  const index = WORKBENCH_VARIANTS.indexOf(current);
  const nextIndex = (index + delta + WORKBENCH_VARIANTS.length) % WORKBENCH_VARIANTS.length;
  return WORKBENCH_VARIANTS[nextIndex] ?? "D";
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
