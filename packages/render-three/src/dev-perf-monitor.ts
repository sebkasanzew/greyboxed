import type { StatsData } from "stats-gl";
import {
  applyOverlayVisibility,
  type PerfOverlayElement,
  styleStatsOverlay,
} from "./dev-perf-overlay";

export type PerfBackend = "webgpu" | "webgl2";

const WEBGL_TIMER_EXT = "EXT_disjoint_timer_query_webgl2";

export interface PerfTelemetrySnapshot {
  readonly fps: number;
  readonly cpuMs: number;
  readonly gpuMs: number | null;
  readonly backend: PerfBackend;
}

export interface DevPerfMonitor {
  start(): Promise<void>;
  begin(): void;
  end(): void;
  getSnapshot(): PerfTelemetrySnapshot;
  setVisible(visible: boolean): void;
  dispose(): void;
}

export interface TimerQueryContext {
  getExtension(name: string): unknown;
}

export interface StatsGlLike<
  TDom extends PerfOverlayElement = HTMLDivElement,
  TContext extends TimerQueryContext = WebGLRenderingContext | WebGL2RenderingContext,
> {
  readonly domElement: TDom;
  init(canvasOrGL: TContext): Promise<void>;
  begin(): void;
  end(): void;
  update(): void;
  getData(): StatsData;
  dispose(): void;
}

export interface StatsGlOptions {
  readonly trackGPU?: boolean;
  readonly trackFPS?: boolean;
  readonly horizontal?: boolean;
}

export type StatsGlConstructor<
  TDom extends PerfOverlayElement = HTMLDivElement,
  TContext extends TimerQueryContext = WebGLRenderingContext | WebGL2RenderingContext,
> = new (options?: StatsGlOptions) => StatsGlLike<TDom, TContext>;

export interface DevPerfMonitorOptions<
  TDom extends PerfOverlayElement = HTMLDivElement,
  TContext extends TimerQueryContext = WebGLRenderingContext | WebGL2RenderingContext,
> {
  readonly backend: PerfBackend;
  readonly getContext?: () => TContext | null;
  readonly container?: { append(node: TDom): void };
  readonly loadStats?: () => Promise<StatsGlConstructor<TDom, TContext>>;
  readonly isWebGl2?: (context: TContext) => boolean;
}

function defaultLoadStats(): Promise<StatsGlConstructor> {
  return import("stats-gl").then((mod) => mod.default);
}

function defaultIsWebGl2(context: TimerQueryContext): boolean {
  return typeof WebGL2RenderingContext !== "undefined" && context instanceof WebGL2RenderingContext;
}

function supportsWebGl2TimerQuery(gl: TimerQueryContext): boolean {
  try {
    return typeof gl.getExtension === "function" && gl.getExtension(WEBGL_TIMER_EXT) !== null;
  } catch {
    return false;
  }
}

function resolveWebGl2TimerContext<
  TDom extends PerfOverlayElement,
  TContext extends TimerQueryContext,
>(options: DevPerfMonitorOptions<TDom, TContext>): TContext | null {
  if (options.backend !== "webgl2" || options.getContext === undefined) return null;
  const context = options.getContext();
  if (context === null) return null;
  const check = options.isWebGl2 ?? defaultIsWebGl2;
  return check(context) && supportsWebGl2TimerQuery(context) ? context : null;
}

async function tryInitGpuStats<TDom extends PerfOverlayElement, TContext extends TimerQueryContext>(
  StatsCtor: StatsGlConstructor<TDom, TContext>,
  gl: TContext,
): Promise<StatsGlLike<TDom, TContext> | null> {
  const gpuStats = new StatsCtor({ trackGPU: true, trackFPS: true, horizontal: true });
  try {
    // Pass the WebGL2RenderingContext (not WebGLRenderer) so stats-gl does not monkey-patch
    // renderer.render() permanently; begin()/end() are driven explicitly by our view lifecycle.
    await gpuStats.init(gl);
    return gpuStats;
  } catch {
    gpuStats.dispose();
    return null;
  }
}

async function createStatsInstance<
  TDom extends PerfOverlayElement,
  TContext extends TimerQueryContext,
>(
  StatsCtor: StatsGlConstructor<TDom, TContext>,
  options: DevPerfMonitorOptions<TDom, TContext>,
): Promise<{ readonly instance: StatsGlLike<TDom, TContext>; readonly gpuTimingActive: boolean }> {
  // Three.js r188 removed renderer.info.render.timestamp & trackTimestamp in favor of GPUTimer,
  // while stats-gl 4.2.3 reads info.render.timestamp (producing NaN) and patches info.reset
  // without restoring it on dispose(). WebGPU therefore falls back cleanly to FPS + CPU ms.
  const gl = resolveWebGl2TimerContext(options);
  if (gl !== null) {
    const initialized = await tryInitGpuStats(StatsCtor, gl);
    if (initialized !== null) return { instance: initialized, gpuTimingActive: true };
  }
  return {
    instance: new StatsCtor({ trackGPU: false, trackFPS: true, horizontal: true }),
    gpuTimingActive: false,
  };
}

function finiteOrZero(value: number): number {
  return Number.isFinite(value) ? value : 0;
}

function mountOverlayElement<TDom extends PerfOverlayElement>(
  dom: TDom,
  container: { append(node: TDom): void } | undefined,
): void {
  if (container !== undefined) {
    container.append(dom);
  } else if (dom instanceof HTMLElement) {
    document.body.append(dom);
  }
}

export function createDevPerfMonitorWithLoader<
  TDom extends PerfOverlayElement,
  TContext extends TimerQueryContext,
>(
  options: DevPerfMonitorOptions<TDom, TContext> & {
    readonly loadStats: () => Promise<StatsGlConstructor<TDom, TContext>>;
  },
): DevPerfMonitor {
  let stats: StatsGlLike<TDom, TContext> | null = null;
  let gpuTimingActive = false;
  let startPromise: Promise<void> | null = null;
  let visible = true;
  let disposed = false;
  let inFrame = false;

  const init = async (): Promise<void> => {
    if (disposed || typeof document === "undefined") return;
    let StatsCtor: StatsGlConstructor<TDom, TContext>;
    try {
      StatsCtor = await options.loadStats();
    } catch {
      return;
    }
    if (disposed) return;

    const created = await createStatsInstance(StatsCtor, options);
    if (disposed) {
      created.instance.dispose();
      created.instance.domElement.remove();
      return;
    }
    gpuTimingActive = created.gpuTimingActive;
    stats = created.instance;
    styleStatsOverlay(stats.domElement, gpuTimingActive ? 3 : 2, visible);
    mountOverlayElement(stats.domElement, options.container);
  };

  return {
    start(): Promise<void> {
      if (disposed) return Promise.resolve();
      if (startPromise === null) startPromise = init();
      return startPromise;
    },
    begin(): void {
      if (!visible || disposed || stats === null) return;
      inFrame = true;
      stats.begin();
    },
    end(): void {
      if (!inFrame || disposed || stats === null) return;
      inFrame = false;
      stats.end();
      stats.update();
    },
    getSnapshot(): PerfTelemetrySnapshot {
      if (stats === null) return { fps: 0, cpuMs: 0, gpuMs: null, backend: options.backend };
      const data = stats.getData();
      return {
        fps: finiteOrZero(data.fps),
        cpuMs: finiteOrZero(data.cpu),
        gpuMs: gpuTimingActive && Number.isFinite(data.gpu) ? data.gpu : null,
        backend: options.backend,
      };
    },
    setVisible(nextVisible: boolean): void {
      visible = nextVisible;
      if (!nextVisible) inFrame = false;
      if (stats !== null) applyOverlayVisibility(stats.domElement, nextVisible);
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      inFrame = false;
      if (stats !== null) {
        const current = stats;
        stats = null;
        current.dispose();
        current.domElement.remove();
      }
    },
  };
}

/**
 * Lazily loads MIT-licensed `stats-gl` on demand so the release `/` entry bundle pays 0 bytes.
 * Gracefully degrades to FPS + CPU ms when GPU timer queries are unavailable (WebGPU on
 * Three.js r188, software SwiftShader, or headless contexts lacking EXT_disjoint_timer_query).
 */
export function createDevPerfMonitor(options: DevPerfMonitorOptions): DevPerfMonitor {
  return createDevPerfMonitorWithLoader({
    ...options,
    loadStats: options.loadStats ?? defaultLoadStats,
  });
}
