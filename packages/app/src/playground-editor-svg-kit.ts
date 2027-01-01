const SVG_NS = "http://www.w3.org/2000/svg";

interface SvgAttrs {
  readonly [key: string]: string | number;
}

function svgEl<K extends keyof SVGElementTagNameMap>(
  doc: Document,
  tag: K,
  attrs?: SvgAttrs,
  text?: string,
): SVGElementTagNameMap[K] {
  const el = doc.createElementNS(SVG_NS, tag);
  if (attrs !== undefined) {
    for (const [key, value] of Object.entries(attrs)) {
      el.setAttribute(key, String(value));
    }
  }
  if (text !== undefined) {
    el.textContent = text;
  }
  return el;
}

export function createSvgFrame(
  doc: Document,
  width: number,
  height: number,
  label: string,
): SVGSVGElement {
  return svgEl(doc, "svg", {
    viewBox: `0 0 ${width} ${height}`,
    role: "img",
    "aria-label": label,
    width: "100%",
    style: "display:block;border-radius:6px;border:1px solid #334155;background:#0f172a;",
  });
}

interface RectOpts {
  readonly stroke?: string;
  readonly rx?: number;
  readonly sw?: number;
}

export function addRect(
  doc: Document,
  parent: Element,
  x: number,
  y: number,
  w: number,
  h: number,
  fill: string,
  opts: RectOpts = {},
): SVGRectElement {
  const base: Record<string, string | number> = {
    x,
    y,
    width: w,
    height: h,
    rx: opts.rx ?? 4,
    fill,
  };
  if (opts.stroke !== undefined) {
    base["stroke"] = opts.stroke;
    base["stroke-width"] = opts.sw ?? 1;
  }
  const rect = svgEl(doc, "rect", base);
  parent.append(rect);
  return rect;
}

interface TextOpts {
  readonly fill?: string;
  readonly size?: number;
  readonly weight?: string;
  readonly anchor?: "start" | "middle" | "end";
}

const DEFAULT_TEXT_OPTS: Required<TextOpts> = {
  fill: "#e2e8f0",
  size: 10.5,
  weight: "400",
  anchor: "start",
};

export function addText(
  doc: Document,
  parent: Element,
  x: number,
  y: number,
  text: string,
  opts: TextOpts = {},
): SVGTextElement {
  const resolved = { ...DEFAULT_TEXT_OPTS, ...opts };
  const node = svgEl(
    doc,
    "text",
    {
      x,
      y,
      fill: resolved.fill,
      "font-size": resolved.size,
      "font-weight": resolved.weight,
      "text-anchor": resolved.anchor,
      "font-family": "ui-monospace, monospace",
    },
    text,
  );
  parent.append(node);
  return node;
}

function drawCheckMark(doc: Document, parent: Element, x: number, y: number): void {
  addRect(doc, parent, x, y - 6, 10, 10, "#0284c7", { stroke: "#38bdf8", rx: 2 });
  addText(doc, parent, x + 1.8, y + 2.5, "✓", { fill: "#f8fafc", size: 9, weight: "700" });
}

function drawCheckboxHighlight(
  doc: Document,
  parent: Element,
  x: number,
  y: number,
  color: string,
): void {
  addRect(doc, parent, x - 4, y - 10, 178, 17, "rgba(245,158,11,0.12)", {
    stroke: color,
    rx: 3,
    sw: 1.2,
  });
}

export function addCheckbox(
  doc: Document,
  parent: Element,
  x: number,
  y: number,
  label: string,
  checked: boolean,
  highlight?: string,
): void {
  const labelStyle: TextOpts =
    highlight !== undefined
      ? { fill: "#fde68a", size: 10, weight: "700" }
      : { fill: "#e2e8f0", size: 10, weight: "400" };
  if (highlight !== undefined) drawCheckboxHighlight(doc, parent, x, y, highlight);
  if (checked) drawCheckMark(doc, parent, x, y);
  else addRect(doc, parent, x, y - 6, 10, 10, "#1e293b", { stroke: "#64748b", rx: 2 });
  addText(doc, parent, x + 15, y + 2.5, label, labelStyle);
}

export function addCallout(
  doc: Document,
  parent: Element,
  cx: number,
  cy: number,
  num: string,
  color = "#f59e0b",
): void {
  parent.append(
    svgEl(doc, "circle", { cx, cy, r: 8.5, fill: color, stroke: "#0f172a", "stroke-width": 1.5 }),
  );
  addText(doc, parent, cx, cy + 3.5, num, {
    fill: "#0f172a",
    size: 9.5,
    weight: "800",
    anchor: "middle",
  });
}

export function addPanelBar(
  doc: Document,
  parent: Element,
  x: number,
  y: number,
  w: number,
  title: string,
  accent = "#38bdf8",
): void {
  addRect(doc, parent, x, y, w, 20, "#1e293b", { rx: 3 });
  addText(doc, parent, x + 8, y + 13.5, title, { fill: accent, size: 9.5, weight: "700" });
}
