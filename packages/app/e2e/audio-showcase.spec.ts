import { expect, type Page, test } from "@playwright/test";

interface AudioProbeState {
  contexts: number;
  state: string;
  peak: number;
  leftPeak: number;
  rightPeak: number;
}

declare global {
  interface Window {
    __AUDIO_PROBE__?: AudioProbeState;
  }
}

function trackErrors(page: Page): { consoleErrors: string[]; pageErrors: string[] } {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  page.on("pageerror", (err) => pageErrors.push(err.message));
  return { consoleErrors, pageErrors };
}

async function installAudioProbe(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const state: AudioProbeState = {
      contexts: 0,
      state: "none",
      peak: 0,
      leftPeak: 0,
      rightPeak: 0,
    };
    window["__AUDIO_PROBE__"] = state;
    const Orig = window.AudioContext;
    if (typeof Orig !== "function") return;
    const Wrapped = new Proxy(Orig, {
      construct(target, args, newTarget) {
        const ctx: AudioContext = Reflect.construct(target, args, newTarget);
        state.contexts += 1;
        state.state = ctx.state;
        const splitter = ctx.createChannelSplitter(2);
        const left = ctx.createAnalyser();
        const right = ctx.createAnalyser();
        left.fftSize = 256;
        right.fftSize = 256;
        const buf = new Float32Array(new ArrayBuffer(256 * 4));
        const readMax = (a: AnalyserNode): number => {
          a.getFloatTimeDomainData(buf);
          let max = 0;
          for (const v of buf) max = Math.max(max, Math.abs(v));
          return max;
        };
        let tapped = false;
        const tick = (): void => {
          state.state = ctx.state;
          if (tapped && ctx.state === "running") {
            const l = readMax(left);
            const r = readMax(right);
            state.leftPeak = Math.max(state.leftPeak, l);
            state.rightPeak = Math.max(state.rightPeak, r);
            state.peak = Math.max(state.peak, l, r);
          }
          if (ctx.state !== "closed") window.requestAnimationFrame(tick);
        };
        window.requestAnimationFrame(tick);
        const origConnect: unknown = Object.getOwnPropertyDescriptor(
          AudioNode.prototype,
          "connect",
        )?.value;
        if (typeof origConnect === "function") {
          const connectFn = origConnect;
          function patched(this: AudioNode, d: AudioNode, o?: number, i?: number): AudioNode;
          function patched(this: AudioNode, d: AudioParam, o?: number): void;
          function patched(
            this: AudioNode,
            d: AudioNode | AudioParam,
            o?: number,
            i?: number,
          ): AudioNode | void {
            if (d === ctx.destination && !tapped && this.context === ctx) {
              tapped = true;
              Reflect.apply(connectFn, this, [splitter]);
              Reflect.apply(connectFn, splitter, [left, 0, 0]);
              Reflect.apply(connectFn, splitter, [right, 1, 0]);
            }
            if (d instanceof AudioParam) {
              Reflect.apply(connectFn, this, [d, o]);
              return;
            }
            const res: unknown = Reflect.apply(connectFn, this, [d, o, i]);
            return res instanceof AudioNode ? res : d;
          }
          AudioNode.prototype.connect = patched;
        }
        return ctx;
      },
    });
    Object.defineProperty(window, "AudioContext", {
      value: Wrapped,
      writable: true,
      configurable: true,
    });
  });
}

async function readProbe(page: Page): Promise<AudioProbeState> {
  return page.evaluate(
    () =>
      window["__AUDIO_PROBE__"] ?? {
        contexts: -1,
        state: "missing",
        peak: 0,
        leftPeak: 0,
        rightPeak: 0,
      },
  );
}

async function measureHrtfPan(
  page: Page,
  x: number,
): Promise<{ leftRms: number; rightRms: number }> {
  return page.evaluate(async (sourceX) => {
    const sr = 44_100;
    const offline = Reflect.construct<[number, number, number], OfflineAudioContext>(
      window.OfflineAudioContext,
      [2, Math.floor(sr * 0.25), sr],
    );
    const panner = offline.createPanner();
    panner.panningModel = "HRTF";
    panner.distanceModel = "inverse";
    panner.refDistance = 4;
    panner.positionX.setValueAtTime(sourceX, 0);
    panner.positionY.setValueAtTime(1.5, 0);
    panner.positionZ.setValueAtTime(-1.5, 0);
    offline.listener.positionX.setValueAtTime(0, 0);
    offline.listener.positionY.setValueAtTime(1.5, 0);
    offline.listener.positionZ.setValueAtTime(0, 0);
    offline.listener.forwardZ.setValueAtTime(-1, 0);
    offline.listener.upY.setValueAtTime(1, 0);
    const osc = offline.createOscillator();
    osc.frequency.setValueAtTime(587.33, 0);
    osc.connect(panner);
    panner.connect(offline.destination);
    osc.start(0);
    osc.stop(0.24);
    const buf = await offline.startRendering();
    const chL = buf.getChannelData(0);
    const chR = buf.getChannelData(1);
    let sumL = 0;
    let sumR = 0;
    for (let i = 0; i < chL.length; i += 1) {
      sumL += (chL[i] ?? 0) ** 2;
      sumR += (chR[i] ?? 0) ** 2;
    }
    return { leftRms: Math.sqrt(sumL / chL.length), rightRms: Math.sqrt(sumR / chR.length) };
  }, x);
}

test("Dev Workbench Audio is lazy on load, unlocks on Test 3D Sound with real peak > 0.1", async ({
  page,
}) => {
  const { consoleErrors, pageErrors } = trackErrors(page);
  await installAudioProbe(page);

  await page.goto("/?dev=1");
  await expect(page.getByTestId("workbench-root")).toBeVisible({ timeout: 10_000 });
  const rail = page.getByTestId("island-rail-body");
  const audioLabel = rail.getByTestId("audio-status-label");
  expect((await readProbe(page)).contexts).toBe(0);

  await rail.getByTestId("btn-test-audio").click();
  await expect.poll(async () => (await readProbe(page)).contexts).toBe(1);
  await expect.poll(async () => (await readProbe(page)).state).toBe("running");
  await expect
    .poll(async () => (await readProbe(page)).peak, { timeout: 5_000 })
    .toBeGreaterThan(0.1);
  await expect(audioLabel).toHaveText(/^(Playing L→C→R…|On)$/);

  await rail.getByTestId("toggle-audio-mute").click();
  await expect(audioLabel).toHaveText("Muted");
  await rail.getByTestId("toggle-audio-mute").click();
  await expect(audioLabel).toHaveText(/^(Playing L→C→R…|On)$/);

  await page.getByTestId("select-level-trigger").click();
  await page.getByTestId("select-level-option-acoustic-courtyard").click();
  await expect(page.getByTestId("select-level-trigger")).toContainText("Acoustic Courtyard");
  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});

test("Audio Soundboard is lazy, renders live stereo peak > 0.1, and verifies HRTF L/R panning", async ({
  page,
}) => {
  const { consoleErrors, pageErrors } = trackErrors(page);
  await installAudioProbe(page);

  await page.goto("/examples/audio-showcase.html");
  await expect(page.getByRole("heading", { name: "3D Spatial Audio Soundboard" })).toBeVisible();
  await expect(page.getByRole("link", { name: "← Back to Game" })).toBeVisible();
  await expect(page.getByRole("link", { name: "← Dev Workbench" })).toBeVisible();
  await expect(page.getByRole("link", { name: "KilledByAPixel/ZzFX" })).toBeVisible();
  expect((await readProbe(page)).contexts).toBe(0);

  await page.getByTestId("btn-spatial-sweep").click();
  await expect(page.getByTestId("cue-log")).toContainText("Left → Center → Right");
  await expect.poll(async () => (await readProbe(page)).contexts).toBe(1);
  await expect.poll(async () => (await readProbe(page)).state).toBe("running");
  await expect
    .poll(async () => (await readProbe(page)).peak, { timeout: 5_000 })
    .toBeGreaterThan(0.1);

  await page.getByTestId("btn-orbit-beacon").click();
  await expect(page.getByTestId("btn-orbit-beacon")).toHaveText("Stop Orbit");
  await page.getByTestId("btn-orbit-beacon").click();
  await expect(page.getByTestId("btn-orbit-beacon")).toHaveText("Orbiting Beacon");

  const left = await measureHrtfPan(page, -6);
  const right = await measureHrtfPan(page, 6);
  expect(left.leftRms).toBeGreaterThan(left.rightRms * 1.4);
  expect(right.rightRms).toBeGreaterThan(right.leftRms * 1.4);

  await page.getByTestId("btn-cue-reset").click();
  await expect(page.getByTestId("cue-log")).toContainText("Played Reset");
  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});
