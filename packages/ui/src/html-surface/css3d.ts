import type { HtmlSurfaceSpec } from "@greyboxed/contracts";
import type { Css3dSurfaceTransform } from "@greyboxed/render-three";

export interface SurfaceStyleLike {
  position: string;
  inset: string;
  left: string;
  top: string;
  width: string;
  height: string;
  overflow: string;
  pointerEvents: string;
  transformStyle: string;
  transformOrigin: string;
  backfaceVisibility: string;
  willChange: string;
  visibility: string;
  transform: string;
  border: string;
  display: string;
}

export interface SurfaceElementLike<TNode> {
  className: string;
  readonly dataset: DOMStringMap | Record<string, string | undefined>;
  readonly style: SurfaceStyleLike;
  readonly ownerDocument: SurfaceDocumentLike<TNode>;
  setAttribute(name: string, value: string): void;
  getAttribute(name: string): string | null;
  append(...nodes: TNode[]): void;
  remove(): void;
  addEventListener(type: string, listener: (event: Event) => void): void;
  removeEventListener(type: string, listener: (event: Event) => void): void;
  querySelector?(selector: string): { textContent: string | null } | null;
}

export interface SurfaceDocumentLike<TNode> {
  readonly defaultView: { readonly location: { readonly origin: string } } | null;
  createElement(tagName: string): TNode;
  getElementById(id: string): TNode | null;
}

export interface Css3dOverlayLayer<TNode extends SurfaceElementLike<TNode> = HTMLElement> {
  readonly element: TNode;
  mountSurface(element: TNode, spec: Pick<HtmlSurfaceSpec, "pixelWidth" | "pixelHeight">): void;
  updateSurface(element: TNode, transform: Css3dSurfaceTransform, interactive: boolean): void;
  unmountSurface(element: TNode): void;
  dispose(): void;
}

/**
 * Captures a node's current parent and nextSibling so an adopted `elementId` node
 * can be restored back to its original DOM position on host disposal.
 */
export function captureRestorePosition<TNode extends SurfaceElementLike<TNode>>(
  node: TNode,
): (() => void) | null {
  if (typeof Node !== "undefined" && node instanceof Node) {
    const parent = node.parentNode;
    const nextSibling = node.nextSibling;
    if (parent === null) return null;
    return () => {
      parent.insertBefore(node, nextSibling);
    };
  }
  const parent: unknown = Reflect.get(node, "parentNode");
  const nextSibling: unknown = Reflect.get(node, "nextSibling") ?? null;
  if (
    typeof parent === "object" &&
    parent !== null &&
    typeof Reflect.get(parent, "insertBefore") === "function"
  ) {
    const insertBefore: unknown = Reflect.get(parent, "insertBefore");
    return () => {
      if (typeof insertBefore === "function") {
        Reflect.apply(insertBefore, parent, [node, nextSibling]);
      }
    };
  }
  return null;
}

/**
 * Creates a camera-synced CSS3D overlay layer used when an **HTML Surface** runs in
 * `"css3d"` mode (cross-origin iframes or browsers without Chrome 157 HTML-in-Canvas).
 */
export function createCss3dOverlayLayer<TNode extends SurfaceElementLike<TNode>>(
  root: TNode,
): Css3dOverlayLayer<TNode> {
  const doc = root.ownerDocument;
  const layer = doc.createElement("div");
  layer.className = "gb-html-surface-css3d-layer";
  layer.dataset["htmlSurfaceLayer"] = "css3d";
  layer.style.position = "absolute";
  layer.style.inset = "0";
  layer.style.overflow = "hidden";
  layer.style.pointerEvents = "none";
  layer.style.transformStyle = "preserve-3d";
  root.append(layer);

  return {
    element: layer,
    mountSurface(element, spec): void {
      element.style.position = "absolute";
      element.style.left = "0";
      element.style.top = "0";
      element.style.width = `${String(spec.pixelWidth)}px`;
      element.style.height = `${String(spec.pixelHeight)}px`;
      element.style.transformOrigin = "0 0";
      element.style.backfaceVisibility = "hidden";
      element.style.willChange = "transform";
      layer.append(element);
    },
    updateSurface(element, transform, interactive): void {
      const show = transform.visible && transform.facingCamera;
      element.style.visibility = show ? "visible" : "hidden";
      element.style.transform = transform.cssTransform;
      element.style.pointerEvents = show && interactive ? "auto" : "none";
    },
    unmountSurface(element): void {
      element.remove();
    },
    dispose(): void {
      layer.remove();
    },
  };
}
