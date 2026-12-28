---

name: render-adapter
description: Adding, replacing, or modifying a 3D rendering adapter (e.g. Three.js, Babylon.js), RenderViewPort, or snapshot interpolation in @greyboxed/view-model.
---

1. Check active boundary rules before editing: run `pnpm exec fallow guard <files>`.
2. Keep renderer-agnostic interpolation in `@greyboxed/view-model` (`interpolateSnapshots(pair, alpha)` → `RenderFrame`). Render adapters consume `RenderFrame` and `LevelConfig` only, never `@greyboxed/sim` or physics packages.
3. Implement the adapter in `packages/render-<engine>/` behind `RenderViewPort`, preferring WebGPU with automatic WebGL2 fallback when the engine supports both.
4. Wire `runViewContract("<name>", createView)` from `@greyboxed/contracts/testing` in the adapter's tests.
5. Keep heavy engine bundles lazily imported from `@greyboxed/app` so the entry chunk stays within `scripts/check-bundle-budget.mjs`.
6. Verify completion: `pnpm check:full` and `pnpm test:e2e` (both `local` and `worker` projects) pass with zero console or page errors.
