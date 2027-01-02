export { type AppUiAgent, createAppUiAgent } from "./agent-bridge";
export { type Css3dOverlayLayer, createCss3dOverlayLayer } from "./html-surface/css3d";
export {
  createHtmlSurfaceHost,
  type HtmlSurfaceActionEvent,
  type HtmlSurfaceHost,
  type HtmlSurfaceHostOptions,
  type HtmlSurfaceTransformUpdate,
} from "./html-surface/host";
export {
  type DrawableCanvasLike,
  detectHtmlInCanvasCapabilities,
  type HtmlInCanvasCapabilities,
  type HtmlSurfaceActiveMode,
  type HtmlSurfaceFallbackReason,
  type HtmlSurfaceModeResolution,
  isSameOriginUrl,
  resolveHtmlSurfaceMode,
} from "./html-surface/mode";
export {
  deriveInteractiveEntities,
  type EntityBadgeConfig,
  SceneEntityOverlay,
} from "./scene-entity-overlay";
export {
  isSceneEntityElement,
  readEventDetail,
  readEventSource,
  registerSceneEntityElement,
  registerUiSdkElements,
  type SceneEntityElement,
} from "./scene-entity-primitive";
export {
  createChevronSvg,
  createUiSelect,
  ensureUiSelectRegistered,
  type UiSelectHandle,
  type UiSelectOption,
} from "./select-control";
