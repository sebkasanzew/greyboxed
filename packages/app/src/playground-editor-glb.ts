import type { LevelConfig } from "@greyboxed/contracts";
import {
  compileLevelFromGlbBytes,
  exportLevelToGlbBytes,
  inspectLevelRoundTrip,
  type RoundTripReport,
} from "./level-gltf/browser-io";
import {
  type EditorDocumentState,
  evaluateDraft,
  levelToDraft,
  parseUploadedLevelJson,
} from "./playground-editor-state";

interface GlbTransferResult {
  readonly state: EditorDocumentState;
  readonly status: string;
  readonly report: RoundTripReport | null;
}

function triggerGlbDownload(bytes: Uint8Array, filename: string): void {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy], { type: "model/gltf-binary" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1000);
}

async function exportStateToGlb(level: LevelConfig): Promise<string> {
  const bytes = await exportLevelToGlbBytes(level);
  const filename = `${level.id || "level"}.glb`;
  triggerGlbDownload(bytes, filename);
  return `Exported ${filename} (${bytes.byteLength} bytes).`;
}

function formatImportSummary(
  compiled: Awaited<ReturnType<typeof compileLevelFromGlbBytes>>,
): string {
  const { level: lvl, warnings, artDocument } = compiled;
  const warnSuffix = warnings.length > 0 ? ` (${warnings.length} warning(s))` : "";
  const artSuffix = artDocument !== undefined ? " + art mesh detected" : "";
  return `Imported "${lvl.id}": ${lvl.staticObjects.length}S / ${lvl.triggerVolumes.length}T / ${lvl.kinematicPlatforms.length}P / ${lvl.props.length}D${warnSuffix}${artSuffix}.`;
}

async function importGlbFileIntoState(
  state: EditorDocumentState,
  file: File,
): Promise<GlbTransferResult> {
  try {
    const compiled = await compileLevelFromGlbBytes(new Uint8Array(await file.arrayBuffer()));
    return {
      state: evaluateDraft(levelToDraft(compiled.level), null, `glb:${file.name}`),
      status: formatImportSummary(compiled),
      report: null,
    };
  } catch (error: unknown) {
    return {
      state,
      status: `GLB import error: ${error instanceof Error ? error.message : String(error)}`,
      report: null,
    };
  }
}

export function createGlbActionHandlers(ctx: {
  readonly getState: () => EditorDocumentState;
  readonly setState: (next: EditorDocumentState) => void;
  readonly setReport: (report: RoundTripReport) => void;
  readonly setStatus: (text: string) => void;
  readonly syncUi: (syncScene: boolean) => void;
  readonly publish: () => void;
}): {
  readonly exportGlb: () => Promise<void>;
  readonly importGlb: (file: File) => Promise<void>;
  readonly importJsonFile: (file: File) => Promise<void>;
  readonly roundTrip: () => Promise<void>;
} {
  return {
    exportGlb: async () => {
      const parsed = ctx.getState().parsed;
      if (parsed === null) {
        ctx.setStatus("Schema invalid: cannot export .glb.");
        return;
      }
      ctx.setStatus(await exportStateToGlb(parsed));
    },
    importGlb: async (file) => {
      const result = await importGlbFileIntoState(ctx.getState(), file);
      ctx.setState(result.state);
      ctx.setStatus(result.status);
      ctx.syncUi(true);
    },
    importJsonFile: async (file) => {
      const text = await file.text();
      const result = parseUploadedLevelJson(text, file.name);
      if (result.state === null) {
        ctx.setStatus(result.error ?? "Failed to parse .level.json.");
        return;
      }
      ctx.setState(result.state);
      ctx.setStatus(`Loaded ${file.name} (${result.state.draft.id}).`);
      ctx.syncUi(true);
    },
    roundTrip: async () => {
      const parsed = ctx.getState().parsed;
      if (parsed === null) {
        ctx.setStatus("Schema invalid: cannot self-test .glb.");
        return;
      }
      const report = await inspectLevelRoundTrip(parsed);
      ctx.setReport(report);
      ctx.setStatus(
        report.lossless
          ? `LOSSLESS OK: ${report.byteLength} bytes, ${report.nodeCount} nodes, ${report.warningCount} warnings.`
          : `DIFF (${report.diffs.length}): ${report.diffs[0] ?? "unknown"}`,
      );
      ctx.publish();
    },
  };
}
