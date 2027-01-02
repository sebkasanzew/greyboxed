import type {
  SurfaceDocumentLike,
  SurfaceElementLike,
  SurfaceStyleLike,
} from "../src/html-surface/css3d";

function createStyle(): SurfaceStyleLike {
  return {
    position: "",
    inset: "",
    left: "",
    top: "",
    width: "",
    height: "",
    overflow: "",
    pointerEvents: "",
    transformStyle: "",
    transformOrigin: "",
    backfaceVisibility: "",
    willChange: "",
    visibility: "",
    transform: "",
    border: "",
    display: "",
  };
}

export interface FakeElement extends SurfaceElementLike<FakeElement> {
  readonly children: FakeElement[];
  readonly attributes: Map<string, string>;
  readonly dataset: Record<string, string | undefined>;
  readonly listeners: Map<string, Set<(event: Event) => void>>;
  readonly parentNode: FakeElement | null;
  readonly nextSibling: FakeElement | null;
  parent: FakeElement | null;
  insertBefore(node: FakeElement, refNode: FakeElement | null): FakeElement;
  dispatch(type: string, event: Event): void;
  closest(selector: string): FakeElement | null;
}

interface FakeDocument extends SurfaceDocumentLike<FakeElement> {
  readonly byId: Map<string, FakeElement>;
  readonly createdTags: string[];
  createElement(tagName?: string): FakeElement;
}

export function isFakeElement(value: unknown): value is FakeElement {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof Reflect.get(value, "dispatch") === "function"
  );
}

function createFakeElement(doc: FakeDocument): FakeElement {
  const children: FakeElement[] = [];
  const attributes = new Map<string, string>();
  const dataset: Record<string, string | undefined> = {};
  const style = createStyle();
  const listeners = new Map<string, Set<(event: Event) => void>>();

  const el: FakeElement = {
    children,
    attributes,
    dataset,
    style,
    listeners,
    className: "",
    parent: null,
    ownerDocument: doc,
    get parentNode(): FakeElement | null {
      return el.parent;
    },
    get nextSibling(): FakeElement | null {
      if (el.parent === null) return null;
      const idx = el.parent.children.indexOf(el);
      return idx >= 0 ? (el.parent.children[idx + 1] ?? null) : null;
    },
    insertBefore(node, refNode): FakeElement {
      node.remove();
      node.parent = el;
      if (refNode === null) {
        children.push(node);
        return node;
      }
      const idx = children.indexOf(refNode);
      if (idx >= 0) {
        children.splice(idx, 0, node);
      } else {
        children.push(node);
      }
      return node;
    },
    append(...nodes): void {
      for (const node of nodes) {
        node.remove();
        node.parent = el;
        children.push(node);
      }
    },
    remove(): void {
      if (el.parent === null) return;
      const idx = el.parent.children.indexOf(el);
      if (idx >= 0) el.parent.children.splice(idx, 1);
      el.parent = null;
    },
    setAttribute(name, value): void {
      attributes.set(name, value);
    },
    getAttribute(name): string | null {
      return attributes.get(name) ?? null;
    },
    addEventListener(type, handler): void {
      let set = listeners.get(type);
      if (set === undefined) {
        set = new Set();
        listeners.set(type, set);
      }
      set.add(handler);
    },
    removeEventListener(type, handler): void {
      listeners.get(type)?.delete(handler);
    },
    dispatch(type, event): void {
      for (const handler of listeners.get(type) ?? []) {
        handler(event);
      }
    },
    closest(selector): FakeElement | null {
      if (selector === "[data-surface-action]" && attributes.has("data-surface-action")) {
        return el;
      }
      return el.parent?.closest(selector) ?? null;
    },
  };
  return el;
}

export function createFakeDocument(): FakeDocument {
  const byId = new Map<string, FakeElement>();
  const createdTags: string[] = [];
  const doc: FakeDocument = {
    defaultView: { location: { origin: "http://localhost:5173" } },
    byId,
    createdTags,
    createElement(tagName = "div"): FakeElement {
      createdTags.push(tagName);
      return createFakeElement(doc);
    },
    getElementById(id): FakeElement | null {
      return byId.get(id) ?? null;
    },
  };
  return doc;
}
