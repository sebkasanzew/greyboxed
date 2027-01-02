import { type ChangeDetails, createChange, definePrimitive } from "@ui-sdk/core";
import { createParts, wrappedButton } from "@ui-sdk/web";

interface SceneEntityOptions {
  selected?: boolean;
  defaultSelected?: boolean;
  entityId?: string;
  kind?: string;
  onSelectedChange?: (selected: boolean, details: ChangeDetails<"press" | "imperative">) => void;
}

interface SceneEntityState {
  selected: boolean;
}

export interface SceneEntityElement extends HTMLElement {
  selected: boolean;
  entityId?: string;
  kind?: string;
  readonly api: {
    setSelected(selected: boolean, event?: Event): boolean;
    toggleSelection(event?: Event): boolean;
  };
}

export interface EventDetailLike {
  readonly value?: unknown;
  readonly source?: unknown;
}

/** Extracts the object `detail` payload from a `CustomEvent`, defaulting to `{}`. */
export function readEventDetail(event: Event): EventDetailLike {
  if (event instanceof CustomEvent && typeof event.detail === "object" && event.detail !== null) {
    return event.detail;
  }
  return {};
}

/** Reads the `source` field from an event detail object, defaulting to `"programmatic"`. */
export function readEventSource(detail: EventDetailLike): string {
  return typeof detail.source === "string" ? detail.source : "programmatic";
}

const sceneEntityPrimitive = definePrimitive({
  name: "scene-entity",
  options: {
    selected: "boolean",
    defaultSelected: "boolean",
    entityId: "string",
    kind: "string",
    onSelectedChange: "callback",
  },
  state: (options: SceneEntityOptions): SceneEntityState => ({
    selected: options.selected ?? options.defaultSelected ?? false,
  }),
  sync: (options: SceneEntityOptions) =>
    options.selected === undefined ? {} : { selected: options.selected },
  controlled: ["selected"],
  api: (context) => {
    const change = createChange(context);
    return {
      setSelected: (selected: boolean, event?: Event): boolean =>
        change("selected", selected, { reason: "imperative", event }),
      toggleSelection: (event?: Event): boolean =>
        change("selected", !context.store.get().selected, { reason: "press", event }),
    };
  },
  slots: (slot) => ({
    root: slot({
      attrs: (state: SceneEntityState) => ({
        type: "button",
        "aria-pressed": String(state.selected),
        "data-selected": state.selected ? "" : undefined,
      }),
      press: ({ api }, event) => {
        api.toggleSelection(event);
      },
    }),
  }),
  agent: {
    actions: ["setSelected", "toggleSelection"],
  },
});

let primitiveRegistered = false;

/** Registers the `<gb-scene-entity>` `@ui-sdk` custom element once per page. */
export function registerSceneEntityElement(): void {
  if (primitiveRegistered) {
    return;
  }
  primitiveRegistered = true;
  createParts(sceneEntityPrimitive, {
    root: {
      tag: "gb-scene-entity",
      display: "contents",
      target: wrappedButton,
      api: ["setSelected", "toggleSelection"],
    },
  });
}

let elementsReady: Promise<void> | undefined;

/** Lazily registers shared `@ui-sdk/web` custom elements and `<gb-scene-entity>`. */
export function registerUiSdkElements(): Promise<void> {
  if (elementsReady === undefined) {
    elementsReady = Promise.all([
      import("@ui-sdk/web/button"),
      import("@ui-sdk/web/segmented-control"),
      import("@ui-sdk/web/switch"),
    ]).then(() => {
      registerSceneEntityElement();
    });
  }
  return elementsReady;
}

/** Type guard checking whether an element is a registered `<gb-scene-entity>` instance. */
export function isSceneEntityElement(value: Element | null): value is SceneEntityElement {
  return value !== null && value.tagName.toLowerCase() === "gb-scene-entity" && "api" in value;
}
