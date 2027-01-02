import { DEFAULT_LEVEL_CONFIG, type RenderFrame, seconds, tick } from "@greyboxed/contracts";
import { describe, expect, it, vi } from "vitest";
import { createLazyDevHost } from "../src/bootstrap-dev";
import type { MountedWorkbenchHandle } from "../src/dev-host-types";

function makeMountedHandle() {
  const dispose = vi.fn();
  const onFrame = vi.fn();
  const handle: MountedWorkbenchHandle = {
    controller: {
      onLevelChanged: vi.fn(),
      onAudioChanged: vi.fn(),
      onFrame,
      notifyReplayChanged: vi.fn(),
      setMode: vi.fn(),
    },
    dispose,
  };
  return { handle, dispose, onFrame };
}

function makeHost(loadWorkbench: () => Promise<MountedWorkbenchHandle>) {
  const frame: RenderFrame = {
    tick: tick(0),
    alpha: 0,
    dtSeconds: seconds(1 / 60),
    entities: [],
    events: [],
  };
  return createLazyDevHost({
    root: {},
    canvas: {},
    reticle: { hidden: false },
    view: { setViewMode: vi.fn() },
    input: { setEnabled: vi.fn(), getActiveSource: () => "keyboard" },
    runtime: "rapier",
    levels: [],
    replay: {
      startRecording: vi.fn(),
      stopRecording: vi.fn(),
      loadReplay: vi.fn(),
      playLoadedReplay: vi.fn(),
      stopReplayPlayback: vi.fn(),
      getReplayState: vi.fn(),
    },
    audio: {
      getStatus: () => ({ state: "running", muted: false }),
      setMuted: vi.fn(),
      testSpatialSweep: () => Promise.resolve(true),
    },
    loadWorkbench,
    isDisposed: () => false,
    getCurrentLevel: () => DEFAULT_LEVEL_CONFIG,
    getLastFrame: () => frame,
    getViewportSize: () => [800, 600],
    loadLevel: async () => DEFAULT_LEVEL_CONFIG,
  });
}

describe("createLazyDevHost", () => {
  it("mounts cleanly when open -> close -> open happens during a pending import", async () => {
    let resolveLoad!: (handle: MountedWorkbenchHandle) => void;
    const loadWorkbench = vi.fn(
      () =>
        new Promise<MountedWorkbenchHandle>((resolve) => {
          resolveLoad = resolve;
        }),
    );

    const host = makeHost(loadWorkbench);
    const firstOpen = host.controller.open();
    host.controller.close();
    const secondOpen = host.controller.open();

    const mounted = makeMountedHandle();
    resolveLoad(mounted.handle);
    await Promise.all([firstOpen, secondOpen]);

    expect(loadWorkbench).toHaveBeenCalledTimes(1);
    expect(mounted.dispose).not.toHaveBeenCalled();
    expect(host.controller.isOpen()).toBe(true);
    expect(mounted.onFrame).toHaveBeenCalledTimes(1);
  });

  it("resets devOpen on rejection so the next toggle() retries open()", async () => {
    const mounted = makeMountedHandle();
    const loadWorkbench = vi
      .fn<() => Promise<MountedWorkbenchHandle>>()
      .mockRejectedValueOnce(new Error("chunk failed"))
      .mockResolvedValueOnce(mounted.handle);

    const host = makeHost(loadWorkbench);
    await expect(host.controller.toggle()).rejects.toThrow("chunk failed");
    expect(host.controller.isOpen()).toBe(false);

    await host.controller.toggle();
    expect(loadWorkbench).toHaveBeenCalledTimes(2);
    expect(host.controller.isOpen()).toBe(true);
  });
});
