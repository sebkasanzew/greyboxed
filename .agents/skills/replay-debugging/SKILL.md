---

name: replay-debugging
description: Investigating golden-replay hash failures, cross-platform determinism drift, or ReplayMismatchError.
---

1. Check whether the failure is a `ReplayMismatchError` (header `levelId` or `physicsRuntime` `{ id, version }` mismatch) versus a snapshot hash mismatch.
2. For hash drift, confirm `@greyboxed/sim` uses `@dimforge/rapier3d-deterministic-compat` (never the non-deterministic build) and that `packages/sim/src/` has zero `Math.random()`, `Date.now()`, or `performance.now()` calls.
3. Bisect the diverging tick: step two runs tick-by-tick and compare `hashSnapshot(world.getSnapshot())` after each tick to isolate the first tick where transforms, visuals, or `EntityState` fields diverge.
4. Inspect `InputFrame` ordering (including `lookYaw` and `lookPitch`) and `SeededPrng` call count on that tick; ensure `reset` restores both Rapier physics bodies and PRNG state before respawning.
5. Bump `RAPIER_PHYSICS_RUNTIME.version` in `packages/sim/src/rapier-runtime.ts` whenever an engine upgrade or physics change alters simulation output.
6. Verify completion: `pnpm test` passes and `pnpm test:mutation` clears 90%.
