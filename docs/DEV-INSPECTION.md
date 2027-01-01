# Interactive Dev Inspection & GPU Telemetry

`greyboxed` keeps the release `/` build minimal (canvas + reticle only, zero HUD, zero dev overlays). All interactive inspection tools load lazily on demand so they add **0 bytes** to the release entry bundle.

## 1. Opening the Dev Workbench (`window.__GREYBOXED_DEV__`)

Open or close the Dev Workbench in any of these ways:

- Press `` ` `` (Backquote) or `Ctrl+Shift+D`.
- Navigate to `/?dev=1` (or `/?dev=true`).
- Call `await window.__GREYBOXED_DEV__.open()`, `window.__GREYBOXED_DEV__.close()`, `await window.__GREYBOXED_DEV__.toggle()`, or check `window.__GREYBOXED_DEV__.isOpen()` from DevTools.

Force a specific render backend via query parameter when isolating driver or shader bugs:

- `/?renderer=webgpu&dev=1`
- `/?renderer=webgl2&dev=1`

## 2. Live Perf Telemetry (`Perf` toggle / `stats-gl`)

Inside the Dev Workbench left rail (under **Overlays**), toggle **Perf** (`data-testid="toggle-perf"`):

- Dynamically imports MIT-licensed `stats-gl` (`4.2.3`) into its own async chunk the first time **Perf** is enabled.
- Docks cleanly at **top-right** (`top: 14px; right: 14px`) with `pointer-events: none` so it never blocks camera orbiting or overlaps the top pill, left rail, or bottom-left inspector/status bar.
- **Toggling off** pauses per-frame hooks and hides the overlay DOM node.
- **Closing the Dev Workbench** calls `dispose()`, removes the injected DOM element, clears the view lifecycle reference, and removes window resize listeners cleanly.

### Backend GPU Timer Support

| Backend                                                    | Metrics shown                | Notes                                                                                                                                                                                                                                                                   |
| ---------------------------------------------------------- | ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| WebGL2 with `EXT_disjoint_timer_query_webgl2`              | `FPS`, `CPU`, `GPU`          | `stats-gl` initializes directly on the `WebGL2RenderingContext` (no monkey-patching of `renderer.render()`).                                                                                                                                                            |
| WebGL2 without timer queries (e.g. SwiftShader / headless) | `FPS`, `CPU` (`gpuMs: null`) | Degrades cleanly without throwing or logging extension errors.                                                                                                                                                                                                          |
| WebGPU (`three@0.188.0`)                                   | `FPS`, `CPU` (`gpuMs: null`) | Three.js r188 removed `renderer.info.render.timestamp` and `trackTimestamp` in favor of `GPUTimer`; `stats-gl@4.2.3` expects `info.render.timestamp`, so the monitor skips `stats.init(webgpuRenderer)` to avoid `NaN` GPU panels and un-restored `info.reset` patches. |

Programmatically, `@greyboxed/render-three` exposes `view.createPerfMonitor(container?)` and `createDevPerfMonitor(options)` returning `{ start(), begin(), end(), getSnapshot(), setVisible(visible), dispose() }`, where `getSnapshot()` returns `{ fps, cpuMs, gpuMs, backend }`.

## 3. Scene & Spatial Diagnostics (`inspectScene()` / `window.__GREYBOXED_SCENE_DIAGNOSTICS__`)

When running with `VITE_GAME_DEBUG=true` (enabled in local dev & Playwright runs), every rendered frame publishes `view.inspectScene()` to `window.__GREYBOXED_SCENE_DIAGNOSTICS__`:

```js
// Inspect active backend, tick, draw calls, triangles, camera pose, and entity grounding
window.__GREYBOXED_SCENE_DIAGNOSTICS__;
```

Key fields returned by `inspectScene()`:

- `backend`: `"webgpu"` or `"webgl2"`
- `tick`: latest simulation tick
- `drawCalls` / `triangles`: current-frame render counts
- `cameraPosition`: world-space camera position in meters
- `visibleEntityIds`: entities intersecting the camera frustum
- `entities[]`: per-entity `inFrustum`, `distanceToCameraMeters`, `groundClearanceMeters`, `boundingBoxSizeMeters`
- `framebuffer`: WebGL2 sampled pixel health (`isBlank`, `nonBackgroundRatio`, `luminanceVariance`), or `null` on WebGPU

Before blaming rendering for misplaced geometry or hovering actors, compare `entities[].groundClearanceMeters` against the sim layer via `pnpm check:determinism --json`.

## 4. Optional External Tooling

None of these tools are added to `package.json` or required for normal development.

### `threejs-devtools-mcp` (live scene graph & material inspection)

Register the MCP server via `npx` (no global install required):

```bash
# Claude Code
claude mcp add threejs-devtools-mcp -- npx -y threejs-devtools-mcp
```

Or add to your editor's MCP configuration (e.g. `.cursor/mcp.json`, Claude Desktop `claude_desktop_config.json`, or `~/.codeium/windsurf/mcp_config.json`):

```json
{
  "mcpServers": {
    "threejs-devtools-mcp": {
      "command": "npx",
      "args": ["-y", "threejs-devtools-mcp"]
    }
  }
}
```

Start the dev server (`pnpm dev`), keep the browser tab open, and prompt your agent to inspect scene hierarchy, lights, cameras, materials, or frame metrics live without littering source files with logs.

### `webgpu_inspector` (WebGPU frame capture & WGSL debugging)

Repository: <https://github.com/brendan-duncan/webgpu_inspector>

1. Install **WebGPU Inspector** from the Chrome Web Store, or clone the repo and load `extensions/chrome` unpacked at `chrome://extensions` with **Developer Mode** enabled.
2. Open the app with `/?renderer=webgpu&dev=1`.
3. Open DevTools (`F12` / `Cmd+Opt+I`) and select the **WebGPU Inspector** tab (refresh the page if it does not appear immediately).
4. Use **Inspect**, **Capture**, and **Record** to examine live WebGPU resources, render passes, bind groups, pipeline state, and WGSL shaders.

### `Spector.js` (WebGL2 frame capture)

For WebGL2-specific z-fighting, blend state, missing meshes, or GLSL shader issues, open `/?renderer=webgl2&dev=1` and capture a single frame with the Spector.js browser extension.
