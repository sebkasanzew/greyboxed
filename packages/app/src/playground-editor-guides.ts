import { bindGlbDropZone } from "./playground-editor-bindings";
import { EXPORT_GUIDE_CONTENT } from "./playground-editor-guide-svgs-export";
import { IMPORT_GUIDE_CONTENT } from "./playground-editor-guide-svgs-import";

type ExternalToolId = "blender" | "godot" | "ue5";

const TOOL_STORAGE_KEY = "greyboxed-preferred-dcc-tool";

const TOOL_LABELS: Readonly<Record<ExternalToolId, string>> = {
  blender: "Blender 4",
  godot: "Godot 4",
  ue5: "Unreal Engine 5",
};

interface ToolGuideContent {
  readonly steps: readonly string[];
  readonly buildSvg: (doc: Document) => SVGSVGElement;
}

function isExternalToolId(value: string | null): value is ExternalToolId {
  return value === "blender" || value === "godot" || value === "ue5";
}

function readInitialTool(): ExternalToolId {
  try {
    const saved = window.localStorage.getItem(TOOL_STORAGE_KEY);
    return isExternalToolId(saved) ? saved : "blender";
  } catch {
    return "blender";
  }
}

function savePreferredTool(tool: ExternalToolId): void {
  try {
    window.localStorage.setItem(TOOL_STORAGE_KEY, tool);
  } catch {
    // Ignore storage access errors in restricted browsing contexts.
  }
}

export async function copyTextWithFeedback(
  text: string,
  button: HTMLElement,
  originalLabel: string,
): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    button.textContent = "Copied!";
  } catch {
    button.textContent = "Copy failed";
  }
  window.setTimeout(() => {
    button.textContent = originalLabel;
  }, 1400);
}

export interface GuidedDialogRefs {
  readonly exportDialog: HTMLDialogElement;
  readonly importDialog: HTMLDialogElement;
  readonly exportTabs: HTMLElement;
  readonly importTabs: HTMLElement;
  readonly exportGuideBody: HTMLElement;
  readonly importGuideBody: HTMLElement;
  readonly exportCli: HTMLElement;
  readonly importCli: HTMLElement;
  readonly exportCopyCliBtn: HTMLElement;
  readonly importCopyCliBtn: HTMLElement;
  readonly exportDownloadBtn: HTMLElement;
  readonly exportRoundTripBtn: HTMLElement;
  readonly exportStatus: HTMLElement;
  readonly importStatus: HTMLElement;
  readonly importDropzone: HTMLElement;
  readonly importFileBtn: HTMLElement;
  readonly importJsonBtn: HTMLElement;
}

function renderToolTabs(
  doc: Document,
  container: HTMLElement,
  activeTool: ExternalToolId,
  prefix: "export" | "import",
  onSelect: (tool: ExternalToolId) => void,
): void {
  container.replaceChildren();
  for (const tool of ["blender", "godot", "ue5"] as const) {
    const btn = doc.createElement("button");
    btn.type = "button";
    btn.role = "tab";
    btn.dataset["testid"] = `${prefix}-tab-${tool}`;
    btn.setAttribute("aria-selected", String(tool === activeTool));
    btn.className = tool === activeTool ? "tool-tab active" : "tool-tab";
    btn.textContent = TOOL_LABELS[tool];
    btn.addEventListener("click", () => {
      onSelect(tool);
    });
    container.append(btn);
  }
}

function renderGuideBody(doc: Document, container: HTMLElement, guide: ToolGuideContent): void {
  container.replaceChildren();
  container.append(guide.buildSvg(doc));
  const list = doc.createElement("ol");
  list.className = "guide-steps";
  for (const step of guide.steps) {
    const li = doc.createElement("li");
    li.textContent = step;
    list.append(li);
  }
  container.append(list);
}

interface GuidedDialogsController {
  openExport(levelId: string): void;
  openImport(levelId: string): void;
  closeAll(): void;
  setExportStatus(text: string): void;
  setImportStatus(text: string): void;
}

export function createGuidedDialogsController(
  doc: Document,
  refs: GuidedDialogRefs,
  actions: {
    readonly onDownloadGlb: () => void;
    readonly onRoundTrip: () => void;
    readonly onPickGlb: () => void;
    readonly onPickJson: () => void;
    readonly onDropFile: (file: File) => void;
  },
): GuidedDialogsController {
  let activeTool: ExternalToolId = readInitialTool();
  let currentLevelId = "courtyard";

  const renderAll = (): void => {
    const selectTool = (tool: ExternalToolId): void => {
      activeTool = tool;
      savePreferredTool(tool);
      renderAll();
    };
    renderToolTabs(doc, refs.exportTabs, activeTool, "export", selectTool);
    renderToolTabs(doc, refs.importTabs, activeTool, "import", selectTool);
    renderGuideBody(doc, refs.exportGuideBody, EXPORT_GUIDE_CONTENT[activeTool]);
    renderGuideBody(doc, refs.importGuideBody, IMPORT_GUIDE_CONTENT[activeTool]);

    const safeId = currentLevelId || "my-level";
    refs.exportDownloadBtn.textContent = `Download ${safeId}.glb`;
    refs.exportCli.textContent = `pnpm levels:export ${safeId} --out assets/levels/${safeId}.glb`;
    refs.importCli.textContent = `pnpm levels:compile assets/levels/${safeId}.glb --out packages/app/public/levels/${safeId}.level.json`;
  };

  refs.exportDownloadBtn.addEventListener("click", actions.onDownloadGlb);
  refs.exportRoundTripBtn.addEventListener("click", actions.onRoundTrip);
  refs.importFileBtn.addEventListener("click", actions.onPickGlb);
  refs.importJsonBtn.addEventListener("click", actions.onPickJson);
  refs.exportCopyCliBtn.addEventListener("click", () => {
    void copyTextWithFeedback(refs.exportCli.textContent ?? "", refs.exportCopyCliBtn, "Copy CLI");
  });
  refs.importCopyCliBtn.addEventListener("click", () => {
    void copyTextWithFeedback(refs.importCli.textContent ?? "", refs.importCopyCliBtn, "Copy CLI");
  });
  bindGlbDropZone(refs.importDropzone, actions.onDropFile);
  renderAll();

  return {
    openExport(levelId: string): void {
      currentLevelId = levelId;
      renderAll();
      if (!refs.exportDialog.open) refs.exportDialog.showModal();
    },
    openImport(levelId: string): void {
      currentLevelId = levelId;
      renderAll();
      if (!refs.importDialog.open) refs.importDialog.showModal();
    },
    closeAll(): void {
      if (refs.exportDialog.open) refs.exportDialog.close();
      if (refs.importDialog.open) refs.importDialog.close();
    },
    setExportStatus(text: string): void {
      refs.exportStatus.textContent = text;
    },
    setImportStatus(text: string): void {
      refs.importStatus.textContent = text;
    },
  };
}
