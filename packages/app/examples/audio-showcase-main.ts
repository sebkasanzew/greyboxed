import { vec3Meters } from "@greyboxed/contracts";
import type { SpatialCueName } from "../src/audio/procedural-voices";
import { WebAudioView } from "../src/audio/web-audio-view";

const CUE_BUTTONS: readonly (readonly [SpatialCueName, string, number, number])[] = [
  ["jump", "Jump", 0, -2],
  ["land", "Land", 0, -1],
  ["collide", "Collide", -2.5, -3],
  ["trigger", "Trigger", 2.5, -3],
  ["pickup", "Pickup", 3.5, -2],
  ["respawn", "Respawn", 0, -3],
  ["beacon", "Beacon", -4.5, -2],
  ["reset", "Reset", 0, 0],
];

function req<T extends HTMLElement>(id: string, ctor: new () => T): T {
  const node = document.getElementById(id);
  if (!(node instanceof ctor)) throw new Error(`Missing or invalid element #${id}`);
  return node;
}

const stateDot = req("state-dot", HTMLElement);
const stateText = req("state-text", HTMLElement);
const btnUnlock = req("btn-unlock", HTMLButtonElement);
const btnMute = req("btn-mute", HTMLButtonElement);
const sliderVolume = req("slider-volume", HTMLInputElement);
const btnSweep = req("btn-sweep", HTMLButtonElement);
const btnLeft = req("btn-left", HTMLButtonElement);
const btnCenter = req("btn-center", HTMLButtonElement);
const btnRight = req("btn-right", HTMLButtonElement);
const btnOrbit = req("btn-orbit", HTMLButtonElement);
const sourceDot = req("source-dot", HTMLElement);
const cueGrid = req("cue-grid", HTMLElement);
const cueLog = req("cue-log", HTMLElement);
const meterLeft = req("meter-left", HTMLElement);
const meterRight = req("meter-right", HTMLElement);
const meterLeftPct = req("meter-left-pct", HTMLElement);
const meterRightPct = req("meter-right-pct", HTMLElement);

const setLog = (text: string, isErr = false): void => {
  cueLog.textContent = text;
  cueLog.dataset["kind"] = isErr ? "err" : "ok";
};

const flashButton = (btn: HTMLButtonElement): void => {
  btn.classList.add("flash");
  window.setTimeout(() => btn.classList.remove("flash"), 260);
};

const syncStatus = (): void => {
  const state = audio.audioState;
  stateDot.dataset["state"] = state;
  stateText.textContent = audio.muted && state === "running" ? "muted" : state;
  btnMute.textContent = audio.muted ? "Unmute" : "Mute";
  btnMute.classList.toggle("active", audio.muted);
};

const audio = new WebAudioView({
  host: window,
  target: window,
  onStateChange: syncStatus,
});
sliderVolume.value = String(audio.volume);
syncStatus();

let meterRaf = 0;
let peakLeftHold = 0;
let peakRightHold = 0;

const updateMeters = (): void => {
  const level = audio.getOutputLevel();
  peakLeftHold = Math.max(level.leftPeak, peakLeftHold * 0.88);
  peakRightHold = Math.max(level.rightPeak, peakRightHold * 0.88);
  const leftPct = Math.min(100, Math.round(peakLeftHold * 100));
  const rightPct = Math.min(100, Math.round(peakRightHold * 100));
  meterLeft.style.width = `${leftPct}%`;
  meterRight.style.width = `${rightPct}%`;
  meterLeft.dataset["peak"] = level.leftPeak.toFixed(3);
  meterRight.dataset["peak"] = level.rightPeak.toFixed(3);
  meterLeftPct.textContent = `${leftPct}%`;
  meterRightPct.textContent = `${rightPct}%`;
  meterRaf = window.requestAnimationFrame(updateMeters);
};
meterRaf = window.requestAnimationFrame(updateMeters);

const showSource = (x: number, z: number): void => {
  sourceDot.style.left = `${Math.min(92, Math.max(8, 50 + (x / 7) * 40))}%`;
  sourceDot.style.top = `${Math.min(88, Math.max(14, 56 + (z / 6) * 34))}%`;
};

const playAt = async (
  btn: HTMLButtonElement,
  label: string,
  cue: SpatialCueName,
  x: number,
  z: number,
  rate = 1,
): Promise<void> => {
  flashButton(btn);
  if (audio.muted) audio.setMuted(false);
  showSource(x, z);
  const played = await audio.playSpatialCue(
    cue,
    cue === "reset" ? undefined : vec3Meters(x, 1.5, z),
    {
      playbackRate: rate,
    },
  );
  syncStatus();
  if (!played) {
    setLog(`Audio ${audio.audioState} — could not play ${label}.`, true);
    return;
  }
  setLog(`Played ${label} at (${x.toFixed(1)}, 1.5, ${z.toFixed(1)}) m`);
};

btnUnlock.addEventListener("click", () => {
  flashButton(btnUnlock);
  void audio.unlock().then((state) => {
    setLog(`AudioContext state: ${state}`, state === "blocked" || state === "unavailable");
    syncStatus();
  });
});

btnMute.addEventListener("click", () => {
  flashButton(btnMute);
  audio.setMuted(!audio.muted);
  setLog(audio.muted ? "Audio muted." : "Audio unmuted.");
  syncStatus();
});

sliderVolume.addEventListener("input", () => {
  audio.setVolume(Number.parseFloat(sliderVolume.value));
});

btnSweep.addEventListener("click", () => {
  flashButton(btnSweep);
  if (audio.muted) audio.setMuted(false);
  void audio.playTestSpatialSweep().then((played) => {
    syncStatus();
    if (!played) {
      setLog(`Audio ${audio.audioState} — sweep blocked by browser.`, true);
      return;
    }
    showSource(-6, -1.5);
    window.setTimeout(() => showSource(0, -4), 240);
    window.setTimeout(() => showSource(6, -1.5), 480);
    setLog("Playing HRTF sweep: Left → Center → Right");
  });
});

btnLeft.addEventListener(
  "click",
  () => void playAt(btnLeft, "Left Beacon", "beacon", -6, -1.5, 0.89),
);
btnCenter.addEventListener(
  "click",
  () => void playAt(btnCenter, "Center Beacon", "beacon", 0, -4, 1.12),
);
btnRight.addEventListener(
  "click",
  () => void playAt(btnRight, "Right Beacon", "beacon", 6, -1.5, 1.33),
);

let orbitRaf = 0;
let orbiting = false;
let orbitStart = 0;
let nextPulseMs = 0;

const stopOrbit = (): void => {
  orbiting = false;
  window.cancelAnimationFrame(orbitRaf);
  btnOrbit.classList.remove("active");
  btnOrbit.textContent = "Orbiting Beacon";
};

const stepOrbit = (nowMs: number): void => {
  if (!orbiting) return;
  const angle = ((nowMs - orbitStart) / 1000) * 1.4;
  const x = Math.sin(angle) * 5.5;
  const z = -Math.cos(angle) * 4.0;
  showSource(x, z);
  if (nowMs >= nextPulseMs) {
    nextPulseMs = nowMs + 420;
    void audio.playSpatialCue("beacon", vec3Meters(x, 1.5, z), { volumeScale: 0.75 });
  }
  orbitRaf = window.requestAnimationFrame(stepOrbit);
};

btnOrbit.addEventListener("click", () => {
  if (orbiting) {
    stopOrbit();
    setLog("Orbiting beacon stopped.");
    return;
  }
  if (audio.muted) audio.setMuted(false);
  void audio.unlock().then((state) => {
    syncStatus();
    if (state !== "running") {
      setLog(`Audio ${state} — could not start orbit.`, true);
      return;
    }
    orbiting = true;
    orbitStart = performance.now();
    nextPulseMs = orbitStart;
    btnOrbit.classList.add("active");
    btnOrbit.textContent = "Stop Orbit";
    setLog("Orbiting HRTF beacon active.");
    orbitRaf = window.requestAnimationFrame(stepOrbit);
  });
});

for (const [cue, label, x, z] of CUE_BUTTONS) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.textContent = label;
  btn.dataset["testid"] = `btn-cue-${cue}`;
  btn.addEventListener("click", () => void playAt(btn, label, cue, x, z));
  cueGrid.append(btn);
}

window.addEventListener("beforeunload", () => {
  window.cancelAnimationFrame(meterRaf);
  stopOrbit();
  audio.dispose();
});
