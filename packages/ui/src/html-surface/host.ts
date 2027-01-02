import type { HtmlSurfaceSpec } from "@greyboxed/contracts";
import type { Css3dSurfaceTransform, SurfaceScreenTransform } from "@greyboxed/render-three";
import { extractActionPayload, type HtmlSurfaceActionEvent } from "./actions";
import {
  type Css3dOverlayLayer,
  captureRestorePosition,
  createCss3dOverlayLayer,
  type SurfaceDocumentLike,
  type SurfaceElementLike,
} from "./css3d";
import {
  type DrawableCanvasLike,
  detectHtmlInCanvasCapabilities,
  type HtmlInCanvasCapabilities,
  type HtmlSurfaceModeResolution,
  resolveHtmlSurfaceMode,
} from "./mode";
import { isSanitizableTemplate, sanitizeNodeChildren } from "./sanitize";

export type { HtmlSurfaceActionEvent } from "./actions";

export interface HtmlSurfaceTransformUpdate {
  readonly canvasTransform?: SurfaceScreenTransform;
  readonly css3dTransform?: Css3dSurfaceTransform;
}

export interface HtmlSurfaceHostOptions<TNode extends SurfaceElementLike<TNode> = HTMLElement> {
  readonly root: TNode;
  readonly canvas: TNode & DrawableCanvasLike;
  readonly spec: HtmlSurfaceSpec;
  readonly backend?: string;
  readonly pageOrigin?: string;
  readonly capabilities?: HtmlInCanvasCapabilities;
  readonly css3dLayer?: Css3dOverlayLayer<TNode>;
  readonly onSurfaceAction?: (event: HtmlSurfaceActionEvent) => void;
}

export interface HtmlSurfaceHost<TNode extends SurfaceElementLike<TNode> = HTMLElement> {
  readonly element: TNode;
  readonly iframe: TNode | null;
  readonly resolution: HtmlSurfaceModeResolution;
  readonly capabilities: HtmlInCanvasCapabilities;
  updateTransform(update: HtmlSurfaceTransformUpdate): void;
  setInteractive(interactive: boolean): void;
  dispose(): void;
}

function populateInlineContent<TNode extends SurfaceElementLike<TNode>>(
  doc: SurfaceDocumentLike<TNode>,
  container: TNode,
  source: Extract<HtmlSurfaceSpec["source"], { kind: "inline" }>,
): (() => void) | null {
  if (source.elementId !== undefined) {
    const existing = doc.getElementById(source.elementId);
    if (existing !== null) {
      const restore = captureRestorePosition(existing);
      container.append(existing);
      return restore;
    }
  }
  if (source.html !== undefined) {
    const template = doc.createElement("template");
    if (isSanitizableTemplate(template)) {
      template.innerHTML = source.html;
      sanitizeNodeChildren(template.content);
      if (typeof Element !== "undefined" && container instanceof Element) {
        const fragment = template.content.cloneNode(true);
        if (typeof Node !== "undefined" && fragment instanceof Node) {
          container.append(fragment);
        }
      }
    }
  }
  return null;
}

function createSurfaceIframe<TNode extends SurfaceElementLike<TNode>>(
  doc: SurfaceDocumentLike<TNode>,
  spec: HtmlSurfaceSpec,
  source: Extract<HtmlSurfaceSpec["source"], { kind: "iframe" }>,
): TNode {
  const iframe = doc.createElement("iframe");
  iframe.setAttribute("src", source.url);
  iframe.setAttribute("title", source.title);
  iframe.style.width = "100%";
  iframe.style.height = "100%";
  iframe.style.border = "0";
  iframe.style.display = "block";
  iframe.dataset["testid"] = `html-surface-iframe-${spec.id}`;
  if (source.sandbox !== undefined) {
    iframe.setAttribute("sandbox", source.sandbox);
  }
  if (source.allow !== undefined) {
    iframe.setAttribute("allow", source.allow);
  }
  return iframe;
}

function applyCanvasGeometryUpdate<TNode extends SurfaceElementLike<TNode>>(
  canvas: TNode & DrawableCanvasLike,
  surfaceEl: TNode,
  update: HtmlSurfaceTransformUpdate,
  interactive: boolean,
  visibleAndFacing: boolean,
): void {
  const { canvasTransform: tf } = update;
  if (tf !== undefined && typeof canvas.updateElementGeometry === "function") {
    const matrix =
      typeof DOMMatrix === "function" ? new DOMMatrix([...tf.matrix]) : tf.domMatrixInit;
    canvas.updateElementGeometry(surfaceEl, { canvasTransform: matrix });
    canvas.requestPaint?.();
  }
  surfaceEl.style.pointerEvents = interactive && visibleAndFacing ? "auto" : "none";
}

/**
 * Mounts an interactive **HTML Surface** inside Chrome 157 `<canvas content="drawable">`
 * when supported for inline/same-origin content, or automatically inside a camera-synced
 * CSS3D overlay layer for cross-origin iframes and non-Chromium browsers.
 */
export function createHtmlSurfaceHost<TNode extends SurfaceElementLike<TNode> = HTMLElement>(
  options: HtmlSurfaceHostOptions<TNode>,
): HtmlSurfaceHost<TNode> {
  const { root, canvas, spec, backend = "webgl2", onSurfaceAction } = options;
  const doc = root.ownerDocument;
  const pageOrigin = options.pageOrigin ?? doc.defaultView?.location.origin ?? "http://localhost";
  const capabilities = options.capabilities ?? detectHtmlInCanvasCapabilities(canvas, backend);
  const resolution = resolveHtmlSurfaceMode(spec, capabilities, pageOrigin);

  const surfaceEl = doc.createElement("div");
  surfaceEl.className = "gb-html-surface";
  surfaceEl.dataset["htmlSurfaceId"] = spec.id;
  surfaceEl.dataset["htmlSurfaceMode"] = resolution.activeMode;
  surfaceEl.dataset["testid"] = `html-surface-${spec.id}`;
  if (resolution.fallbackReason !== undefined) {
    surfaceEl.dataset["htmlSurfaceFallback"] = resolution.fallbackReason;
  }

  let iframe: TNode | null = null;
  let restoreAdoptedNode: (() => void) | null = null;
  if (spec.source.kind === "inline") {
    restoreAdoptedNode = populateInlineContent(doc, surfaceEl, spec.source);
  } else {
    iframe = createSurfaceIframe(doc, spec, spec.source);
    surfaceEl.append(iframe);
  }

  let ownedCss3dLayer: Css3dOverlayLayer<TNode> | null = null;
  let activeCss3dLayer: Css3dOverlayLayer<TNode> | null = null;
  let interactive = spec.interactive;
  let lastVisibleAndFacing = true;

  if (resolution.activeMode === "canvas-texture") {
    canvas.setAttribute("content", "drawable");
    surfaceEl.setAttribute("drawable", "");
    surfaceEl.style.width = `${String(spec.pixelWidth)}px`;
    surfaceEl.style.height = `${String(spec.pixelHeight)}px`;
    canvas.append(surfaceEl);
  } else {
    activeCss3dLayer = options.css3dLayer ?? createCss3dOverlayLayer(root);
    if (options.css3dLayer === undefined) {
      ownedCss3dLayer = activeCss3dLayer;
    }
    activeCss3dLayer.mountSurface(surfaceEl, spec);
  }

  const handleEvent =
    (eventType: HtmlSurfaceActionEvent["eventType"]) =>
    (event: Event): void => {
      if (!interactive || onSurfaceAction === undefined) {
        return;
      }
      const payload = extractActionPayload(spec.id, event, eventType);
      if (payload !== null) {
        onSurfaceAction(payload);
      }
    };
  const onClick = handleEvent("click");
  const onInput = handleEvent("input");
  const onKeyDown = handleEvent("keydown");
  surfaceEl.addEventListener("click", onClick);
  surfaceEl.addEventListener("input", onInput);
  surfaceEl.addEventListener("keydown", onKeyDown);

  return {
    element: surfaceEl,
    iframe,
    resolution,
    capabilities,
    updateTransform(update): void {
      if (resolution.activeMode === "canvas-texture") {
        if (update.canvasTransform !== undefined) {
          lastVisibleAndFacing =
            update.canvasTransform.visible && update.canvasTransform.facingCamera;
        }
        applyCanvasGeometryUpdate(canvas, surfaceEl, update, interactive, lastVisibleAndFacing);
        return;
      }
      if (activeCss3dLayer !== null && update.css3dTransform !== undefined) {
        lastVisibleAndFacing = update.css3dTransform.visible && update.css3dTransform.facingCamera;
        activeCss3dLayer.updateSurface(surfaceEl, update.css3dTransform, interactive);
      }
    },
    setInteractive(nextInteractive): void {
      interactive = nextInteractive;
      surfaceEl.style.pointerEvents = interactive && lastVisibleAndFacing ? "auto" : "none";
    },
    dispose(): void {
      surfaceEl.removeEventListener("click", onClick);
      surfaceEl.removeEventListener("input", onInput);
      surfaceEl.removeEventListener("keydown", onKeyDown);
      if (activeCss3dLayer !== null) {
        activeCss3dLayer.unmountSurface(surfaceEl);
      } else {
        surfaceEl.remove();
      }
      restoreAdoptedNode?.();
      restoreAdoptedNode = null;
      ownedCss3dLayer?.dispose();
    },
  };
}
