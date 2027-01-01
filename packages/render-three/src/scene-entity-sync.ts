import type { EntityId, RenderFrame, SimulationEvent } from "@greyboxed/contracts";
import type { PerspectiveCamera, Scene } from "three";
import type { GlbSceneLoader } from "./asset-loader";
import { createVisual, type ManagedVisual } from "./visual-factory";

const EVENT_HIGHLIGHT_SECONDS = 0.16;

export class SceneEntitySync {
  readonly visuals = new Map<EntityId, ManagedVisual>();
  private readonly highlightTimers = new Map<EntityId, number>();

  applyFrame(
    scene: Scene,
    frame: RenderFrame,
    assetLoader: GlbSceneLoader,
    showEntities: boolean,
    onReset: () => void,
  ): void {
    this.processEvents(frame.events, onReset);
    const seen = new Set<EntityId>();
    for (const entity of frame.entities) {
      seen.add(entity.id);
      let visual = this.visuals.get(entity.id);
      if (visual === undefined) {
        visual = createVisual(entity.visual, assetLoader);
        this.visuals.set(entity.id, visual);
        scene.add(visual.root);
      }
      visual.root.visible = showEntities;
      visual.root.position.set(entity.position.x, entity.position.y, entity.position.z);
      visual.root.quaternion.set(
        entity.rotation.x,
        entity.rotation.y,
        entity.rotation.z,
        entity.rotation.w,
      );
      this.updateHighlight(entity.id, visual, frame.dtSeconds);
    }
    for (const [id, visual] of this.visuals) {
      if (!seen.has(id)) {
        scene.remove(visual.root);
        visual.dispose();
        this.visuals.delete(id);
        this.highlightTimers.delete(id);
      }
    }
  }

  setVisible(visible: boolean): void {
    for (const visual of this.visuals.values()) {
      visual.root.visible = visible;
    }
  }

  updateFrames(camera: PerspectiveCamera, frame: RenderFrame): void {
    for (const entity of frame.entities) {
      this.visuals.get(entity.id)?.updateFrame?.(camera, entity.animation, frame.dtSeconds);
    }
  }

  clear(scene: Scene): void {
    for (const visual of this.visuals.values()) {
      scene.remove(visual.root);
      visual.dispose();
    }
    this.visuals.clear();
    this.highlightTimers.clear();
  }

  private processEvents(events: readonly SimulationEvent[], onReset: () => void): void {
    for (const event of events) {
      if (event.type === "world_reset") {
        onReset();
        this.highlightTimers.clear();
      } else if (event.type === "jumped" || event.type === "landed") {
        this.highlightTimers.set(event.entityId, EVENT_HIGHLIGHT_SECONDS);
      } else if (event.type === "collided") {
        this.highlightTimers.set(event.entityA, EVENT_HIGHLIGHT_SECONDS);
        this.highlightTimers.set(event.entityB, EVENT_HIGHLIGHT_SECONDS);
      } else if (event.type === "interacted") {
        this.highlightTimers.set(event.actorId, EVENT_HIGHLIGHT_SECONDS);
        this.highlightTimers.set(event.targetId, EVENT_HIGHLIGHT_SECONDS);
      }
    }
  }

  private updateHighlight(id: EntityId, visual: ManagedVisual, dtSeconds: number): void {
    const next = Math.max(0, (this.highlightTimers.get(id) ?? 0) - Math.max(0, dtSeconds));
    if (next > 0) {
      this.highlightTimers.set(id, next);
    } else {
      this.highlightTimers.delete(id);
    }
    if (visual.highlightMaterial !== undefined) {
      visual.highlightMaterial.emissive.setHex(0xffffff);
      visual.highlightMaterial.emissiveIntensity = (next / EVENT_HIGHLIGHT_SECONDS) * 0.45;
    }
  }
}
