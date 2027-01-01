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

let registered = false;

export function registerSceneEntityElement(): void {
  if (registered) {
    return;
  }
  registered = true;
  createParts(sceneEntityPrimitive, {
    root: {
      tag: "gb-scene-entity",
      display: "contents",
      target: wrappedButton,
      api: ["setSelected", "toggleSelection"],
    },
  });
}

export function isSceneEntityElement(value: Element | null): value is SceneEntityElement {
  return value !== null && value.tagName.toLowerCase() === "gb-scene-entity" && "api" in value;
}
