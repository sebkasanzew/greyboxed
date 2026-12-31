# Full binary solver snapshots for deterministic Simulation Checkpoints

A **Simulation Checkpoint** captures the complete state required to resume or rewind a **Simulation** mid-run bit-exactly: Rapier's binary world snapshot (`World.takeSnapshot()`), the explicit mapping between domain **Entity** / static object IDs and Rapier body and collider handles, the `SeededPrng` uint32 state cursor, the **Tick** and seed, and the dynamic **Entity** registry (visual specs and `EntityState` payloads). On restore, compatibility (`levelId`, `tickRate`, and `physicsRuntime`) is verified and `World.restoreSnapshot()` validates handles before mutating the active world so a corrupt or mismatched checkpoint fails atomically without leaking WASM memory.

A plain **Snapshot** is intentionally insufficient for mid-run continuation because it omits internal solver state that governs subsequent **Ticks**: contact warm-start impulses, solver island ordering, sleeping/deactivation timers, and the exact position of the `SeededPrng` stream. Storing a binary Rapier snapshot paired with handle bindings and base64 serialization keeps checkpoints JSON-serializable across Web Workers and persistence while preserving bit-exact continuation.

## Considered Options

- **Reconstruct the physics world from a **Snapshot** (positions, velocities, rotations)**: loses contact warm-start impulses, island ordering, and sleep timers, causing subtle floating-point drift on the very next **Tick** relative to an uninterrupted run.
- **Re-run from tick 0 using a **Replay** of prior **Input Frames**: avoids extra state formats, but cost grows linearly with run length and does not support restoring state when prior **Input Frames** are unavailable or branching from an arbitrary captured state.
- **Store raw `Uint8Array` outside JSON/Zod schemas**: avoids base64 size overhead, but breaks uniform Zod validation and direct JSON transport across persistence boundaries and worker messages.

## Consequences

- Checkpoints remain tied to the active `levelId`, `tickRate`, and `physicsRuntime` (`id` and `version`), mirroring **Replay** validation rules (ADR 0006).
- Base64 encoding uses a pure JavaScript implementation with no Node `Buffer` dependency so checkpoints work identically in Node, browsers, and Web Workers.
- Rapier packs 64-bit `(index, generation)` handles into IEEE 754 `f64` values (including subnormals such as `5e-324`) and its `Coarena.get` lookup only indexes the low 32 bits, so handle validation explicitly checks both existence and exact `body.handle` / `collider.handle` equality.
- `SimulationHost.restoreCheckpoint` clears queued **Input Frames** and resets its `ReplayRecorder` with the same header after a successful restore rather than keeping pre-rewind frames that may not match the restored state lineage.
