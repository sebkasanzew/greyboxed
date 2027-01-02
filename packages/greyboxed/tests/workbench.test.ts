import { describe, expect, it } from "vitest";
import { createLazyWorkbenchHost, type WorkbenchPlugin } from "../src/workbench";

function createDeferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

describe("createLazyWorkbenchHost", () => {
  it("loads the workbench lazily on open, deduplicates concurrent opens, and disposes cleanly", async () => {
    let loads = 0;
    let disposed = 0;
    const deferred = createDeferred<WorkbenchPlugin>();
    const host = createLazyWorkbenchHost(() => {
      loads += 1;
      return deferred.promise;
    });

    expect(host.isOpen()).toBe(false);
    expect(loads).toBe(0);

    const openA = host.open();
    const openB = host.open();
    expect(loads).toBe(1);

    deferred.resolve({
      id: "default-workbench",
      mount() {
        return {
          dispose() {
            disposed += 1;
          },
        };
      },
    });
    await Promise.all([openA, openB]);

    expect(host.isOpen()).toBe(true);
    expect(host.getMode()).toBe("playtest");

    host.setMode("inspect");
    expect(host.getMode()).toBe("inspect");

    host.close();
    expect(host.isOpen()).toBe(false);
    expect(host.getMode()).toBe("playtest");
    expect(disposed).toBe(1);
  });

  it("cancels and disposes a mounted plugin if closed while loading", async () => {
    let disposed = 0;
    const deferred = createDeferred<WorkbenchPlugin>();
    const host = createLazyWorkbenchHost(() => deferred.promise);

    const pending = host.open();
    host.close();

    deferred.resolve({
      id: "cancelled-workbench",
      mount() {
        return {
          dispose() {
            disposed += 1;
          },
        };
      },
    });
    await pending;

    expect(host.isOpen()).toBe(false);
    expect(disposed).toBe(1);
  });

  it("respects enabled: false and never loads the plugin", async () => {
    let loads = 0;
    const host = createLazyWorkbenchHost(
      () => {
        loads += 1;
        return Promise.resolve({
          id: "never-mounted",
          mount: () => ({ dispose: () => undefined }),
        });
      },
      { enabled: false },
    );

    await host.open();
    expect(loads).toBe(0);
    expect(host.isOpen()).toBe(false);
  });
});
