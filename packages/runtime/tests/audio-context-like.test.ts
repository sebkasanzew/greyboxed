import { describe, expect, it, vi } from "vitest";
import { createBrowserAudioContext } from "../src/audio/audio-context-like";
import { FakeAudioContext } from "./fake-audio-context";

describe("createBrowserAudioContext", () => {
  it("resolves AudioContext from the provided host object and wraps node connections", () => {
    let created: FakeAudioContext | undefined;
    const capture = (instance: FakeAudioContext): void => {
      created = instance;
    };
    const resumeSpy = vi.fn<() => Promise<void>>(() => Promise.resolve());
    class HostAudioContext extends FakeAudioContext {
      constructor() {
        super("running");
        capture(this);
      }
      override readonly resume = resumeSpy;
    }

    const wrapped = createBrowserAudioContext({ AudioContext: HostAudioContext });
    expect(wrapped).not.toBeNull();
    if (wrapped === null || created === undefined) {
      throw new Error("Expected wrapped AudioContext from custom host");
    }

    expect(wrapped.state).toBe("running");
    const osc = wrapped.createOscillator();
    const gain = wrapped.createGain();
    osc.type = "triangle";
    osc.connect(gain);
    gain.connect(wrapped.destination);

    expect(created.oscillators[0]?.type).toBe("triangle");
    expect(created.oscillators[0]?.connections).toEqual([created.gains[0]]);
    expect(created.gains[0]?.connections).toEqual([created.destination]);

    void wrapped.resume();
    expect(resumeSpy).toHaveBeenCalledTimes(1);
  });

  it("returns null when the host lacks AudioContext or construction throws", () => {
    expect(createBrowserAudioContext({})).toBeNull();
    class ThrowingAudioContext extends FakeAudioContext {
      constructor() {
        super();
        throw new Error("blocked");
      }
    }
    expect(createBrowserAudioContext({ AudioContext: ThrowingAudioContext })).toBeNull();
  });
});
