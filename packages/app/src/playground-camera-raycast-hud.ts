import type { SimulationEvent } from "@greyboxed/contracts";
import type { CameraArmTelemetry } from "@greyboxed/render-three";
import { CAMERA_RAYCAST_LEVELS } from "./playground-camera-raycast-levels";

export interface InteractionLogEntry {
  readonly tick: number;
  readonly targetId: string;
  readonly distanceMeters: number;
  readonly hitPoint: { readonly x: number; readonly y: number; readonly z: number };
}

const MAX_LOG_ENTRIES = 8;

function requireEl(selector: string): HTMLElement {
  const el = document.querySelector<HTMLElement>(selector);
  if (el === null) {
    throw new Error(`Missing playground DOM node: ${selector}`);
  }
  return el;
}

function setText(el: HTMLElement, text: string): void {
  if (el.textContent !== text) {
    el.textContent = text;
  }
}

function formatLogLine(entry: InteractionLogEntry): string {
  const { x, y, z } = entry.hitPoint;
  return `t${String(entry.tick)} · ${entry.targetId} · ${entry.distanceMeters.toFixed(2)}m @ (${x.toFixed(2)}, ${y.toFixed(2)}, ${z.toFixed(2)})`;
}

function buildLevelControl(doc: Document, initialLevelId: string): HTMLElement {
  const seg = doc.createElement("ui-segmented-control");
  seg.className = "pg-seg";
  seg.setAttribute("aria-label", "Level Select");
  seg.setAttribute("default-value", initialLevelId);
  seg.dataset["testid"] = "pg-level-control";
  const indicator = doc.createElement("ui-segmented-control-indicator");
  indicator.className = "pg-seg-indicator";
  seg.append(indicator);
  for (const option of CAMERA_RAYCAST_LEVELS) {
    const item = doc.createElement("ui-segmented-control-item");
    item.className = "pg-seg-item";
    item.setAttribute("value", option.id);
    item.textContent = option.label;
    seg.append(item);
  }
  return seg;
}

function buildActionButton(
  doc: Document,
  label: string,
  testId: string,
  accent = false,
): HTMLElement {
  const wrap = doc.createElement("ui-button");
  wrap.dataset["testid"] = testId;
  const btn = doc.createElement("button");
  btn.type = "button";
  btn.className = accent ? "pg-btn pg-btn-accent" : "pg-btn";
  btn.textContent = label;
  wrap.append(btn);
  return wrap;
}

export class CameraRaycastHud {
  readonly levelControl: HTMLElement;
  readonly fireBtn: HTMLElement;
  readonly resetBtn: HTMLElement;
  private readonly elLevel = requireEl('[data-testid="tel-level"]');
  private readonly elIdeal = requireEl('[data-testid="tel-ideal"]');
  private readonly elActual = requireEl('[data-testid="tel-actual"]');
  private readonly elStatus = requireEl('[data-testid="tel-status"]');
  private readonly elAngles = requireEl('[data-testid="tel-angles"]');
  private readonly elHitCount = requireEl('[data-testid="log-count"]');
  private readonly elLogList = requireEl('[data-testid="log-list"]');
  private entries: InteractionLogEntry[] = [];
  private totalHits = 0;

  constructor(initialLevelId: string) {
    const levelSlot = requireEl("#pg-level-slot");
    const actionsSlot = requireEl("#pg-actions-slot");
    this.levelControl = buildLevelControl(document, initialLevelId);
    this.fireBtn = buildActionButton(document, "Fire Raycast (F)", "pg-fire-btn", true);
    this.resetBtn = buildActionButton(document, "Reset (R)", "pg-reset-btn");
    levelSlot.append(this.levelControl);
    actionsSlot.append(this.fireBtn, this.resetBtn);
    this.renderLog();
  }

  get hitCount(): number {
    return this.totalHits;
  }

  get lastHit(): InteractionLogEntry | null {
    return this.entries[0] ?? null;
  }

  clearLog(): void {
    this.totalHits = 0;
    this.entries = [];
    this.renderLog();
  }

  recordEvents(events: readonly SimulationEvent[]): void {
    const changed = events.reduce((dirty, event) => this.applyEvent(event) || dirty, false);
    if (changed) {
      this.renderLog();
    }
  }

  private applyEvent(event: SimulationEvent): boolean {
    if (event.type === "interacted") {
      this.totalHits += 1;
      const entry: InteractionLogEntry = {
        tick: event.tick,
        targetId: event.targetId,
        distanceMeters: event.distanceMeters,
        hitPoint: event.hitPoint,
      };
      this.entries = [entry, ...this.entries].slice(0, MAX_LOG_ENTRIES);
      return true;
    }
    if (event.type === "world_reset") {
      this.totalHits = 0;
      this.entries = [];
      return true;
    }
    return false;
  }

  updateTelemetry(
    levelId: string,
    arm: CameraArmTelemetry,
    yawRad: number,
    pitchRad: number,
  ): void {
    setText(this.elLevel, levelId);
    setText(this.elIdeal, `${arm.idealDistance.toFixed(2)} m`);
    setText(this.elActual, `${arm.currentDistance.toFixed(2)} m`);
    setText(this.elStatus, arm.occluded ? "OCCLUDED" : "CLEAR");
    this.elStatus.dataset["occluded"] = arm.occluded ? "true" : "false";
    const yawDeg = ((yawRad * 180) / Math.PI).toFixed(0);
    const pitchDeg = ((pitchRad * 180) / Math.PI).toFixed(0);
    setText(this.elAngles, `${yawDeg}° / ${pitchDeg}°`);
  }

  private renderLog(): void {
    setText(this.elHitCount, String(this.totalHits));
    this.elLogList.innerHTML = "";
    if (this.entries.length === 0) {
      const empty = document.createElement("li");
      empty.className = "pg-log-empty";
      empty.textContent = "Aim reticle at a dynamic prop and press F.";
      this.elLogList.append(empty);
      return;
    }
    for (const entry of this.entries) {
      const item = document.createElement("li");
      item.textContent = formatLogLine(entry);
      this.elLogList.append(item);
    }
  }
}
