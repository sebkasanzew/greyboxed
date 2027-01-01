import type { WorkbenchActions, WorkbenchSnapshot } from "../ui/workbench-port";
import {
  buildDccTabs,
  buildPrefixTable,
  createModalShell,
  type GlbModalKind,
} from "./dcc-guide-tabs";
import { createActionButton, el, setElementProp } from "./ui-helpers";

interface GlbModalsHandle {
  readonly element: HTMLElement;
  openExport(): void;
  openImport(): void;
  closeAll(): void;
  sync(snapshot: WorkbenchSnapshot): void;
}

function isImportedFileSource(sourceLabel: string, previous: string): boolean {
  if (sourceLabel === previous) return false;
  return sourceLabel.startsWith("glb:") || sourceLabel.startsWith("json:");
}

function createFileInput(
  doc: Document,
  accept: string,
  testId: string,
  onFile: (file: File) => void,
): HTMLInputElement {
  const input = el(doc, "input", undefined, undefined, testId);
  input.type = "file";
  input.accept = accept;
  input.hidden = true;
  input.addEventListener("change", () => {
    const file = input.files?.[0];
    if (file !== undefined) onFile(file);
    input.value = "";
  });
  return input;
}

export function createGlbModals(
  doc: Document,
  kind: GlbModalKind,
  initial: WorkbenchSnapshot,
  actions: WorkbenchActions,
): GlbModalsHandle {
  const wrapper = el(doc, "div");
  const onFile = (file: File): void => {
    void actions.importFile(file);
  };
  const glbInput = createFileInput(doc, ".glb", "input-import-glb", onFile);
  const jsonInput = createFileInput(doc, ".json,.level.json", "input-import-json", onFile);

  const exp = createModalShell(
    doc,
    kind,
    "dialog-export-glb",
    "Export .glb — External 3D Authoring",
    "Color-coded meshes with gb_* custom properties.",
    "btn-close-export",
  );
  const downloadBtn = el(
    doc,
    "button",
    "gb-btn gb-btn-primary",
    `Download ${initial.levelId}.glb`,
    "btn-download-glb",
  );
  downloadBtn.type = "button";
  downloadBtn.addEventListener("click", () => {
    void actions.downloadGlb();
  });
  const expStatus = el(doc, "div", "gb-muted", initial.exportStatus, "export-dialog-status");
  const expCli = el(doc, "code", undefined, "", "export-cli-cmd");
  const expCliRow = el(doc, "div", "gb-cli-row");
  expCliRow.append(
    expCli,
    createActionButton(doc, "Copy CLI", "gb-btn gb-btn-sm", () => {
      void actions.copyCli(expCli.textContent ?? "");
    }),
  );
  const expTabs = buildDccTabs(doc, "export", initial.preferredTool, (t) => {
    actions.setPreferredTool(t);
  });
  const expActions = el(doc, "div", "gb-row-wrap");
  expActions.append(
    downloadBtn,
    createActionButton(
      doc,
      "Run Round-Trip Self-Test",
      "gb-btn",
      () => {
        void actions.runRoundTripSelfTest();
      },
      "btn-roundtrip-glb",
    ),
  );
  exp.body.append(expActions, expStatus, expCliRow, expTabs.element);

  const imp = createModalShell(
    doc,
    kind,
    "dialog-import-glb",
    "Import .glb — Export Settings Checklist",
    "Drag a .glb onto the viewport anytime to hot-reload.",
    "btn-close-import",
  );
  const dropzone = el(doc, "div", "gb-dropzone", undefined, "import-dropzone");
  const impStatus = el(doc, "div", "gb-muted", initial.importStatus, "import-dialog-status");
  const impBtns = el(doc, "div", "gb-row-wrap");
  impBtns.append(
    createActionButton(
      doc,
      "Choose .glb File",
      "gb-btn gb-btn-primary",
      () => {
        glbInput.click();
      },
      "btn-choose-glb",
    ),
    createActionButton(
      doc,
      "Load .level.json…",
      "gb-btn",
      () => {
        jsonInput.click();
      },
      "btn-choose-json",
    ),
  );
  dropzone.append(
    el(doc, "div", undefined, "Drop exported .glb or .level.json here"),
    impBtns,
    impStatus,
  );
  dropzone.addEventListener("dragover", (e) => {
    e.preventDefault();
    dropzone.classList.add("drag-over");
  });
  dropzone.addEventListener("dragleave", () => {
    dropzone.classList.remove("drag-over");
  });
  dropzone.addEventListener("drop", (e) => {
    e.preventDefault();
    dropzone.classList.remove("drag-over");
    const file = e.dataTransfer?.files[0];
    if (file !== undefined) onFile(file);
  });
  const impCli = el(doc, "code", undefined, "", "import-cli-cmd");
  const impCliRow = el(doc, "div", "gb-cli-row");
  impCliRow.append(
    impCli,
    createActionButton(doc, "Copy CLI", "gb-btn gb-btn-sm", () => {
      void actions.copyCli(impCli.textContent ?? "");
    }),
  );
  const impTabs = buildDccTabs(doc, "import", initial.preferredTool, (t) => {
    actions.setPreferredTool(t);
  });
  imp.body.append(dropzone, impCliRow, impTabs.element, buildPrefixTable(doc));

  wrapper.append(glbInput, jsonInput, exp.root, imp.root);

  let lastSource = initial.sourceLabel;
  const sync = (snapshot: WorkbenchSnapshot): void => {
    const safeId = snapshot.levelId || "my-level";
    downloadBtn.textContent = `Download ${safeId}.glb`;
    expCli.textContent = `pnpm levels:export ${safeId} --out assets/levels/${safeId}.glb`;
    impCli.textContent = `pnpm levels:compile assets/levels/${safeId}.glb --out packages/app/public/levels/${safeId}.level.json`;
    expStatus.textContent = snapshot.exportStatus;
    impStatus.textContent = snapshot.importStatus;
    expTabs.sync(snapshot.preferredTool);
    impTabs.sync(snapshot.preferredTool);
    if (isImportedFileSource(snapshot.sourceLabel, lastSource)) {
      setElementProp(exp.root, "open", false);
      setElementProp(imp.root, "open", false);
    }
    lastSource = snapshot.sourceLabel;
  };
  sync(initial);

  return {
    element: wrapper,
    openExport(): void {
      setElementProp(exp.root, "open", true);
    },
    openImport(): void {
      setElementProp(imp.root, "open", true);
    },
    closeAll(): void {
      setElementProp(exp.root, "open", false);
      setElementProp(imp.root, "open", false);
    },
    sync,
  };
}
