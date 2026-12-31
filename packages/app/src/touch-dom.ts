export interface TouchPointerEventLike {
  readonly pointerId: number;
  readonly clientX: number;
  readonly clientY: number;
  readonly pointerType: string;
  preventDefault?: () => void;
  stopPropagation?: () => void;
}

interface TouchRectLike {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

export interface TouchWindowLike {
  matchMedia?(query: string): { readonly matches: boolean };
  addEventListener(type: "pointerdown", listener: (event: TouchPointerEventLike) => void): void;
  addEventListener(type: "pointermove", listener: (event: TouchPointerEventLike) => void): void;
  addEventListener(type: "pointerup", listener: (event: TouchPointerEventLike) => void): void;
  addEventListener(type: "pointercancel", listener: (event: TouchPointerEventLike) => void): void;
  addEventListener(type: "blur", listener: () => void): void;
  removeEventListener(type: "pointerdown", listener: (event: TouchPointerEventLike) => void): void;
  removeEventListener(type: "pointermove", listener: (event: TouchPointerEventLike) => void): void;
  removeEventListener(type: "pointerup", listener: (event: TouchPointerEventLike) => void): void;
  removeEventListener(
    type: "pointercancel",
    listener: (event: TouchPointerEventLike) => void,
  ): void;
  removeEventListener(type: "blur", listener: () => void): void;
}

export interface TouchElementLike<TNode = never> {
  className: string;
  textContent: string | null;
  readonly dataset: Record<string, string | undefined>;
  readonly style: { transform: string };
  readonly classList: { add(token: string): void; remove(token: string): void };
  setAttribute(name: string, value: string): void;
  append(...nodes: TNode[]): void;
  remove(): void;
  getBoundingClientRect(): TouchRectLike;
  addEventListener(type: "pointerdown", listener: (event: TouchPointerEventLike) => void): void;
  removeEventListener(type: "pointerdown", listener: (event: TouchPointerEventLike) => void): void;
}

interface TouchButtonElementLike<TNode = never> extends TouchElementLike<TNode> {
  type: string;
}

interface TouchDocumentLike<TNode extends TouchElementLike<TNode>> {
  readonly defaultView: TouchWindowLike | null;
  createElement(tagName: "div"): TNode;
  createElement(tagName: "button"): TNode & TouchButtonElementLike<TNode>;
}

export interface TouchRootElement<TNode extends TouchElementLike<TNode>> {
  readonly ownerDocument: TouchDocumentLike<TNode>;
  append(node: TNode): void;
}

export interface TouchOverlayElements<TNode extends TouchElementLike<TNode>> {
  readonly overlay: TNode;
  readonly stick: TNode;
  readonly knob: TNode;
  readonly lookPad: TNode;
  readonly jumpBtn: TNode & TouchButtonElementLike<TNode>;
  readonly resetBtn: TNode & TouchButtonElementLike<TNode>;
}

function createDiv<TNode extends TouchElementLike<TNode>>(
  doc: TouchDocumentLike<TNode>,
  className: string,
  testId?: string,
): TNode {
  const el = doc.createElement("div");
  el.className = className;
  if (testId !== undefined) {
    el.dataset["testid"] = testId;
  }
  return el;
}

function createActionButton<TNode extends TouchElementLike<TNode>>(
  doc: TouchDocumentLike<TNode>,
  className: string,
  testId: string,
  label: string,
): TNode & TouchButtonElementLike<TNode> {
  const btn = doc.createElement("button");
  btn.type = "button";
  btn.className = className;
  btn.dataset["testid"] = testId;
  btn.textContent = label;
  btn.setAttribute("aria-label", label);
  return btn;
}

export function createTouchOverlay<TNode extends TouchElementLike<TNode>>(
  root: TouchRootElement<TNode>,
): TouchOverlayElements<TNode> {
  const doc = root.ownerDocument;
  const overlay = createDiv(doc, "touch-controls", "touch-controls");
  const stick = createDiv(doc, "touch-stick-zone", "touch-stick-move");
  const knob = createDiv(doc, "touch-stick-knob");
  stick.append(knob);

  const lookPad = createDiv(doc, "touch-look-pad", "touch-pad-look");
  const actions = createDiv(doc, "touch-actions");
  const resetBtn = createActionButton(doc, "touch-btn", "touch-btn-reset", "Reset");
  const jumpBtn = createActionButton(doc, "touch-btn touch-btn-jump", "touch-btn-jump", "Jump");
  actions.append(resetBtn, jumpBtn);
  overlay.append(stick, lookPad, actions);
  root.append(overlay);

  return { overlay, stick, knob, lookPad, jumpBtn, resetBtn };
}
