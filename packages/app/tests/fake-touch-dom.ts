import type { TouchPointerEventLike } from "../src/touch-dom";

type PointerListener = (event: TouchPointerEventLike) => void;

class FakeEventTarget {
  private readonly listeners = new Map<string, Set<PointerListener>>();

  addEventListener(type: string, listener: PointerListener): void {
    let set = this.listeners.get(type);
    if (set === undefined) {
      set = new Set();
      this.listeners.set(type, set);
    }
    set.add(listener);
  }

  removeEventListener(type: string, listener: PointerListener): void {
    this.listeners.get(type)?.delete(listener);
  }

  dispatch(type: string, event: TouchPointerEventLike): void {
    for (const listener of this.listeners.get(type) ?? []) {
      listener(event);
    }
  }

  get listenerCount(): number {
    let total = 0;
    for (const set of this.listeners.values()) {
      total += set.size;
    }
    return total;
  }
}

class FakeClassList {
  private readonly items = new Set<string>();
  add(name: string): void {
    this.items.add(name);
  }
  remove(name: string): void {
    this.items.delete(name);
  }
  contains(name: string): boolean {
    return this.items.has(name);
  }
}

class FakeElement extends FakeEventTarget {
  readonly tagName: string;
  readonly dataset: Record<string, string | undefined> = {};
  readonly style: { transform: string } = { transform: "" };
  readonly classList = new FakeClassList();
  readonly children: FakeElement[] = [];
  readonly ownerDocument: FakeDocument;
  className = "";
  textContent = "";
  type = "";
  removed = false;
  rect = { left: 0, top: 0, width: 100, height: 100 };
  private readonly attributes = new Map<string, string>();

  constructor(tagName: string, doc: FakeDocument) {
    super();
    this.tagName = tagName;
    this.ownerDocument = doc;
  }

  append(...nodes: FakeElement[]): void {
    this.children.push(...nodes);
  }

  remove(): void {
    this.removed = true;
  }

  setAttribute(name: string, value: string): void {
    this.attributes.set(name, value);
  }

  getBoundingClientRect(): { left: number; top: number; width: number; height: number } {
    return this.rect;
  }

  findByTestId(testId: string): FakeElement | undefined {
    if (this.dataset["testid"] === testId) {
      return this;
    }
    for (const child of this.children) {
      const found = child.findByTestId(testId);
      if (found !== undefined) {
        return found;
      }
    }
    return undefined;
  }
}

export class FakeWindow extends FakeEventTarget {
  readonly matchMedia: (query: string) => { readonly matches: boolean };

  constructor(coarsePointer = false) {
    super();
    this.matchMedia = (query: string) => ({
      matches: query === "(pointer: coarse)" && coarsePointer,
    });
  }
}

export class FakeDocument {
  readonly defaultView: FakeWindow;

  constructor(win: FakeWindow) {
    this.defaultView = win;
  }

  createElement(tagName: string): FakeElement {
    return new FakeElement(tagName, this);
  }
}

export function makePointer(
  pointerId: number,
  clientX: number,
  clientY: number,
  pointerType = "touch",
): TouchPointerEventLike {
  return { pointerId, clientX, clientY, pointerType };
}
