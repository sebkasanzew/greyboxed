# Kind-agnostic spatial Snapshots paired with discrete Simulation Events

Each **Entity** in a **Snapshot** separates universal 3D spatial state (`position`, `velocity`, `rotation`, and declarative `visual` geometry/asset spec) from its `kind`-discriminated gameplay payload, and every **Tick** produces ordered **Simulation Events** alongside the **Snapshot**. Because 3D transform interpolation and basic scene rendering operate solely on universal spatial and visual fields, adding a new **Entity** kind requires zero edits to the interpolator or renderer, and folding `@greyboxed/view-model` into `@greyboxed/sim` removes an extra pass-through workspace package. Pairing continuous **Snapshots** with discrete **Simulation Events** ensures single-**Tick** occurrences (jumps, landings, collisions, resets) are never lost between rendered frames.

## Considered Options

- **Separate `EntitySnapshot` and `RenderEntityState` unions with per-kind switches in `@greyboxed/view-model`**: what the initial template shipped; duplicated types byte-for-byte and forced five-package lockstep edits for every new **Entity** kind.
- **Pure state Snapshots without Simulation Events**: loses sub-frame impacts and triggers needed for audio, visual feedback, and camera resets whenever multiple **Ticks** execute in one render frame.
