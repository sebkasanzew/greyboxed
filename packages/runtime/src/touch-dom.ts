export interface TouchPointerEventLike {
  readonly pointerId: number;
  readonly clientX: number;
  readonly clientY: number;
  readonly pointerType: string;
  preventDefault?: () => void;
  stopPropagation?: () => void;
}

export interface TouchRectLike {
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

export interface TouchButtonElementLike<TNode = never> extends TouchElementLike<TNode> {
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
  readonly interactBtn: TNode & TouchButtonElementLike<TNode>;
  readonly resetBtn: TNode & TouchButtonElementLike<TNode>;
  readonly jumpBtn: TNode & TouchButtonElementLike<TNode>;
}

interface TouchOverlayHandlers {
  readonly onStickDown: (event: TouchPointerEventLike) => void;
  readonly onLookDown: (event: TouchPointerEventLike) => void;
  readonly onJumpDown: (event: TouchPointerEventLike) => void;
  readonly onInteractDown: (event: TouchPointerEventLike) => void;
  readonly onResetDown: (event: TouchPointerEventLike) => void;
  readonly onWinPointerDown: (event: TouchPointerEventLike) => void;
  readonly onPointerMove: (event: TouchPointerEventLike) => void;
  readonly onPointerEnd: (event: TouchPointerEventLike) => void;
  readonly onBlur: () => void;
}

function createDiv<TNode extends TouchElementLike<TNode>>(
  doc: TouchDocumentLike<TNode>,
  className: string,
  testId?: string,
): TNode {
  const el = doc.createElement("div");
  el.className = className;
  if (testId !== undefined) el.dataset["testid"] = testId;
  return el;
}

function createActionButton<TNode extends TouchElementLike<TNode>>(
  doc: TouchDocumentLike<TNode>,
  className: string,
  testId: string,
  label: string,
  ariaLabel = label,
): TNode & TouchButtonElementLike<TNode> {
  const btn = doc.createElement("button");
  btn.type = "button";
  btn.className = className;
  btn.dataset["testid"] = testId;
  btn.textContent = label;
  btn.setAttribute("aria-label", ariaLabel);
  return btn;
}

export function createTouchOverlay<TNode extends TouchElementLike<TNode>>(
  root: TouchRootElement<TNode>,
): TouchOverlayElements<TNode> {
  const doc = root.ownerDocument;
  const overlay = createDiv(doc, "touch-controls", "touch-controls");
  const stick = createDiv(doc, "touch-stick-zone", "touch-stick-move");
  stick.setAttribute("aria-label", "Virtual movement stick");
  const knob = createDiv(doc, "touch-stick-knob");
  stick.append(knob);

  const lookPad = createDiv(doc, "touch-look-pad", "touch-pad-look");
  lookPad.setAttribute("aria-label", "Touch look pad");
  const actions = createDiv(doc, "touch-actions");
  const interactBtn = createActionButton(doc, "touch-btn", "touch-btn-interact", "Use", "Interact");
  const resetBtn = createActionButton(doc, "touch-btn", "touch-btn-reset", "Reset");
  const jumpBtn = createActionButton(doc, "touch-btn touch-btn-jump", "touch-btn-jump", "Jump");
  actions.append(interactBtn, resetBtn, jumpBtn);
  overlay.append(stick, lookPad, actions);
  root.append(overlay);

  return { overlay, stick, knob, lookPad, interactBtn, resetBtn, jumpBtn };
}

export function bindTouchOverlayListeners<TNode extends TouchElementLike<TNode>>(
  elements: TouchOverlayElements<TNode>,
  win: TouchWindowLike | null,
  handlers: TouchOverlayHandlers,
): () => void {
  elements.stick.addEventListener("pointerdown", handlers.onStickDown);
  elements.lookPad.addEventListener("pointerdown", handlers.onLookDown);
  elements.jumpBtn.addEventListener("pointerdown", handlers.onJumpDown);
  elements.interactBtn.addEventListener("pointerdown", handlers.onInteractDown);
  elements.resetBtn.addEventListener("pointerdown", handlers.onResetDown);
  win?.addEventListener("pointerdown", handlers.onWinPointerDown);
  win?.addEventListener("pointermove", handlers.onPointerMove);
  win?.addEventListener("pointerup", handlers.onPointerEnd);
  win?.addEventListener("pointercancel", handlers.onPointerEnd);
  win?.addEventListener("blur", handlers.onBlur);

  return () => {
    elements.stick.removeEventListener("pointerdown", handlers.onStickDown);
    elements.lookPad.removeEventListener("pointerdown", handlers.onLookDown);
    elements.jumpBtn.removeEventListener("pointerdown", handlers.onJumpDown);
    elements.interactBtn.removeEventListener("pointerdown", handlers.onInteractDown);
    elements.resetBtn.removeEventListener("pointerdown", handlers.onResetDown);
    win?.removeEventListener("pointerdown", handlers.onWinPointerDown);
    win?.removeEventListener("pointermove", handlers.onPointerMove);
    win?.removeEventListener("pointerup", handlers.onPointerEnd);
    win?.removeEventListener("pointercancel", handlers.onPointerEnd);
    win?.removeEventListener("blur", handlers.onBlur);
  };
}

export function resolveStickGeometry(
  rect: TouchRectLike,
  event: TouchPointerEventLike,
  maxRadiusPx: number,
): { readonly originX: number; readonly originY: number; readonly radius: number } {
  if (rect.width > 0 && rect.height > 0) {
    return {
      originX: rect.left + rect.width / 2,
      originY: rect.top + rect.height / 2,
      radius: Math.min(maxRadiusPx, Math.min(rect.width, rect.height) / 2),
    };
  }
  return { originX: event.clientX, originY: event.clientY, radius: maxRadiusPx };
}

export function computeStickOutput(
  clientX: number,
  clientY: number,
  originX: number,
  originY: number,
  radius: number,
): { readonly moveX: number; readonly moveZ: number; readonly transform: string } {
  const dx = clientX - originX;
  const dy = clientY - originY;
  const dist = Math.hypot(dx, dy);
  const scale = dist > 0 ? Math.min(dist, radius) / dist : 0;
  const ox = dx * scale;
  const oy = dy * scale;
  return {
    moveX: radius > 0 ? ox / radius : 0,
    moveZ: radius > 0 ? oy / radius : 0,
    transform: `translate3d(${ox.toFixed(1)}px, ${oy.toFixed(1)}px, 0px)`,
  };
}
