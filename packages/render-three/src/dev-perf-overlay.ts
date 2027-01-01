export interface PerfOverlayStyle {
  position: string;
  top: string;
  right: string;
  left: string;
  width: string;
  height: string;
  zIndex: string;
  pointerEvents: string;
  opacity: string;
  borderRadius: string;
  overflow: string;
  boxShadow: string;
  display: string;
}

export interface PerfOverlayElement {
  readonly dataset: Record<string, string | undefined>;
  readonly style: PerfOverlayStyle;
  className: string;
  hidden: boolean | string;
  querySelectorAll(selector: string): ArrayLike<unknown>;
  remove(): void;
}

const PANEL_WIDTH_PX = 90;
const PANEL_HEIGHT_PX = 48;

export function applyOverlayVisibility(dom: PerfOverlayElement, visible: boolean): void {
  dom.hidden = !visible;
  dom.style.display = visible ? "" : "none";
}

export function styleStatsOverlay(
  dom: PerfOverlayElement,
  fallbackPanelCount: number,
  visible: boolean,
): void {
  const canvasCount = dom.querySelectorAll("canvas").length;
  const panelCount = canvasCount > 0 ? canvasCount : fallbackPanelCount;
  dom.dataset["testid"] = "stats-gl-overlay";
  dom.className = "gb-stats-gl-overlay";
  Object.assign(dom.style, {
    position: "fixed",
    top: "14px",
    right: "14px",
    left: "auto",
    width: `${panelCount * PANEL_WIDTH_PX}px`,
    height: `${PANEL_HEIGHT_PX}px`,
    zIndex: "24",
    pointerEvents: "none",
    opacity: "0.94",
    borderRadius: "10px",
    overflow: "hidden",
    boxShadow: "0 14px 40px rgb(0 0 0 / 46%), 0 0 0 1px rgb(255 255 255 / 10%)",
  });
  applyOverlayVisibility(dom, visible);
}
