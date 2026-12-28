---

name: sim-change
description: Changing simulation rules, 3D physics colliders, entities, ticks, snapshots, events, pacing, or replay behavior in @greyboxed/sim or @greyboxed/contracts.
---

1. Check active architecture rules before editing: run `pnpm exec fallow --code-config allow guard <files>`.
2. Consult `GLOSSARY.md` so new types and fields keep the canonical domain vocabulary (`Level` for static space, `Snapshot` for dynamic per-tick state, `Simulation Event` for discrete per-tick occurrences, `Entity` with universal spatial/visual state plus `state.kind` payload).
3. Express all physical quantities, ticks, seeds, and IDs with branded constructors from `@greyboxed/contracts` (`meters`, `metersPerSecond`, `seconds`, `radians`, `tick`, `seed`, `entityId`). Infer schema output/input types directly from Zod (`z.output` / `z.input`) instead of duplicating manual interfaces.
4. Keep deterministic Rapier (`@dimforge/rapier3d-deterministic-compat`) internal to `@greyboxed/sim` (see `docs/adr/0006-render-port-only-rapier-inside-sim.md`). Source all randomness from `SeededPrng` and advance state strictly from tick-stamped `InputFrame`s.
5. Test `@greyboxed/sim` behavior directly against deterministic Rapier through `SimulationWorld`, `SimulationHost`, `SimulationFramePacer`, and `runReplay`.
6. Verify completion: `pnpm check:fast` passes with zero warnings, and `pnpm test:mutation` clears the 90% break threshold.
