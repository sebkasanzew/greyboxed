import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createDevPerfMonitorWithLoader,
  type StatsGlConstructor,
  type TimerQueryContext,
} from "../src/dev-perf-monitor";
import type { PerfOverlayElement, PerfOverlayStyle } from "../src/dev-perf-overlay";

interface FakeStatsRecord {
  readonly options: { readonly trackGPU?: boolean; readonly trackFPS?: boolean };
  readonly dom: PerfOverlayElement;
  readonly init: ReturnType<typeof vi.fn<(ctx: TimerQueryContext) => Promise<void>>>;
  readonly begin: ReturnType<typeof vi.fn<() => void>>;
  readonly end: ReturnType<typeof vi.fn<() => void>>;
  readonly update: ReturnType<typeof vi.fn<() => void>>;
  readonly dispose: ReturnType<typeof vi.fn<() => void>>;
}

interface FakeContainer {
  readonly children: PerfOverlayElement[];
  append(node: PerfOverlayElement): void;
}

const EMPTY_STYLE: PerfOverlayStyle = {
  position: "",
  top: "",
  right: "",
  left: "",
  width: "",
  height: "",
  zIndex: "",
  pointerEvents: "",
  opacity: "",
  borderRadius: "",
  overflow: "",
  boxShadow: "",
  display: "",
};

function createContainer(): FakeContainer {
  const children: PerfOverlayElement[] = [];
  return { children, append: (node) => void children.push(node) };
}

function makeFakeStatsClass(
  container: FakeContainer,
  records: FakeStatsRecord[],
  canvasCount = 2,
  initImpl?: (ctx: TimerQueryContext) => Promise<void>,
): StatsGlConstructor<PerfOverlayElement, TimerQueryContext> {
  return class FakeStats {
    readonly domElement: PerfOverlayElement;
    private readonly record: FakeStatsRecord;

    constructor(options: { readonly trackGPU?: boolean; readonly trackFPS?: boolean } = {}) {
      const dom: PerfOverlayElement = {
        dataset: {},
        style: { ...EMPTY_STYLE },
        className: "",
        hidden: false,
        querySelectorAll: (s) => (s === "canvas" ? Array.from({ length: canvasCount }) : []),
        remove() {
          const idx = container.children.indexOf(dom);
          if (idx >= 0) container.children.splice(idx, 1);
        },
      };
      this.domElement = dom;
      this.record = {
        options,
        dom,
        init: vi.fn<(ctx: TimerQueryContext) => Promise<void>>(
          initImpl ?? (() => Promise.resolve()),
        ),
        begin: vi.fn<() => void>(),
        end: vi.fn<() => void>(),
        update: vi.fn<() => void>(),
        dispose: vi.fn<() => void>(() => dom.remove()),
      };
      records.push(this.record);
    }

    init(ctx: TimerQueryContext): Promise<void> {
      return this.record.init(ctx);
    }
    begin(): void {
      this.record.begin();
    }
    end(): void {
      this.record.end();
    }
    update(): void {
      this.record.update();
    }
    getData() {
      return { fps: 60, cpu: 2.5, gpu: 4.25, gpuCompute: 0 };
    }
    dispose(): void {
      this.record.dispose();
    }
  };
}

function makeContext(hasExt: boolean): TimerQueryContext {
  return {
    getExtension: (name) => (hasExt && name === "EXT_disjoint_timer_query_webgl2" ? {} : null),
  };
}

function firstRecord(records: FakeStatsRecord[]): FakeStatsRecord {
  const first = records[0];
  if (first === undefined) throw new Error("Expected at least one stats instance");
  return first;
}

describe("createDevPerfMonitor", () => {
  beforeEach(() => {
    vi.stubGlobal("document", { body: createContainer() });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("lazily initializes WebGL2 timer queries once and docks overlay top-right", async () => {
    const container = createContainer();
    const records: FakeStatsRecord[] = [];
    const gl = makeContext(true);
    const loadStats = vi.fn(() => Promise.resolve(makeFakeStatsClass(container, records, 3)));
    const monitor = createDevPerfMonitorWithLoader({
      backend: "webgl2",
      getContext: () => gl,
      isWebGl2: () => true,
      container,
      loadStats,
    });

    expect(loadStats).not.toHaveBeenCalled();
    expect(monitor.getSnapshot()).toEqual({ fps: 0, cpuMs: 0, gpuMs: null, backend: "webgl2" });

    await monitor.start();
    await monitor.start();
    expect(loadStats).toHaveBeenCalledOnce();
    const rec = firstRecord(records);
    expect(rec.options.trackGPU).toBe(true);
    expect(rec.init).toHaveBeenCalledWith(gl);
    expect(rec.dom.dataset["testid"]).toBe("stats-gl-overlay");
    expect(rec.dom.style).toMatchObject({ top: "14px", right: "14px", width: "270px" });
  });

  it("gates frame profiling on visibility and removes DOM on dispose()", async () => {
    const container = createContainer();
    const records: FakeStatsRecord[] = [];
    const monitor = createDevPerfMonitorWithLoader({
      backend: "webgl2",
      getContext: () => makeContext(true),
      isWebGl2: () => true,
      container,
      loadStats: () => Promise.resolve(makeFakeStatsClass(container, records, 3)),
    });
    await monitor.start();
    const rec = firstRecord(records);

    monitor.begin();
    monitor.end();
    expect(rec.update).toHaveBeenCalledOnce();
    expect(monitor.getSnapshot()).toEqual({ fps: 60, cpuMs: 2.5, gpuMs: 4.25, backend: "webgl2" });

    monitor.setVisible(false);
    monitor.begin();
    monitor.end();
    expect(rec.dom.hidden).toBe(true);
    expect(rec.begin).toHaveBeenCalledOnce();

    monitor.setVisible(true);
    expect(rec.dom.hidden).toBe(false);
    monitor.dispose();
    expect(rec.dispose).toHaveBeenCalledOnce();
    expect(container.children).toHaveLength(0);
  });

  it("degrades to FPS + CPU ms when WebGL2 lacks timer queries or init() fails", async () => {
    const container = createContainer();
    const noExtRecords: FakeStatsRecord[] = [];
    const noExt = createDevPerfMonitorWithLoader({
      backend: "webgl2",
      getContext: () => makeContext(false),
      isWebGl2: () => true,
      container,
      loadStats: () => Promise.resolve(makeFakeStatsClass(container, noExtRecords, 2)),
    });
    await noExt.start();
    expect(firstRecord(noExtRecords).options.trackGPU).toBe(false);
    expect(firstRecord(noExtRecords).dom.style.width).toBe("180px");
    expect(noExt.getSnapshot().gpuMs).toBeNull();

    const failRecords: FakeStatsRecord[] = [];
    let attempt = 0;
    const initFail = createDevPerfMonitorWithLoader({
      backend: "webgl2",
      getContext: () => makeContext(true),
      isWebGl2: () => true,
      container,
      loadStats: () =>
        Promise.resolve(
          makeFakeStatsClass(container, failRecords, 2, () => {
            attempt += 1;
            return attempt === 1 ? Promise.reject(new Error("boom")) : Promise.resolve();
          }),
        ),
    });
    await initFail.start();
    expect(failRecords).toHaveLength(2);
    expect(firstRecord(failRecords).dispose).toHaveBeenCalledOnce();
    expect(failRecords[1]?.options.trackGPU).toBe(false);
    expect(initFail.getSnapshot().gpuMs).toBeNull();
  });

  it("skips GPU init on WebGPU and guards dispose() during lazy module load", async () => {
    const container = createContainer();
    const records: FakeStatsRecord[] = [];
    const webgpu = createDevPerfMonitorWithLoader({
      backend: "webgpu",
      container,
      loadStats: () => Promise.resolve(makeFakeStatsClass(container, records, 2)),
    });
    await webgpu.start();
    expect(firstRecord(records).options.trackGPU).toBe(false);
    expect(webgpu.getSnapshot()).toEqual({ fps: 60, cpuMs: 2.5, gpuMs: null, backend: "webgpu" });

    let resolveLoad:
      | ((ctor: StatsGlConstructor<PerfOverlayElement, TimerQueryContext>) => void)
      | undefined;
    const pendingRecords: FakeStatsRecord[] = [];
    const racing = createDevPerfMonitorWithLoader({
      backend: "webgpu",
      container,
      loadStats: () =>
        new Promise<StatsGlConstructor<PerfOverlayElement, TimerQueryContext>>((resolve) => {
          resolveLoad = resolve;
        }),
    });
    const pending = racing.start();
    racing.dispose();
    resolveLoad?.(makeFakeStatsClass(container, pendingRecords, 2));
    await pending;
    expect(pendingRecords).toHaveLength(0);
  });
});
