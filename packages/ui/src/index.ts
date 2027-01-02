export type { HtmlSurfaceSpec, LevelConfig } from "@greyboxed/contracts";
export type {
  Css3dSurfaceTransform,
  SurfaceScreenTransform,
} from "@greyboxed/render-three";
export {
  type AgentAllowFn,
  type AppUiAgent,
  type AppUiAgentHandle,
  type AppUiAgentOptions,
  createAppUiAgent,
} from "./agent-bridge";
export {
  type Css3dOverlayLayer,
  createCss3dOverlayLayer,
  type SurfaceDocumentLike,
  type SurfaceElementLike,
  type SurfaceStyleLike,
} from "./html-surface/css3d";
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
  type HtmlInCanvasDetectionOptions,
  type HtmlSurfaceActiveMode,
  type HtmlSurfaceFallbackReason,
  type HtmlSurfaceModeResolution,
  isSameOriginUrl,
  resolveHtmlSurfaceMode,
  type WebGpuDeviceLike,
  type WebGpuQueueLike,
} from "./html-surface/mode";
export {
  deriveInteractiveEntities,
  type EntityBadgeConfig,
  SceneEntityOverlay,
} from "./scene-entity-overlay";
export {
  type EventDetailLike,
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
  type UiSelectConfig,
  type UiSelectHandle,
  type UiSelectOption,
} from "./select-control";
