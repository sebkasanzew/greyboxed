import { type LevelConfig, PLAYER_ENTITY_ID } from "@greyboxed/contracts";
import type { ProjectedEntityPoint } from "@greyboxed/render-three";
import {
  isSceneEntityElement,
  readEventDetail,
  readEventSource,
  registerSceneEntityElement,
  type SceneEntityElement,
} from "./scene-entity-primitive";

export interface EntityBadgeConfig {
  readonly id: string;
  readonly label: string;
  readonly kind: "player" | "prop";
}

interface SceneEntityOverlayTarget {
  pickEntityAtNdc(ndcX: number, ndcY: number): string | null;
  projectEntityToScreen(id: string, width: number, height: number): ProjectedEntityPoint | null;
  setSelectedEntity(id: string | null): void;
}

interface SceneEntityOverlayOptions {
  readonly canvas?: HTMLCanvasElement;
  readonly entities?: readonly EntityBadgeConfig[];
  readonly badgeClassName?: string;
  readonly dotClassName?: string;
  readonly onSelect?: (id: string | null, source: string) => void;
}

interface BadgeEntry {
  readonly wrapper: SceneEntityElement;
  readonly button: HTMLButtonElement;
}

const MAX_OVERLAY_ENTITIES = 8;

function clientPointToNdc(
  rect: DOMRect,
  clientX: number,
  clientY: number,
): readonly [number, number] | null {
  if (rect.width <= 0 || rect.height <= 0) {
    return null;
  }
  return [
    ((clientX - rect.left) / rect.width) * 2 - 1,
    -((clientY - rect.top) / rect.height) * 2 + 1,
  ];
}

/**
 * Selects a bounded set of interactive entities for the active level: the primary player
 * plus up to `MAX_OVERLAY_ENTITIES - 1` dynamic props so DOM overlays stay lightweight.
 */
export function deriveInteractiveEntities(level: LevelConfig): readonly EntityBadgeConfig[] {
  const entities: EntityBadgeConfig[] = [
    { id: PLAYER_ENTITY_ID, label: PLAYER_ENTITY_ID, kind: "player" },
  ];
  for (const prop of level.props) {
    if (entities.length >= MAX_OVERLAY_ENTITIES) {
      break;
    }
    entities.push({ id: prop.id, label: prop.id, kind: "prop" });
  }
  return entities;
}

/** Projects interactive entity badges over the 3D canvas as accessible `@ui-sdk` buttons. */
export class SceneEntityOverlay {
  private readonly container: HTMLElement;
  private readonly view: SceneEntityOverlayTarget;
  private readonly canvas: HTMLCanvasElement | undefined;
  private readonly badgeClassName: string;
  private readonly dotClassName: string;
  private readonly onSelect: ((id: string | null, source: string) => void) | undefined;
  private readonly badges = new Map<string, BadgeEntry>();

  constructor(
    container: HTMLElement,
    view: SceneEntityOverlayTarget,
    options: SceneEntityOverlayOptions = {},
  ) {
    registerSceneEntityElement();
    const {
      canvas,
      entities,
      badgeClassName = "scene-entity-badge",
      dotClassName = "scene-entity-dot",
      onSelect,
    } = options;
    this.container = container;
    this.view = view;
    this.canvas = canvas;
    this.badgeClassName = badgeClassName;
    this.dotClassName = dotClassName;
    this.onSelect = onSelect;
    canvas?.addEventListener("pointerdown", this.handleCanvasPointerDown);
    if (entities !== undefined) {
      this.setEntities(entities);
    }
  }

  setEntities(entities: readonly EntityBadgeConfig[]): void {
    this.clearBadges();
    this.view.setSelectedEntity(null);

    const doc = this.container.ownerDocument;
    for (const entity of entities) {
      const wrapper = doc.createElement("gb-scene-entity");
      wrapper.setAttribute("entity-id", entity.id);
      wrapper.setAttribute("kind", entity.kind);
      const button = doc.createElement("button");
      button.type = "button";
      button.className = this.badgeClassName;
      button.setAttribute("aria-label", entity.id);
      button.dataset["entityKind"] = entity.kind;
      button.dataset["testid"] = `badge-${entity.id}`;
      const dot = doc.createElement("span");
      dot.className = this.dotClassName;
      dot.setAttribute("aria-hidden", "true");
      const text = doc.createElement("span");
      text.textContent = entity.label;
      button.append(dot, text);
      wrapper.append(button);
      this.container.append(wrapper);

      if (!isSceneEntityElement(wrapper)) {
        throw new Error(`Failed to upgrade gb-scene-entity for ${entity.id}`);
      }
      wrapper.addEventListener("selectedchange", (event) => {
        const detail = readEventDetail(event);
        const nextId = detail.value === true ? entity.id : null;
        this.applySelection(nextId, readEventSource(detail));
      });
      this.badges.set(entity.id, { wrapper, button });
    }
  }

  updatePositions(width: number, height: number): void {
    for (const [id, entry] of this.badges) {
      const point = this.view.projectEntityToScreen(id, width, height);
      const visible = point !== null && point.visible;
      entry.button.hidden = !visible;
      if (visible) {
        entry.button.style.transform = `translate3d(${point.x.toFixed(1)}px, ${point.y.toFixed(1)}px, 0) translate(-50%, -100%)`;
      }
    }
  }

  dispose(): void {
    this.canvas?.removeEventListener("pointerdown", this.handleCanvasPointerDown);
    this.clearBadges();
    this.view.setSelectedEntity(null);
  }

  private clearBadges(): void {
    this.container.innerHTML = "";
    this.badges.clear();
  }

  private applySelection(nextId: string | null, source: string): void {
    this.view.setSelectedEntity(nextId);
    for (const [id, entry] of this.badges) {
      const selected = id === nextId;
      entry.wrapper.selected = selected;
      entry.button.toggleAttribute("data-selected", selected);
    }
    this.onSelect?.(nextId, source);
  }

  private readonly handleCanvasPointerDown = (event: PointerEvent): void => {
    if (event.button !== 0 || this.canvas === undefined || this.container.hidden) {
      return;
    }
    const ndc = clientPointToNdc(this.canvas.getBoundingClientRect(), event.clientX, event.clientY);
    if (ndc !== null) {
      this.applySelection(this.view.pickEntityAtNdc(ndc[0], ndc[1]), "mouse");
    }
  };
}
