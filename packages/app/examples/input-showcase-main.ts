import { type PlayerIntent, tick } from "@greyboxed/contracts";
import { CompositeInputSource } from "../src/composite-input";
import { GamepadInputSource } from "../src/gamepad-input";
import { KeyboardInputSource } from "../src/keyboard-input";
import { LookOrientationState } from "../src/look-orientation";
import { TouchInputSource } from "../src/touch-input";

const DISPLAY_KEYS: readonly (readonly [string, string])[] = [
  ["KeyW", "W"],
  ["KeyA", "A"],
  ["KeyS", "S"],
  ["KeyD", "D"],
  ["KeyQ", "Q"],
  ["KeyE", "E"],
  ["ArrowUp", "↑"],
  ["ArrowLeft", "←"],
  ["ArrowDown", "↓"],
  ["ArrowRight", "→"],
  ["Space", "Space"],
  ["KeyF", "F"],
  ["KeyR", "R"],
];

function mustEl(id: string): HTMLElement {
  const el = document.getElementById(id);
  if (el === null) throw new Error(`Missing element #${id}`);
  return el;
}

function mustSelector(selector: string): HTMLElement {
  const el = document.querySelector<HTMLElement>(selector);
  if (el === null) throw new Error(`Missing element ${selector}`);
  return el;
}

function setDot(el: HTMLElement, x: number, y: number, radiusPx: number): void {
  el.style.transform = `translate(calc(-50% + ${(x * radiusPx).toFixed(1)}px), calc(-50% + ${(y * radiusPx).toFixed(1)}px))`;
}

function setFlag(el: HTMLElement, active: boolean): void {
  el.dataset["active"] = String(active);
}

function formatPadMeta(pad: ReturnType<GamepadInputSource["getDebugSnapshot"]>): string {
  if (!pad.connected) return "Press any button on a connected controller.";
  const mapping = pad.mapping || "non-standard";
  return `${pad.id} (mapping: ${mapping}, dz: ${pad.deadzone})`;
}

function buildKeyCaps(keygrid: HTMLElement): Map<string, HTMLElement> {
  const keyEls = new Map<string, HTMLElement>();
  for (const [code, label] of DISPLAY_KEYS) {
    const cap = document.createElement("span");
    cap.className = "sc-key";
    cap.textContent = label;
    cap.dataset["code"] = code;
    keyEls.set(code, cap);
    keygrid.append(cap);
  }
  return keyEls;
}

interface ShowcaseDom {
  readonly activePill: HTMLElement;
  readonly activeText: HTMLElement;
  readonly tickEl: HTMLElement;
  readonly moveDot: HTMLElement;
  readonly moveReadout: HTMLElement;
  readonly yawNeedle: HTMLElement;
  readonly lookReadout: HTMLElement;
  readonly flagJump: HTMLElement;
  readonly flagInteract: HTMLElement;
  readonly flagReset: HTMLElement;
  readonly padStatus: HTMLElement;
  readonly padMeta: HTMLElement;
  readonly padLRaw: HTMLElement;
  readonly padLOut: HTMLElement;
  readonly padLTxt: HTMLElement;
  readonly padRRaw: HTMLElement;
  readonly padROut: HTMLElement;
  readonly padRTxt: HTMLElement;
  readonly padJump: HTMLElement;
  readonly padInteract: HTMLElement;
  readonly padReset: HTMLElement;
  readonly touchMeta: HTMLElement;
  readonly keyEls: Map<string, HTMLElement>;
}

function queryShowcaseDom(): ShowcaseDom {
  return {
    activePill: mustSelector('[data-testid="showcase-active-source"]'),
    activeText: mustEl("sc-active-source"),
    tickEl: mustEl("sc-tick"),
    moveDot: mustEl("sc-move-dot"),
    moveReadout: mustEl("sc-move-readout"),
    yawNeedle: mustEl("sc-yaw-needle"),
    lookReadout: mustEl("sc-look-readout"),
    flagJump: mustEl("sc-flag-jump"),
    flagInteract: mustEl("sc-flag-interact"),
    flagReset: mustEl("sc-flag-reset"),
    padStatus: mustEl("sc-pad-status"),
    padMeta: mustEl("sc-pad-meta"),
    padLRaw: mustEl("sc-pad-l-raw"),
    padLOut: mustEl("sc-pad-l-out"),
    padLTxt: mustEl("sc-pad-l-txt"),
    padRRaw: mustEl("sc-pad-r-raw"),
    padROut: mustEl("sc-pad-r-out"),
    padRTxt: mustEl("sc-pad-r-txt"),
    padJump: mustEl("sc-pad-jump"),
    padInteract: mustEl("sc-pad-interact"),
    padReset: mustEl("sc-pad-reset"),
    touchMeta: mustEl("sc-touch-meta"),
    keyEls: buildKeyCaps(mustEl("sc-keygrid")),
  };
}

function renderComposite(
  dom: ShowcaseDom,
  intent: PlayerIntent,
  active: string,
  frameNum: number,
  holds: { interact: number; reset: number },
): void {
  dom.activePill.dataset["source"] = active;
  dom.activeText.textContent = active;
  dom.tickEl.textContent = `tick ${frameNum}`;

  const mag = Math.hypot(intent.moveX, intent.moveZ);
  setDot(dom.moveDot, intent.moveX, intent.moveZ, 44);
  dom.moveReadout.textContent = `move ${intent.moveX.toFixed(2)}, ${intent.moveZ.toFixed(2)} (|${mag.toFixed(2)}|)`;

  const yawDeg = (intent.lookYaw * 180) / Math.PI;
  const pitchDeg = (intent.lookPitch * 180) / Math.PI;
  dom.yawNeedle.style.transform = `translateX(-50%) rotate(${(0 - intent.lookYaw).toFixed(3)}rad)`;
  dom.lookReadout.textContent = `yaw ${yawDeg.toFixed(1)}° · pitch ${pitchDeg.toFixed(1)}°`;

  holds.interact = intent.interact ? 18 : Math.max(0, holds.interact - 1);
  holds.reset = intent.reset ? 18 : Math.max(0, holds.reset - 1);
  setFlag(dom.flagJump, intent.jump);
  setFlag(dom.flagInteract, holds.interact > 0);
  setFlag(dom.flagReset, holds.reset > 0);
}

function renderKeyboard(dom: ShowcaseDom, keyboard: KeyboardInputSource): void {
  const pressed = new Set(keyboard.getPressedCodes());
  for (const [code, el] of dom.keyEls) {
    el.dataset["pressed"] = String(pressed.has(code));
  }
}

function renderGamepad(dom: ShowcaseDom, gamepad: GamepadInputSource): void {
  const pad = gamepad.getDebugSnapshot();
  dom.padStatus.dataset["connected"] = String(pad.connected);
  dom.padStatus.textContent = pad.connected ? "Connected" : "Disconnected";
  dom.padMeta.textContent = formatPadMeta(pad);
  setDot(dom.padLRaw, pad.rawLeft.x, pad.rawLeft.y, 38);
  setDot(dom.padLOut, pad.move.x, pad.move.y, 38);
  dom.padLTxt.textContent = `L ${pad.move.x.toFixed(2)}, ${pad.move.y.toFixed(2)}`;
  setDot(dom.padRRaw, pad.rawRight.x, pad.rawRight.y, 38);
  setDot(dom.padROut, pad.look.x, pad.look.y, 38);
  dom.padRTxt.textContent = `R ${pad.look.x.toFixed(2)}, ${pad.look.y.toFixed(2)}`;
  setFlag(dom.padJump, pad.jump);
  setFlag(dom.padInteract, pad.interact);
  setFlag(dom.padReset, pad.resetPrimary || pad.resetSecondary);
}

function renderTouch(dom: ShowcaseDom, touch: TouchInputSource<HTMLElement>): void {
  const t = touch.getDebugSnapshot();
  const lookLabel = t.lookActive ? "active" : "idle";
  dom.touchMeta.textContent = `stick ${t.moveX.toFixed(2)}, ${t.moveZ.toFixed(2)} · look ${lookLabel}`;
}

function mount(): void {
  const touchStage = mustEl("sc-touch-stage");
  const orientation = new LookOrientationState();
  const touch = new TouchInputSource<HTMLElement>(touchStage, {
    orientation,
    alwaysVisible: true,
  });
  const keyboard = new KeyboardInputSource(window, orientation, {
    canMouseLook: () => !touch.hasActivePointer(),
  });
  const gamepad = new GamepadInputSource({ orientation });
  const input = new CompositeInputSource(
    [
      { kind: "keyboard", source: keyboard },
      { kind: "gamepad", source: gamepad },
      { kind: "touch", source: touch },
    ],
    orientation,
  );
  const dom = queryShowcaseDom();
  mustEl("sc-reset-btn").addEventListener("click", () => {
    keyboard.triggerReset();
  });

  let frameNum = 0;
  let rafId = 0;
  const holds = { interact: 0, reset: 0 };

  const render = (): void => {
    const frame = input.sampleFrame(tick(frameNum));
    frameNum += 1;
    renderComposite(dom, frame.intent, input.getActiveSource(), frameNum, holds);
    renderKeyboard(dom, keyboard);
    renderGamepad(dom, gamepad);
    renderTouch(dom, touch);
    rafId = window.requestAnimationFrame(render);
  };

  rafId = window.requestAnimationFrame(render);
  window.addEventListener("beforeunload", () => {
    window.cancelAnimationFrame(rafId);
    input.dispose();
  });
}

mount();
