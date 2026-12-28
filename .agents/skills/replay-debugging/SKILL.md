---

name: replay-debugging
description: Investigating golden-replay hash failures, cross-platform determinism drift, or ReplayMismatchError.
---

1. Check whether the failure is a `ReplayMismatchError` (header `levelId` or `physicsAdapter` `{ id, version }` mismatch) versus a snapshot hash mismatch.
2. For hash drift, confirm the adapter uses `@dimforge/rapier3d-deterministic-compat` (never the non-deterministic build) and that `packages/sim/src/` has zero `Math.random()`, `Date.now()`, or `performance.now()` calls.
3. Bisect the diverging tick: step two runs tick-by-tick and compare `hashSnapshot(world.getSnapshot())` after each tick to isolate the first tick where positions, velocities, rotations, or `grounded` diverge.
4. Inspect `InputFrame` ordering and `SeededPrng` call count on that tick; ensure `reset` restores both physics bodies and PRNG state before respawning.
5. Update a golden hash only after proving the change is an intentional physics/gameplay change and bumping `PhysicsAdapterIdentity.version` when physics semantics changed.
6. Verify completion: `pnpm test` passes with the exact golden hash and `pnpm test:mutation` clears 90%.
