---

name: visual-debug
description: Diagnosing 3D rendering, shader, camera, lighting, material, or blank-canvas visual bugs across WebGPU and WebGL2 backends.
---

Pair this workflow with the `render-adapter` skill (`.agents/skills/render-adapter/SKILL.md`) when modifying `@greyboxed/render-three` or any `RenderViewPort` adapter. Keep `@greyboxed/render-three` as the sole owner of `three` imports.

## 1. Reproduce & Capture Runtime State

1. Confirm zero console/page errors and capture the active backend (`?renderer=webgpu` vs `?renderer=webgl2`).
2. Open the Dev Workbench via `` ` ``, `Ctrl+Shift+D`, `/?dev=1`, or `await window.__GREYBOXED_DEV__.open()`, and toggle **Perf** (`stats-gl`, lazily loaded at top-right) to check live FPS, CPU ms, and WebGL2 GPU ms (note: see `docs/DEV-INSPECTION.md` for Three.js r188 WebGPU timestamp fallback details).
3. Inspect `window.__GREYBOXED_SCENE_DIAGNOSTICS__` (from `view.inspectScene()` when `VITE_GAME_DEBUG=true`) for `drawCalls`, `triangles`, `visibleEntityIds`, `groundClearanceMeters`, and WebGL2 `framebuffer.isBlank`.
4. Compare against the `sim` layer first: if entity coordinates or grounding look wrong, run `pnpm check:determinism --json` and inspect snapshots via the `sim-change` / `replay-debugging` skills before blaming the renderer.

## 2. Choose the Right Inspection Tool

Full setup commands and caveats live in `docs/DEV-INSPECTION.md`.

- **Built-in perf overlay (`Perf` / `stats-gl`)**: Toggle **Perf** in the Dev Workbench left rail for low-overhead FPS/CPU/GPU readout with 0 bytes added to release `/`.
- **Live scene graph & materials (`threejs-devtools-mcp`)**: Connect a coding agent via `npx -y threejs-devtools-mcp` to inspect scene hierarchy, camera frustum/pose, transforms, draw lists, lights, and material properties live without littering source files with temporary logs.
- **WebGL2 frame capture (`Spector.js`)**: Force WebGL2 (`?renderer=webgl2`) and capture a single frame in Spector.js to inspect every draw call, bound texture, uniform, depth/blend state, and compiled GLSL shader when debugging z-fighting, missing meshes, black frames, or alpha sorting bugs.
- **WebGPU frame capture (`webgpu_inspector`)**: On WebGPU (`?renderer=webgpu`), use `webgpu_inspector` (`brendan-duncan/webgpu_inspector`) in DevTools to capture render passes, bind groups, pipeline state, and WGSL shaders for backend-specific artifacts or validation errors.

## 3. Lock Fixes with Visual Regression Baselines

- Add or update a Playwright visual assertion using `expect(page).toHaveScreenshot()` in `packages/app/e2e-visual/` (`pnpm test:visual`, `pnpm test:visual:update`). See [`docs/VISUAL-REGRESSION.md`](../../../docs/VISUAL-REGRESSION.md) for stabilization rules, platform-suffixed snapshots, and Docker parity commands.
- Generate and compare Linux screenshot baselines inside the pinned Playwright Docker CI image (font rasterization and headless software WebGL/WebGPU drivers drift across macOS and Linux hosts).
- Never commit macOS-generated golden PNGs (`-darwin.png`) as Linux CI baselines (`-linux.png`); update Linux baselines in Docker and review the diff image before committing.

## 4. Verify Completion

1. Remove any temporary instrumentation or MCP debug hooks added during investigation.
2. Run `pnpm check:full` and `pnpm test:e2e` (both `local` and `worker` projects) and confirm zero console or page errors.
