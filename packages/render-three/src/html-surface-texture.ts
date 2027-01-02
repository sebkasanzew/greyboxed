export interface HtmlInCanvasSize {
  readonly width: number;
  readonly height: number;
}

export interface HtmlInCanvasQueueLike {
  drawElementImageToTexture?(
    source: { readonly source: object },
    destination: { readonly texture: unknown; readonly size: HtmlInCanvasSize },
  ): void;
}

export interface HtmlInCanvasContextLike {
  readonly queue?: HtmlInCanvasQueueLike;
  drawElementImageToTexture?(
    source: { readonly source: object },
    destination: { readonly texture: unknown; readonly size: HtmlInCanvasSize },
  ): void;
  texElementSubImage2D?(
    target: number,
    level: number,
    xoffset: number,
    yoffset: number,
    element: object,
    size: HtmlInCanvasSize,
  ): void;
}

function readPositiveNumber(target: object, key: string): number | null {
  const value: unknown = Reflect.get(target, key);
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : null;
}

function readElementSize(element: object): HtmlInCanvasSize | null {
  const width =
    readPositiveNumber(element, "width") ??
    readPositiveNumber(element, "offsetWidth") ??
    readPositiveNumber(element, "clientWidth");
  const height =
    readPositiveNumber(element, "height") ??
    readPositiveNumber(element, "offsetHeight") ??
    readPositiveNumber(element, "clientHeight");
  if (width === null || height === null) {
    return null;
  }
  return { width, height };
}

/**
 * Updates a WebGPU (`device.queue.drawElementImageToTexture`) or WebGL2
 * (`texElementSubImage2D`) texture from an HTML-in-Canvas drawable element using
 * the signatures shipped in `three@0.188.0`. Safely no-ops returning `false` when
 * those experimental browser APIs or required texture size metadata are unavailable.
 */
export function syncCanvasTexture(
  context: HtmlInCanvasContextLike | null | undefined,
  element: object | null | undefined,
  textureTarget?: unknown,
  size?: HtmlInCanvasSize,
): boolean {
  if (context === null || context === undefined || element === null || element === undefined) {
    return false;
  }
  const drawSize = size ?? readElementSize(element);
  if (drawSize === null) {
    return false;
  }
  if (
    textureTarget !== undefined &&
    typeof context.queue?.drawElementImageToTexture === "function"
  ) {
    context.queue.drawElementImageToTexture(
      { source: element },
      { texture: textureTarget, size: drawSize },
    );
    return true;
  }
  if (textureTarget !== undefined && typeof context.drawElementImageToTexture === "function") {
    context.drawElementImageToTexture(
      { source: element },
      { texture: textureTarget, size: drawSize },
    );
    return true;
  }
  if (typeof context.texElementSubImage2D === "function") {
    context.texElementSubImage2D(0x0de1, 0, 0, 0, element, drawSize);
    return true;
  }
  return false;
}
