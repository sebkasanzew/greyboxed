interface StubDomElement {
  readonly element: HTMLElement;
  readonly activeElementListeners: Map<string, number>;
  readonly activeDocumentListeners: Map<string, number>;
  readonly style: { touchAction: string; cursor: string };
}

function bumpListenerCount(map: Map<string, number>, type: string, delta: number): void {
  const next = (map.get(type) ?? 0) + delta;
  if (next <= 0) {
    map.delete(type);
  } else {
    map.set(type, next);
  }
}

export function createStubDomElement(): StubDomElement {
  const activeElementListeners = new Map<string, number>();
  const activeDocumentListeners = new Map<string, number>();
  const style = { touchAction: "", cursor: "" };

  const ownerDocument = {
    addEventListener(type: string) {
      bumpListenerCount(activeDocumentListeners, type, 1);
    },
    removeEventListener(type: string) {
      bumpListenerCount(activeDocumentListeners, type, -1);
    },
  };

  const element = {
    style,
    ownerDocument,
    addEventListener(type: string) {
      bumpListenerCount(activeElementListeners, type, 1);
    },
    removeEventListener(type: string) {
      bumpListenerCount(activeElementListeners, type, -1);
    },
  };

  return {
    // @ts-expect-error Minimal DOM stub for headless Node unit tests.
    element,
    activeElementListeners,
    activeDocumentListeners,
    style,
  };
}
