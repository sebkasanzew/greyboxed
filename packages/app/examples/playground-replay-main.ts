import { DEFAULT_TICK_RATE, type LevelConfig } from "@greyboxed/contracts";
import {
  compareReplays,
  createDemoReplays,
  type ReplayComparison,
  ReplayTimelineSession,
} from "../src/replay-session";
import {
  bootInitialReplaySessions,
  computeReplayMaxTick,
  loadReplaySession,
  readPendingReplaySafe,
} from "./playground-replay-boot";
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

interface ReplayRuntimeState {
  sessionA: ReplayTimelineSession | undefined;
  sessionB: ReplayTimelineSession | undefined;
  comparison: ReplayComparison | undefined;
  currentTick: number;
  playTimerId: number | undefined;
  orbitYaw: number;
  orbitPitch: number;
}

function updateTickReadout(
  ui: ReturnType<typeof buildReplayUi>,
  state: ReplayRuntimeState,
  primarySession: ReplayTimelineSession,
  maxTick: number,
  snapA: ReturnType<ReplayTimelineSession["getSnapshotAt"]>,
): void {
  const hashA = primarySession.getHashAt(state.currentTick);
  const hashB = state.sessionB ? state.sessionB.getHashAt(state.currentTick) : "";
  const status = resolveStatus(state.sessionB !== undefined, hashA, hashB);
  const firstDiv = state.comparison ? state.comparison.firstDivergentTick : null;
  ui.statusBadge.textContent = status;
  ui.statusBadge.className = `ri-badge ${status.toLowerCase()}`;
  ui.btnJumpDiv.disabled = firstDiv === null;
  ui.activeEvents.textContent = formatEventsText(
    state.currentTick,
    primarySession.getEventsAt(state.currentTick),
  );
  renderHashSummary(ui.hashSummaryBody, state.currentTick, hashA, hashB, status, firstDiv);
  renderEntityDeltas(
    ui.entityDeltaBody,
    state.comparison ? state.comparison.entityDeltasAt(state.currentTick) : toSoloDeltas(snapA),
  );
  const { fullBuildMs, perTickStepMs, snapshotJsonBytesPerTick, keyframeSeekMs } =
    primarySession.metrics;
  const metrics = { fullBuildMs, perTickStepMs, snapshotJsonBytesPerTick, keyframeSeekMs };
  publishSpikeState({
    tick: state.currentTick,
    maxTick,
    firstDivergentTick: firstDiv,
    hashA,
    hashB,
    status,
    metrics,
  });
}

const noop = (): void => undefined;

async function initReplayPlayground(root: HTMLElement): Promise<void> {
  const ui = buildReplayUi(root);
  const { createReplayGhostView } = await import("@greyboxed/render-three");
  const createView = (level: LevelConfig) =>
    createReplayGhostView({ canvas: ui.canvas, level, backend: "webgl2" });

  const pending = readPendingReplaySafe();
  let viewLevelId = pending.initialLevel.id;
  let view = await createView(pending.initialLevel);
  let lastRender: () => void = noop;
  syncCanvasSize(ui.canvas, view);
  new ResizeObserver(() => {
    syncCanvasSize(ui.canvas, view);
    lastRender();
  }).observe(ui.canvas.parentElement ?? root);

  const live = createLiveRecorderController();
  const state: ReplayRuntimeState = {
    sessionA: undefined,
    sessionB: undefined,
    comparison: undefined,
    currentTick: 0,
    playTimerId: undefined,
    orbitYaw: 0.35,
    orbitPitch: 0.52,
  };
  const showError = (err: unknown): void => {
    ui.errorText.textContent = err instanceof Error ? err.message : String(err);
    ui.errorText.hidden = ui.errorText.textContent.length === 0;
  };
  const stopPlayback = (): void => {
    window.clearInterval(state.playTimerId);
    state.playTimerId = undefined;
    ui.btnPlay.textContent = "Play";
  };
  const renderTick = (nextTick: number): void => {
    if (!state.sessionA) return;
    const maxTick = computeReplayMaxTick(state.comparison, state.sessionA);
    state.currentTick = Math.max(0, Math.min(maxTick, Math.floor(nextTick)));
    [ui.scrubber.max, ui.scrubber.value] = [String(maxTick), String(state.currentTick)];
    ui.tickLabel.textContent = `${String(state.currentTick)} / ${String(maxTick)}`;
    const snapA = state.sessionA.getSnapshotAt(state.currentTick);
    const snapB = state.sessionB?.getSnapshotAt(state.currentTick);
    view.applyReplayFrame({
      primary: snapA,
      ...(snapB ? { ghost: snapB } : {}),
      orbitYaw: state.orbitYaw,
      orbitPitch: state.orbitPitch,
    });
    updateTickReadout(ui, state, state.sessionA, maxTick, snapA);
  };
  lastRender = (): void => renderTick(state.currentTick);
  const applySessions = async (
    nextA: ReplayTimelineSession,
    nextB?: ReplayTimelineSession,
  ): Promise<void> => {
    stopPlayback();
    ui.errorText.textContent = "";
    ui.errorText.hidden = true;
    if (nextA.level.id !== viewLevelId) {
      view.dispose();
      view = await createView(nextA.level);
      viewLevelId = nextA.level.id;
      syncCanvasSize(ui.canvas, view);
    }
    [state.sessionA, state.sessionB] = [nextA, nextB];
    state.comparison = nextB ? compareReplays(nextA, nextB) : undefined;
    const ghostPath = nextB ? extractPlayerPath(nextB.snapshots) : [];
    view.setTrajectories(extractPlayerPath(nextA.snapshots), ghostPath);
    renderEventMarkers(
      ui.eventStrip,
      nextA.allEvents,
      computeReplayMaxTick(state.comparison, state.sessionA),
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
    await applySessions(a, b);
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
        void loadReplaySession(recorded)
          .then((s) => applySessions(s, state.sessionA))
          .catch(showError);
      }
      return;
    }
    stopPlayback();
    ui.btnRecord.textContent = "Finish & Inspect Run";
    view.setTrajectories([], []);
    void live
      .start((snapshot, liveTick) => {
        view.applyReplayFrame({
          primary: snapshot,
          orbitYaw: state.orbitYaw,
          orbitPitch: state.orbitPitch,
        });
        ui.tickLabel.textContent = `REC Tick ${String(liveTick)}`;
      })
      .catch(showError);
  };
  const togglePlay = (): void => {
    if (state.playTimerId !== undefined) {
      stopPlayback();
      return;
    }
    ui.btnPlay.textContent = "Pause";
    state.playTimerId = window.setInterval(() => {
      const max = computeReplayMaxTick(state.comparison, state.sessionA);
      renderTick(state.currentTick >= max ? 0 : state.currentTick + 1);
    }, 1000 / DEFAULT_TICK_RATE);
  };

  ui.btnDemo.addEventListener("click", () => void loadDemo().catch(showError));
  ui.btnRecord.addEventListener("click", toggleLiveRecord);
  ui.btnClearB.addEventListener(
    "click",
    () => state.sessionA && void applySessions(state.sessionA),
  );
  ui.btnExportA.addEventListener("click", () => {
    if (state.sessionA) downloadReplayJson(state.sessionA.replay, "greyboxed-replay-a.replay.json");
  });
  bindImport(
    ui.inputImportA,
    (s) => void applySessions(s, state.sessionB),
    showError,
    loadReplaySession,
  );
  bindImport(
    ui.inputImportB,
    (s) => state.sessionA && void applySessions(state.sessionA, s),
    showError,
    loadReplaySession,
  );
  ui.scrubber.addEventListener("input", () => scrubTo(Number(ui.scrubber.value)));
  ui.btnStart.addEventListener("click", () => scrubTo(0));
  ui.btnPrev.addEventListener("click", () => scrubTo(state.currentTick - 1));
  ui.btnNext.addEventListener("click", () => scrubTo(state.currentTick + 1));
  ui.btnPlay.addEventListener("click", togglePlay);
  ui.btnJumpDiv.addEventListener("click", () => {
    const target = state.comparison?.firstDivergentTick;
    if (typeof target === "number") scrubTo(target);
  });
  ui.canvas.addEventListener("pointermove", (ev) => {
    if ((ev.buttons & 1) === 1) {
      state.orbitYaw -= ev.movementX * 0.006;
      state.orbitPitch = Math.max(0.15, Math.min(1.4, state.orbitPitch + ev.movementY * 0.006));
      renderTick(state.currentTick);
    }
  });
  await bootInitialReplaySessions(pending, applySessions, loadDemo, showError);
}

const appRoot = document.querySelector<HTMLElement>("#app");
if (appRoot !== null) void initReplayPlayground(appRoot);
