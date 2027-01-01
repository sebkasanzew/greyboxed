import { readEventDetail } from "../ui/scene-entity-primitive";
import type { WorkbenchActions, WorkbenchAudioStatus } from "../ui/workbench-port";
import { createActionButton, el, setElementProp } from "./ui-helpers";

interface AudioDisplay {
  readonly dotClass: string;
  readonly text: string;
  readonly switchChecked: boolean;
  readonly disabled: boolean;
  readonly live: boolean;
}

const STATIC_AUDIO_VIEW: Readonly<
  Record<"unavailable" | "blocked" | "suspended" | "running", AudioDisplay>
> = {
  unavailable: {
    dotClass: "gb-dot gb-dot-err",
    text: "Off",
    switchChecked: false,
    disabled: true,
    live: false,
  },
  blocked: {
    dotClass: "gb-dot gb-dot-err",
    text: "Blocked",
    switchChecked: true,
    disabled: false,
    live: false,
  },
  suspended: {
    dotClass: "gb-dot gb-dot-warn",
    text: "Locked",
    switchChecked: true,
    disabled: false,
    live: false,
  },
  running: { dotClass: "gb-dot", text: "On", switchChecked: true, disabled: false, live: false },
};

function resolveBaseDisplay(status: WorkbenchAudioStatus): AudioDisplay {
  if (status.state === "unavailable") return STATIC_AUDIO_VIEW.unavailable;
  if (status.state === "blocked") {
    return { ...STATIC_AUDIO_VIEW.blocked, switchChecked: !status.muted };
  }
  if (status.muted) {
    return {
      dotClass: "gb-dot gb-dot-warn",
      text: "Muted",
      switchChecked: false,
      disabled: false,
      live: false,
    };
  }
  return STATIC_AUDIO_VIEW[status.state];
}

function describeActive(base: AudioDisplay, status: WorkbenchAudioStatus): AudioDisplay {
  const live = (status.peak ?? 0) > 0.02;
  return {
    ...base,
    live,
    dotClass: live ? "gb-dot gbw-dot-live" : base.dotClass,
    text: status.testing ? "Playing L→C→R…" : base.text,
  };
}

function describeAudio(status: WorkbenchAudioStatus): AudioDisplay {
  const base = resolveBaseDisplay(status);
  return status.state === "running" && !status.muted ? describeActive(base, status) : base;
}

export function createAudioRailSection(
  doc: Document,
  initial: WorkbenchAudioStatus,
  actions: WorkbenchActions,
): { readonly element: HTMLElement; sync(status: WorkbenchAudioStatus): void } {
  const wrap = el(doc, "div", "gb-col gbw-audio-section");
  const head = el(doc, "div", "gb-row-between");
  const statusWrap = el(doc, "span", "gbw-audio-status");
  const dot = el(doc, "span", "gb-dot");
  dot.dataset["testid"] = "audio-live-dot";
  const stateLabel = el(doc, "span", "gb-mono gbw-audio-state", "", "audio-status-label");
  statusWrap.append(dot, stateLabel);
  head.append(el(doc, "span", "gb-section-label", "Audio"), statusWrap);

  const row = el(doc, "label", "gb-switch-row");
  const sw = doc.createElement("ui-switch");
  sw.className = "gb-switch";
  sw.dataset["testid"] = "toggle-audio-mute";
  sw.setAttribute("aria-label", "Audio");
  const thumb = doc.createElement("ui-switch-thumb");
  thumb.className = "gb-switch-thumb";
  sw.append(thumb);
  row.append(el(doc, "span", undefined, "Sound"), sw);

  const meterTrack = el(doc, "div", "gbw-audio-meter-track");
  const meterFill = el(doc, "div", "gbw-audio-meter-fill", undefined, "audio-meter-fill");
  meterTrack.append(meterFill);

  const testBtn = createActionButton(
    doc,
    "Test 3D Sound",
    "gb-btn gb-btn-sm gbw-audio-test-btn",
    () => actions.testAudio(),
    "btn-test-audio",
  );

  const sync = (status: WorkbenchAudioStatus): void => {
    const view = describeAudio(status);
    dot.className = view.dotClass;
    dot.dataset["live"] = view.live ? "1" : "0";
    stateLabel.textContent = view.text;
    const pct = Math.min(100, Math.round((status.peak ?? 0) * 100));
    meterFill.style.width = `${pct}%`;
    meterFill.dataset["live"] = view.live ? "1" : "0";
    setElementProp(sw, "checked", view.switchChecked);
    setElementProp(sw, "disabled", view.disabled);
  };
  sw.addEventListener("checkedchange", (event) => {
    const val = readEventDetail(event).value;
    if (typeof val === "boolean") actions.setAudioMuted(!val);
  });
  sync(initial);
  wrap.append(head, row, meterTrack, testBtn);
  return { element: wrap, sync };
}
