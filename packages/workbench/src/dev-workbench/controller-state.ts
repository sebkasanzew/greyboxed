import { type RenderFrame, selectPrimaryPlayer } from "@greyboxed/contracts";
import type { DebugOverlays, ViewMode } from "@greyboxed/render-three";
import {
  classifyDroppedJson,
  downloadJsonText,
  type LevelCatalogEntry,
  type ReplayControllerPort,
  type ReplayControllerState,
} from "@greyboxed/runtime";
import type { RoundTripReport } from "../level-gltf/browser-io";
import type { SpatialLintFinding } from "../level-spatial-lint";
import { resolveInspectedEntity } from "../playground-editor-inspect";
import { collectOutlinerEntries, type EditorDocumentState } from "../playground-editor-state";
import type { ExternalToolId, WorkbenchAudioStatus, WorkbenchSnapshot } from "../workbench-port";
import { buildLevelStats, formatTelemetry } from "./controller-helpers";

interface EditorSpikeState {
  readonly mode: ViewMode;
  readonly levelId: string;
  readonly selectedId: string | null;
  readonly objectCount: number;
  readonly propCount: number;
  readonly triggerCount: number;
  readonly platformCount: number;
  readonly schemaValid: boolean;
  readonly lintFindings: readonly SpatialLintFinding[];
  readonly playtestTick: number;
  readonly playerPosition: { readonly x: number; readonly y: number; readonly z: number } | null;
  readonly exportedJson: string;
  readonly lastGlbReport: RoundTripReport | null;
}

declare global {
  interface Window {
    __EDITOR_SPIKE_STATE__?: EditorSpikeState;
  }
}

export function buildWorkbenchSnapshot(input: {
  readonly mode: ViewMode;
  readonly state: EditorDocumentState;
  readonly levels: readonly LevelCatalogEntry[];
  readonly statusMessage: string;
  readonly overlays: DebugOverlays;
  readonly perfEnabled: boolean;
  readonly audio: WorkbenchAudioStatus;
  readonly latestFrame: RenderFrame | null;
  readonly lastEventText: string;
  readonly activeInput: string;
  readonly backend: string;
  readonly runtime: string;
  readonly preferredTool: ExternalToolId;
  readonly exportStatus: string;
  readonly importStatus: string;
  readonly lastGlbReport: RoundTripReport | null;
  readonly replay: ReplayControllerState;
}): WorkbenchSnapshot {
  return {
    mode: input.mode,
    levelId: input.state.draft.id,
    levels: input.levels.map((l) => ({ id: l.id, label: l.label, detail: l.detail })),
    sourceLabel: input.state.sourceLabel,
    statusMessage: input.statusMessage,
    schemaValid: input.state.schemaValid,
    schemaError: input.state.schemaError,
    lintFindings: input.state.lintFindings,
    stats: buildLevelStats(input.state.draft),
    outliner: collectOutlinerEntries(input.state),
    selectedId: input.state.selectedId,
    selectedEntity: resolveInspectedEntity(input.state),
    overlays: input.overlays,
    perfEnabled: input.perfEnabled,
    audio: input.audio,
    exportedJson: input.state.exportedJson,
    telemetry: formatTelemetry(
      input.latestFrame,
      input.lastEventText,
      input.backend,
      input.runtime,
      input.activeInput,
    ),
    preferredTool: input.preferredTool,
    exportStatus: input.exportStatus,
    importStatus: input.importStatus,
    lastGlbReport: input.lastGlbReport,
    replay: input.replay,
  };
}

function lenOf(list: readonly unknown[] | undefined): number {
  return list?.length ?? 0;
}

function readPlayerPosition(
  latestFrame: RenderFrame | null,
): { readonly x: number; readonly y: number; readonly z: number } | null {
  if (latestFrame === null) return null;
  const player = selectPrimaryPlayer(latestFrame.entities);
  return player === undefined ? null : { ...player.position };
}

export function publishSpikeState(
  state: EditorDocumentState,
  mode: ViewMode,
  latestFrame: RenderFrame | null,
  lastGlbReport: RoundTripReport | null,
): void {
  const { staticObjects, props, triggerVolumes, kinematicPlatforms } = state.draft;
  window["__EDITOR_SPIKE_STATE__"] = {
    mode,
    levelId: state.draft.id,
    selectedId: state.selectedId,
    objectCount: staticObjects.length,
    propCount: props.length,
    triggerCount: lenOf(triggerVolumes),
    platformCount: lenOf(kinematicPlatforms),
    schemaValid: state.schemaValid,
    lintFindings: state.lintFindings,
    playtestTick: latestFrame?.tick ?? 0,
    playerPosition: readPlayerPosition(latestFrame),
    exportedJson: state.exportedJson,
    lastGlbReport,
  };
}

export async function loadReplayFileIntoPort(
  replay: ReplayControllerPort,
  file: File,
): Promise<void> {
  let rawJson: unknown = "";
  try {
    rawJson = JSON.parse(await file.text());
  } catch (err: unknown) {
    rawJson = err instanceof Error ? err.message : String(err);
  }
  await replay.loadReplay(rawJson);
}

export async function routeImportedFile(
  file: File,
  replay: ReplayControllerPort,
  importLevelJson: (file: File) => Promise<void>,
  importGlb: (file: File) => Promise<void>,
): Promise<void> {
  if (!file.name.toLowerCase().endsWith(".json")) {
    await importGlb(file);
    return;
  }
  const text = await file.text();
  if (classifyDroppedJson(file.name, text) === "replay") {
    await loadReplayFileIntoPort(replay, file);
    return;
  }
  await importLevelJson(file);
}

export function downloadActiveReplay(replay: ReplayControllerPort): void {
  const state = replay.getReplayState();
  if (state.replayJson === null) return;
  downloadJsonText(state.replayJson, `${state.levelId || "run"}.replay.json`);
}
