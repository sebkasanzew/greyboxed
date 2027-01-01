---

name: visual-debug
description: Diagnosing 3D rendering, shader, camera, lighting, material, or blank-canvas visual bugs across WebGPU and WebGL2 backends.
---

Pair this workflow with the `render-adapter` skill (`.agents/skills/render-adapter/SKILL.md`) when modifying `@greyboxed/render-three` or any `RenderViewPort` adapter. Keep `@greyboxed/render-three` as the sole owner of `three` imports.

## 1. Reproduce & Capture Runtime State

1. Confirm zero console/page errors and capture the active backend (`?renderer=webgpu` vs `?renderer=webgl2`).
2. Compare against the `sim` layer first: if entity coordinates or grounding look wrong, run `pnpm check:determinism --json` and inspect snapshots via the `sim-change` / `replay-debugging` skills before blaming the renderer.

## 2. Choose the Right Inspection Tool

- **Live scene graph & materials (`threejs-devtools-mcp`)**: Connect a coding agent to the running Three.js app via `threejs-devtools-mcp` to inspect scene hierarchy, camera frustum/pose, transforms, draw lists, lights, and material properties live without littering source files with temporary logs.
- **WebGL2 frame capture (`Spector.js`)**: Force WebGL2 (`?renderer=webgl2`) and capture a single frame in Spector.js to inspect every draw call, bound texture, uniform, depth/blend state, and compiled GLSL shader when debugging z-fighting, missing meshes, black frames, or alpha sorting bugs.
- **WebGPU frame capture (`webgpu_inspector`)**: On WebGPU (`?renderer=webgpu`), use `webgpu_inspector` to capture render passes, bind groups, pipeline state, and WGSL shaders for backend-specific artifacts or validation errors.

## 3. Lock Fixes with Visual Regression Baselines

- Add or update a Playwright visual assertion using `expect(canvas).toHaveScreenshot()` for the affected scene/camera angle.
- Generate and compare screenshot baselines inside the pinned Linux Docker CI image (font rasterization and headless software WebGL/WebGPU drivers drift across macOS and Linux hosts).
- Never commit macOS-generated golden PNGs as CI baselines; update baselines in Linux Docker and review the diff image before committing.

## 4. Verify Completion

1. Remove any temporary instrumentation or MCP debug hooks added during investigation.
2. Run `pnpm check:full` and `pnpm test:e2e` (both `local` and `worker` projects) and confirm zero console or page errors.
