---

name: sim-change
description: Changing simulation rules, entities, ticks, snapshots, or replay behavior in @greyboxed/sim or @greyboxed/contracts.
---

1. Check active architecture rules before editing: run `pnpm exec fallow guard <files>`.
2. Consult `GLOSSARY.md` so new types and fields keep the canonical domain vocabulary (`Level` for static space, `Snapshot` for dynamic per-tick state, `Entity` discriminated by `kind`).
3. Express all physical quantities, ticks, seeds, and IDs with branded constructors from `@greyboxed/contracts` (`meters`, `metersPerSecond`, `seconds`, `radians`, `tick`, `seed`, `entityId`). Keep static `LevelConfig` fields out of `SimulationSnapshot`.
4. Source all simulation randomness from `SeededPrng` and advance simulation state strictly from tick-stamped `InputFrame`s.
5. Keep unit tests in `packages/sim/tests/` independent of Rapier (use a fake `PhysicsPort`) so Stryker instruments `packages/sim/src/` directly.
6. Verify completion: `pnpm check:fast` passes with zero warnings, and `pnpm test:mutation` clears the 90% break threshold.
