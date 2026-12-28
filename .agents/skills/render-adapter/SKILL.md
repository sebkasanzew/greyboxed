---

name: render-adapter
description: Adding, replacing, or modifying a 3D rendering adapter (e.g. Three.js, Babylon.js) or RenderViewPort.
---

1. Check active boundary rules before editing: run `pnpm exec fallow --code-config allow guard <files>`.
2. Render adapters consume `LevelConfig` and `RenderFrame` (`entities`, `events`, `dtSeconds`, `alpha`) from `@greyboxed/contracts` only — never import `@greyboxed/sim` or Rapier.
3. Implement the adapter in `packages/render-<engine>/` behind `RenderViewPort`, preferring WebGPU with automatic WebGL2 fallback when the engine supports both, and keep camera damping `dtSeconds`-independent (`1 - Math.exp(-rate * dtSeconds)`).
4. Support all `VisualSpec` shapes (`box`, `sphere`, `capsule`, `glb` via `GLTFAssetLoader`) for both `LevelConfig.staticObjects` and dynamic `EntitySnapshot`s, and wire `runViewContract("<name>", createView)` from `@greyboxed/contracts/testing`.
5. Keep heavy engine bundles lazily imported from `@greyboxed/app` so the entry chunk stays within `scripts/check-bundle-budget.mjs`.
6. Verify completion: `pnpm check:full` and `pnpm test:e2e` (both `local` and `worker` projects) pass with zero console or page errors.
