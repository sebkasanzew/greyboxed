import {
  formatReplayStatusText,
  PENDING_REPLAY_STORAGE_KEY,
  type ReplayControllerState,
} from "../replay-helpers";
import type { WorkbenchActions, WorkbenchSnapshot } from "../ui/workbench-port";
import { createFileInput, createRailPopoverShell } from "./popover-helpers";
import { createActionButton, el } from "./ui-helpers";

const REPLAY_GAUNTLET_ID = "replay-gauntlet";

function resolveDotClass(status: ReplayControllerState["status"]): string {
  if (status === "recording") return "gb-dot gb-dot-rec";
  if (status === "playing") return "gb-dot gb-dot-play";
  if (status === "recorded") return "gb-dot";
  return "gb-dot gb-dot-idle";
}

function resolveChipText(state: ReplayControllerState): string {
  if (state.status === "recording") return "REC";
  if (state.status === "playing") return "PLAY";
  if (state.status === "recorded") return String(state.tickCount);
  return "";
}

function updateActionButton(wrapper: HTMLElement, text: string, disabled: boolean): void {
  const button = wrapper.querySelector("button");
  if (button === null) return;
  button.textContent = text;
  button.disabled = disabled;
}

function savePendingReplay(replayJson: string | null): void {
  if (replayJson === null) return;
  try {
    window.sessionStorage.setItem(PENDING_REPLAY_STORAGE_KEY, replayJson);
  } catch {
    // Ignore restricted storage contexts.
  }
}

function syncErrorBanner(banner: HTMLElement, error: string | null): void {
  const errorText = error ?? "";
  banner.hidden = errorText.length === 0;
  banner.textContent = errorText;
}

function syncReplayStateControls(
  state: ReplayControllerState,
  controls: {
    readonly recordBtn: HTMLElement;
    readonly playBtn: HTMLElement;
    readonly downloadBtn: HTMLElement;
    readonly errorBanner: HTMLElement;
  },
): void {
  syncErrorBanner(controls.errorBanner, state.error);
  const isRecording = state.status === "recording";
  const noReplay = state.replayJson === null;
  updateActionButton(controls.recordBtn, isRecording ? "Stop Recording" : "Start Recording", false);
  updateActionButton(
    controls.playBtn,
    state.status === "playing" ? "Stop Playback" : "Play Replay",
    isRecording || noReplay,
  );
  updateActionButton(controls.downloadBtn, "Download .replay.json", noReplay);
}

export function createReplayPopover(
  doc: Document,
  initial: WorkbenchSnapshot,
  actions: WorkbenchActions,
): {
  readonly element: HTMLElement;
  sync(snapshot: WorkbenchSnapshot): void;
} {
  const shell = createRailPopoverShell(doc, {
    label: "Replay",
    buttonTestId: "btn-replay-popover",
    contentTestId: "replay-popover-content",
    initialDotClass: "gb-dot gb-dot-idle",
  });
  const head = el(doc, "div", "gb-row-between");
  const levelChip = el(doc, "span", "gb-muted gb-mono", initial.replay.levelId);
  head.append(el(doc, "span", "gb-section-label", "Replay"), levelChip);

  const statusReadout = el(
    doc,
    "div",
    "gb-mono gbw-replay-status",
    formatReplayStatusText(initial.replay),
    "replay-status-readout",
  );
  const errorBanner = el(doc, "div", "gbw-schema-error", undefined, "replay-error-detail");
  errorBanner.hidden = true;

  let currentReplay = initial.replay;
  const recordBtn = createActionButton(
    doc,
    "Start Recording",
    "gb-btn gb-btn-primary",
    () => {
      if (currentReplay.status === "recording") actions.stopReplayRecording();
      else void actions.startReplayRecording();
    },
    "btn-replay-record",
  );
  const playBtn = createActionButton(
    doc,
    "Play Replay",
    "gb-btn",
    () => {
      if (currentReplay.status === "playing") actions.stopReplayPlayback();
      else void actions.playLoadedReplay();
    },
    "btn-replay-play",
  );
  const downloadBtn = createActionButton(
    doc,
    "Download .replay.json",
    "gb-btn gb-btn-sm",
    () => actions.downloadReplay(),
    "btn-replay-download",
  );
  const fileInput = createFileInput(doc, ".json,.replay.json", "input-import-replay", (file) => {
    void actions.loadReplayFile(file);
  });
  const loadBtn = createActionButton(
    doc,
    "Load .replay.json…",
    "gb-btn gb-btn-sm",
    () => fileInput.click(),
    "btn-replay-load",
  );
  const ghostLink = el(
    doc,
    "a",
    "gb-btn gb-btn-sm gbw-replay-link",
    "Open in Ghost Diff",
    "link-replay-ghost-diff",
  );
  ghostLink.href = "/examples/replay-inspector.html";
  ghostLink.addEventListener("click", () => savePendingReplay(currentReplay.replayJson));

  const gauntletWrap = el(doc, "div", "gbw-replay-gauntlet");
  gauntletWrap.append(
    el(doc, "div", "gb-muted", "Try moving platform, triggers & props:"),
    createActionButton(
      doc,
      "Load Replay Gauntlet",
      "gb-btn gb-btn-sm",
      () => actions.selectLevel(REPLAY_GAUNTLET_ID),
      "btn-replay-gauntlet",
    ),
  );

  const primaryRow = el(doc, "div", "gbw-replay-actions");
  primaryRow.append(recordBtn, playBtn);
  const ioRow = el(doc, "div", "gb-row-wrap");
  ioRow.append(downloadBtn, loadBtn);
  shell.body.append(
    head,
    statusReadout,
    errorBanner,
    primaryRow,
    ioRow,
    ghostLink,
    gauntletWrap,
    fileInput,
  );

  const controls = { recordBtn, playBtn, downloadBtn, errorBanner };
  const sync = (snapshot: WorkbenchSnapshot): void => {
    const state = snapshot.replay;
    currentReplay = state;
    const chip = resolveChipText(state);
    shell.dot.className = resolveDotClass(state.status);
    shell.chip.hidden = chip.length === 0;
    shell.chip.textContent = chip;
    levelChip.textContent = state.levelId;
    const statusText = formatReplayStatusText(state);
    statusReadout.textContent = statusText;
    shell.button.setAttribute("aria-label", `Replay: ${statusText}`);
    syncReplayStateControls(state, controls);
    gauntletWrap.hidden = !snapshot.levels.some((entry) => entry.id === REPLAY_GAUNTLET_ID);
  };
  sync(initial);
  return { element: shell.element, sync };
}
