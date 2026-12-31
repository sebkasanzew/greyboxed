import { DEFAULT_LEVEL_CONFIG, DEFAULT_TICK_RATE } from "@greyboxed/contracts";
import {
  bindImport,
  createLiveRecorderController,
  downloadReplayJson,
  extractPlayerPath,
  formatEventsText,
  publishSpikeState,
  resolveStatus,
  syncCanvasSize,
  toSoloDeltas,
} from "./playground-replay-io";
import {
  buildReplayUi,
  renderEntityDeltas,
  renderEventMarkers,
  renderHashSummary,
  renderMetrics,
} from "./playground-replay-ui";
import {
  compareReplays,
  createDemoReplays,
  type ReplayComparison,
  ReplayTimelineSession,
} from "./replay-session";

const loadSession = (replay: Parameters<typeof ReplayTimelineSession.create>[0]) =>
  ReplayTimelineSession.create(replay);

function computeMaxTick(
  comparison: ReplayComparison | undefined,
  sessionA: ReplayTimelineSession | undefined,
): number {
  if (comparison) {
    return comparison.maxTick;
  }
  return sessionA ? sessionA.maxTick : 0;
}

async function initReplayPlayground(root: HTMLElement): Promise<void> {
  const ui = buildReplayUi(root);
  const { createReplayGhostView } = await import("@greyboxed/render-three");
  const view = await createReplayGhostView({
    canvas: ui.canvas,
    level: DEFAULT_LEVEL_CONFIG,
    backend: "webgl2",
  });

  syncCanvasSize(ui.canvas, view);
  new ResizeObserver(() => syncCanvasSize(ui.canvas, view)).observe(
    ui.canvas.parentElement ?? root,
  );

  const live = createLiveRecorderController();
  let sessionA: ReplayTimelineSession | undefined;
  let sessionB: ReplayTimelineSession | undefined;
  let comparison: ReplayComparison | undefined;
  let currentTick = 0;
  let playTimerId: number | undefined;
  let orbitYaw = 0.35;
  let orbitPitch = 0.52;

  const showError = (err: unknown): void => {
    ui.errorText.textContent = err instanceof Error ? err.message : String(err);
  };

  const stopPlayback = (): void => {
    window.clearInterval(playTimerId);
    playTimerId = undefined;
    ui.btnPlay.textContent = "Play";
  };

  const updateTickReadout = (
    primarySession: ReplayTimelineSession,
    maxTick: number,
    snapA: ReturnType<ReplayTimelineSession["getSnapshotAt"]>,
  ): void => {
    const hashA = primarySession.getHashAt(currentTick);
    const hashB = sessionB ? sessionB.getHashAt(currentTick) : "";
    const status = resolveStatus(sessionB !== undefined, hashA, hashB);
    const firstDiv = comparison ? comparison.firstDivergentTick : null;
    ui.statusBadge.textContent = status;
    ui.statusBadge.className = `badge ${status.toLowerCase()}`;
    ui.btnJumpDiv.disabled = firstDiv === null;
    ui.activeEvents.textContent = formatEventsText(
      currentTick,
      primarySession.getEventsAt(currentTick),
    );
    renderHashSummary(ui.hashSummaryBody, currentTick, hashA, hashB, status, firstDiv);
    renderEntityDeltas(
      ui.entityDeltaBody,
      comparison ? comparison.entityDeltasAt(currentTick) : toSoloDeltas(snapA),
    );
    const { fullBuildMs, perTickStepMs, snapshotJsonBytesPerTick, keyframeSeekMs } =
      primarySession.metrics;
    publishSpikeState({
      tick: currentTick,
      maxTick,
      firstDivergentTick: firstDiv,
      hashA,
      hashB,
      status,
      metrics: { fullBuildMs, perTickStepMs, snapshotJsonBytesPerTick, keyframeSeekMs },
    });
  };

  const renderTick = (nextTick: number): void => {
    if (!sessionA) {
      return;
    }
    const maxTick = computeMaxTick(comparison, sessionA);
    currentTick = Math.max(0, Math.min(maxTick, Math.floor(nextTick)));
    ui.scrubber.max = String(maxTick);
    ui.scrubber.value = String(currentTick);
    ui.tickLabel.textContent = `Tick ${String(currentTick)} / ${String(maxTick)}`;
    const snapA = sessionA.getSnapshotAt(currentTick);
    const snapB = sessionB?.getSnapshotAt(currentTick);
    view.applyReplayFrame({
      primary: snapA,
      ...(snapB ? { ghost: snapB } : {}),
      orbitYaw,
      orbitPitch,
    });
    updateTickReadout(sessionA, maxTick, snapA);
  };

  const applySessions = (nextA: ReplayTimelineSession, nextB?: ReplayTimelineSession): void => {
    stopPlayback();
    ui.errorText.textContent = "";
    sessionA = nextA;
    sessionB = nextB;
    comparison = nextB ? compareReplays(nextA, nextB) : undefined;
    view.setTrajectories(
      extractPlayerPath(nextA.snapshots),
      nextB ? extractPlayerPath(nextB.snapshots) : [],
    );
    renderEventMarkers(
      ui.eventStrip,
      nextA.allEvents,
      computeMaxTick(comparison, sessionA),
      renderTick,
    );
    renderMetrics(ui.metricsBody, nextA.metrics);
    renderTick(0);
  };

  const loadDemo = async (): Promise<void> => {
    const demo = createDemoReplays();
    const [a, b] = await Promise.all([
      ReplayTimelineSession.create(demo.baseline),
      ReplayTimelineSession.create(demo.candidate),
    ]);
    applySessions(a, b);
  };

  const scrubTo = (targetTick: number): void => {
    stopPlayback();
    renderTick(targetTick);
  };

  const toggleLiveRecord = (): void => {
    if (live.active) {
      ui.btnRecord.textContent = "Live Record";
      const recorded = live.finish();
      if (recorded) {
        void ReplayTimelineSession.create(recorded)
          .then((s) => applySessions(s, sessionA))
          .catch(showError);
      }
      return;
    }
    stopPlayback();
    ui.btnRecord.textContent = "Finish & Inspect Run";
    view.setTrajectories([], []);
    void live
      .start((snapshot, liveTick) => {
        view.applyReplayFrame({ primary: snapshot, orbitYaw, orbitPitch });
        ui.tickLabel.textContent = `REC Tick ${String(liveTick)}`;
      })
      .catch(showError);
  };

  const togglePlay = (): void => {
    if (playTimerId !== undefined) {
      stopPlayback();
      return;
    }
    ui.btnPlay.textContent = "Pause";
    playTimerId = window.setInterval(() => {
      renderTick(currentTick >= computeMaxTick(comparison, sessionA) ? 0 : currentTick + 1);
    }, 1000 / DEFAULT_TICK_RATE);
  };

  ui.btnDemo.addEventListener("click", () => void loadDemo().catch(showError));
  ui.btnRecord.addEventListener("click", toggleLiveRecord);
  ui.btnClearB.addEventListener("click", () => sessionA && applySessions(sessionA));
  ui.btnExportA.addEventListener(
    "click",
    () => sessionA && downloadReplayJson(sessionA.replay, "greyboxed-replay-a.json"),
  );
  bindImport(ui.inputImportA, (s) => applySessions(s, sessionB), showError, loadSession);
  bindImport(
    ui.inputImportB,
    (s) => sessionA && applySessions(sessionA, s),
    showError,
    loadSession,
  );
  ui.scrubber.addEventListener("input", () => scrubTo(Number(ui.scrubber.value)));
  ui.btnPrev.addEventListener("click", () => scrubTo(currentTick - 1));
  ui.btnNext.addEventListener("click", () => scrubTo(currentTick + 1));
  ui.btnPlay.addEventListener("click", togglePlay);
  ui.btnJumpDiv.addEventListener("click", () => {
    const target = comparison?.firstDivergentTick;
    if (typeof target === "number") {
      scrubTo(target);
    }
  });
  ui.canvas.addEventListener("pointermove", (ev) => {
    if ((ev.buttons & 1) === 1) {
      orbitYaw -= ev.movementX * 0.006;
      orbitPitch = Math.max(0.15, Math.min(1.4, orbitPitch + ev.movementY * 0.006));
      renderTick(currentTick);
    }
  });

  await loadDemo();
}

const appRoot = document.querySelector<HTMLElement>("#app");
if (appRoot !== null) {
  void initReplayPlayground(appRoot);
}
