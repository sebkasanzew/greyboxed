import {
  type HtmlSurfaceMode,
  type HtmlSurfaceSource,
  HtmlSurfaceSpecSchema,
} from "@greyboxed/contracts";
import { createHtmlSurfaceShowcaseView } from "@greyboxed/render-three";
import { createHtmlSurfaceHost, type HtmlSurfaceHost } from "@greyboxed/ui";

type SourceKind = "inline" | "same-origin" | "cross-origin";

const INLINE_TV_HTML = `
  <div class="inline-tv">
    <div>
      <span class="badge">interactive HTML Surface</span>
      <h2>greyboxed 3D-TV</h2>
      <p>Click buttons or type below directly on the 3D screen plane.</p>
    </div>
    <div class="tv-row">
      <button type="button" class="tv-btn" data-surface-action="increment" data-testid="tv-increment-btn">
        +1 Channel
      </button>
      <button type="button" class="tv-btn" data-surface-action="reset" data-testid="tv-reset-btn">
        Reset
      </button>
      <span class="tv-count" data-testid="tv-count">Count: 0</span>
    </div>
    <div class="tv-row">
      <input
        type="text"
        class="tv-input"
        placeholder="Type note on the 3D screen..."
        data-surface-action="note"
        data-testid="tv-note-input"
      />
    </div>
  </div>
`;

function buildSource(kind: SourceKind): HtmlSurfaceSource {
  if (kind === "same-origin") {
    return {
      kind: "iframe",
      url: "/examples/tv-app.html",
      title: "Same-Origin TV Web App",
      sandbox: "allow-scripts allow-same-origin",
    };
  }
  if (kind === "cross-origin") {
    return {
      kind: "iframe",
      url: "https://example.com/",
      title: "Cross-Origin Example Embed",
      sandbox: "allow-scripts",
    };
  }
  return { kind: "inline", html: INLINE_TV_HTML };
}

function getEl(selector: string): HTMLElement {
  const found = document.querySelector<HTMLElement>(selector);
  if (found === null) throw new Error(`Missing required showcase element: ${selector}`);
  return found;
}

function nextChannelCount(
  event: { readonly eventType: string; readonly action: string },
  current: number,
): number {
  if (event.eventType !== "click") return current;
  if (event.action === "increment") return current + 1;
  if (event.action === "reset") return 0;
  return current;
}

function syncPressed(
  buttons: NodeListOf<HTMLButtonElement>,
  attr: "source" | "mode",
  active: string,
): void {
  for (const btn of buttons) {
    btn.setAttribute("aria-pressed", String(btn.dataset[attr] === active));
  }
}

function bindShowcaseControls(handlers: {
  readonly onSource: (source: SourceKind) => void;
  readonly onMode: (mode: HtmlSurfaceMode) => void;
  readonly onToggleOrbit: () => boolean;
}): void {
  const sourceBtns = document.querySelectorAll<HTMLButtonElement>("button[data-source]");
  const modeBtns = document.querySelectorAll<HTMLButtonElement>("button[data-mode]");
  const orbitBtn = document.querySelector<HTMLButtonElement>("button[data-orbit-toggle]");

  for (const btn of sourceBtns) {
    btn.addEventListener("click", () => {
      const next = btn.dataset["source"];
      if (next === "inline" || next === "same-origin" || next === "cross-origin") {
        syncPressed(sourceBtns, "source", next);
        handlers.onSource(next);
      }
    });
  }
  for (const btn of modeBtns) {
    btn.addEventListener("click", () => {
      const next = btn.dataset["mode"];
      if (next === "auto" || next === "css3d") {
        syncPressed(modeBtns, "mode", next);
        handlers.onMode(next);
      }
    });
  }
  orbitBtn?.addEventListener("click", () => {
    orbitBtn.setAttribute("aria-pressed", String(handlers.onToggleOrbit()));
  });
}

async function main(): Promise<void> {
  const stage = getEl("#stage");
  const canvas = document.querySelector<HTMLCanvasElement>("#tv-canvas");
  if (canvas === null) throw new Error("Missing required showcase element: #tv-canvas");
  const modeBadge = getEl("[data-testid='surface-mode-badge']");
  const fallbackBadge = getEl("[data-testid='surface-fallback-badge']");
  const backendBadge = getEl("[data-testid='surface-backend-badge']");
  const actionBadge = getEl("[data-testid='surface-action-badge']");

  const initialSpec = HtmlSurfaceSpecSchema.parse({
    id: "tv-main",
    position: { x: 0, y: 1.4, z: 0 },
    widthMeters: 2.56,
    heightMeters: 1.44,
    pixelWidth: 640,
    pixelHeight: 360,
    source: buildSource("inline"),
    mode: "css3d",
    interactive: true,
  });

  const view = await createHtmlSurfaceShowcaseView({ canvas, spec: initialSpec, backend: "auto" });
  backendBadge.textContent = `backend: ${view.backend}`;

  let sourceKind: SourceKind = "inline";
  let modePref: HtmlSurfaceMode = "css3d";
  let orbitEnabled = false;
  let channelCount = 0;
  let actionCount = 0;
  let surfaceHost: HtmlSurfaceHost | null = null;

  const updateBadges = (host: HtmlSurfaceHost): void => {
    modeBadge.textContent = `mode: ${host.resolution.activeMode}`;
    fallbackBadge.textContent = `fallback: ${host.resolution.fallbackReason ?? "none"}`;
    actionBadge.textContent = `actions: ${String(actionCount)}`;
  };

  const mountSurface = (): void => {
    surfaceHost?.dispose();
    const spec = HtmlSurfaceSpecSchema.parse({
      ...initialSpec,
      source: buildSource(sourceKind),
      mode: modePref,
    });
    // The 3D-TV showcase mounts via HtmlSurfaceHost's DOM/CSS3D path rather than
    // wiring THREE.HTMLTexture directly onto the screen material (even though
    // three@0.188.0 exports HTMLTexture), keeping inline, same-origin iframe, and
    // cross-origin iframe modes consistent across browsers and headless CI.
    const host = createHtmlSurfaceHost({
      root: stage,
      canvas,
      spec,
      backend: view.backend,
      onSurfaceAction: (event) => {
        actionCount += 1;
        channelCount = nextChannelCount(event, channelCount);
        const countEl = host.element.querySelector("[data-testid='tv-count']");
        if (countEl !== null) countEl.textContent = `Count: ${String(channelCount)}`;
        view.setScreenColor(channelCount % 2 === 0 ? 0x09111f : 0x0f253c);
        updateBadges(host);
      },
    });
    surfaceHost = host;
    updateBadges(host);
  };

  bindShowcaseControls({
    onSource: (next) => {
      sourceKind = next;
      mountSurface();
    },
    onMode: (next) => {
      modePref = next;
      mountSurface();
    },
    onToggleOrbit: () => {
      orbitEnabled = !orbitEnabled;
      if (!orbitEnabled) view.setOrbitAngle(0);
      return orbitEnabled;
    },
  });

  let width = Math.max(stage.clientWidth, 1);
  let height = Math.max(stage.clientHeight, 1);
  const resize = (): void => {
    width = Math.max(stage.clientWidth, 1);
    height = Math.max(stage.clientHeight, 1);
    view.resize(width, height);
  };
  resize();
  mountSurface();
  const observer = new ResizeObserver(resize);
  observer.observe(stage);

  const startMs = performance.now();
  let rafId = 0;
  const tick = (nowMs: number): void => {
    if (orbitEnabled) {
      view.setOrbitAngle(Math.sin(((nowMs - startMs) / 1000) * 0.35) * 0.22);
    }
    surfaceHost?.updateTransform(view.renderAndComputeTransforms(width, height));
    rafId = window.requestAnimationFrame(tick);
  };
  rafId = window.requestAnimationFrame(tick);

  window.addEventListener("beforeunload", () => {
    window.cancelAnimationFrame(rafId);
    observer.disconnect();
    surfaceHost?.dispose();
    view.dispose();
  });
}

void main();
