# Hoist Runtime, UI, and Workbench Packages and Add HTML Surface

Runtime orchestration (`audio/`, `bridge/`, input sources, replay/rollback helpers, and `bootstrapGreyboxedApp`), `@ui-sdk` adapters, and the lazily loaded **Dev Workbench** (including glTF level I/O and spatial lint) are hoisted out of `packages/app` into three private workspace packages: `@greyboxed/ui`, `@greyboxed/runtime`, and `@greyboxed/workbench`. This leaves `packages/app` as a thin consumer shell and keeps the workspace dependency graph strictly acyclic.

In the same pass, **HTML Surface** is introduced across `@greyboxed/contracts` (`HtmlSurfaceSpec`), `@greyboxed/render-three` (`HtmlSurfacePlane` projection and texture-sync helpers), and `@greyboxed/ui` (`detectHtmlInCanvasCapabilities`, `resolveHtmlSurfaceMode`, CSS3D overlay, and `createHtmlSurfaceHost`) so live interactive web content (such as an in-world screen or 3D-TV) renders onto 3D planes with full mouse, touch, and keyboard interactivity while influencing the **Simulation** only through **Input Frames**.

## Workspace Dependency DAG

- `contracts` -> `[]` (pure Zod v4 schemas, types, and math units; zero DOM, zero Three.js)
- `sim` -> `["contracts"]` (only package permitted to depend on Rapier WASM)
- `render-three` -> `["contracts"]` (only package permitted to depend on `three`)
- `ui` -> `["contracts", "render-three"]` (`@ui-sdk/core`, `@ui-sdk/web`, semantic overlays, and **HTML Surface** host)
- `runtime` -> `["contracts", "sim", "render-three"]` (zero `@ui-sdk/*` dependency; audio, worker bridge, input sources, replay/rollback, and `bootstrapGreyboxedApp`)
- `workbench` -> `["contracts", "render-three", "runtime", "ui"]` (`@gltf-transform/core`, `@ui-sdk/web`, glTF level round-trip, spatial lint, and lazily mounted **Dev Workbench**)
- `app` -> `["contracts", "sim", "render-three", "runtime", "ui", "workbench"]` (thin starter consumer, level catalog, and optional examples)
- `examples` -> `["contracts", "sim", "render-three", "runtime", "ui", "workbench", "app"]`

## HTML Surface Design

- **Primary path (Chrome 157 HTML-in-Canvas):** Inline HTML subtrees and same-origin `<iframe>` elements mount inside `<canvas content="drawable">` as `<div drawable>`. On each frame, `HtmlSurfacePlane.computeCanvasTransform()` updates `canvas.updateElementGeometry(element, { canvasTransform })`, and `syncCanvasTexture()` updates WebGPU (`drawElementImageToTexture`) or WebGL2 (`texElementSubImage2D`) textures when the browser exposes those APIs. This allows in-world screens to sit naturally inside the 3D render pass (occluded by 3D geometry and lit/shaded by the scene) while preserving native DOM focus, hit-testing, accessibility, and mouse/touch/keyboard input.
- **Automatic fallback (camera-synced CSS3D):** Cross-origin `<iframe>` sources cannot be rasterized into canvas textures by browser security policy, and non-Chromium browsers (or older Chromium releases) do not expose HTML-in-Canvas APIs. `resolveHtmlSurfaceMode()` automatically selects `"css3d"` with a structured `fallbackReason` (`"cross-origin-iframe"` or `"html-in-canvas-unsupported"`). The CSS3D layer aligns the DOM subtree with the Three.js camera using `perspective(...) matrix3d(...)` and toggles pointer events based on `interactive`, visibility, and camera-facing direction.
- **Simulation boundary:** `HtmlSurfaceSpec` contains only validated geometry, pixel dimensions, source descriptor, mode preference, and interactivity flags. DOM events emitted by a surface never mutate physics state directly; callers opt into an `onSurfaceAction` callback that translates intent into **Input Frames**.

## Considered Options

- **Keep runtime, UI, and workbench inside `packages/app`:** simpler short-term, but blocks packaging the reusable framework layers cleanly and blurs release vs. dev seams.
- **Allow `@greyboxed/runtime` to depend on `@greyboxed/ui`:** avoids a minimal workbench host interface, but pulls `@ui-sdk/*` into the core runtime and violates release bundle isolation.
- **Use CSS3D exclusively for HTML Surfaces:** works everywhere for floating overlays, but cannot participate in WebGPU/WebGL2 depth occlusion or screen-space effects on supporting Chromium builds.
- **Use HTML-in-Canvas exclusively without fallback:** breaks completely on Firefox, Safari, older Chromium, and all cross-origin `<iframe>` embeds.

## Consequences

- `@greyboxed/ui`, `@greyboxed/runtime`, and `@greyboxed/workbench` stay `private: true` internal workspaces in this PR while preserving ADR 0003 boundaries (`three` only in `render-three`, Rapier only in `sim`). A follow-up packaging PR bundles the public surface into `@sebkas/greyboxed@0.1.0`.
- `packages/app` keeps release `/` free of `@ui-sdk/web` and `@gltf-transform/core` by passing a lazy `loadWorkbench: () => import("@greyboxed/workbench").then((m) => m.mountDevWorkbench)` callback into `bootstrapGreyboxedApp`.
- `fallow.config.ts` and `rules/no-native-select-ts.yml` enforce the new acyclic zones and AST rules without weakening any existing guardrail or bundle budget.
- The 3D-TV showcase at `/examples/html-surface.html` exercises inline, same-origin `<iframe>`, and cross-origin `<iframe>` modes end-to-end with live input verification in Playwright. It mounts through `createHtmlSurfaceHost`'s DOM/CSS3D path rather than wiring `THREE.HTMLTexture` directly onto the screen material (although `three@0.188.0` exports `HTMLTexture` for future direct texture integration).
