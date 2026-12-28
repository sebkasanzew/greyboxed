---

name: physics-adapter
description: Adding, replacing, or modifying a physics engine adapter (e.g. Rapier, Jolt) or the PhysicsPort contract.
---

1. Check active boundary rules before editing: run `pnpm exec fallow guard <files>`.
2. Keep `PhysicsPort` in `@greyboxed/contracts` game-owned and narrow (see `docs/adr/0004-engines-behind-narrow-ports.md`). Add a method only when gameplay in `@greyboxed/sim` requires it; keep engine-specific types inside the adapter package.
3. Implement the adapter in its own workspace package (`packages/physics-<engine>/`) depending only on `@greyboxed/contracts` and the engine package. Expose a `CreatePhysicsPort` factory and a `PhysicsAdapterIdentity` (`{ id, version }`).
4. Wire the shared contract suite `runPhysicsContract("<id>", createAdapter)` from `@greyboxed/contracts/testing` in the adapter's tests.
5. Bump `PhysicsAdapterIdentity.version` whenever an engine upgrade or behavioral change alters physics output, and update the golden replay hash in `packages/physics-rapier/tests/world-and-replay.test.ts` if intentional.
6. Verify completion: `pnpm check:full` and `pnpm test:mutation` (≥ 90%) pass with zero warnings.
