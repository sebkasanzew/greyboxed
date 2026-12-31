# Deterministic Replay Inspector, Ghost Diffing & Checkpoint Scaling

**Branch:** `feat/replay-inspector-spike`  
**Status:** Spike findings & primary-source architecture proposal  
**Playground:** `packages/app/playground-replay.html`

---

## 1. Purpose & Constraints

This spike explores interactive time-travel replay inspection, tick-by-tick hash divergence bisection, and 3D ghost comparison overlays in `greyboxed` without modifying `packages/sim/src/` (preserving the Stryker 90% mutation surface) and keeping `three` isolated inside `@greyboxed/render-three`.

---

## 2. Primary Sources Inspected

| Source                                                                                                                                                | Key Facts Verified                                                                                                                                                                                                                                                                                                                         |
| ----------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [`packages/sim/src/replay.ts`](../../packages/sim/src/replay.ts)                                                                                      | `hashSnapshot` canonicalizes snapshots with sorted object keys, normalizes `-0` to `"0"`, and hashes with 32-bit FNV-1a (`0x811c_9dc5` offset basis, `0x0100_0193` prime, `Math.imul(...) >>> 0`). `runReplay` validates `header.levelId` and `header.physicsRuntime` (`id` + `version`) before stepping `SimulationWorld`.                |
| [`packages/sim/src/world.ts`](../../packages/sim/src/world.ts)                                                                                        | `SimulationWorld` owns `DeterministicPhysicsWorld`, `SeededPrng`, `dynamicEntities`, `playerRecord`, `playerState`, and `currentTick`. `step(frame)` requires `frame.tick === currentTick`, stamps emitted `SimulationEvent`s with the pre-increment `stepTick`, increments `currentTick`, and returns the post-step `SimulationSnapshot`. |
| [`packages/sim/src/physics-world.ts`](../../packages/sim/src/physics-world.ts)                                                                        | Wraps `@dimforge/rapier3d-deterministic-compat`. `step()` drains collision events, orders pairs deterministically by `${entityA}\0${entityB}`, and `reset()` frees and reconstructs `World` and `EventQueue`.                                                                                                                              |
| [`packages/sim/src/player-kinematics.ts`](../../packages/sim/src/player-kinematics.ts)                                                                | Computes planar movement vectors from `intent.lookYaw` using `Math.cos` / `Math.sin`.                                                                                                                                                                                                                                                      |
| [`packages/sim/src/prng.ts`](../../packages/sim/src/prng.ts)                                                                                          | Mulberry32 deterministic PRNG (`0x6d2b_79f5` increment) storing a single 32-bit unsigned integer `state`.                                                                                                                                                                                                                                  |
| `node_modules/@dimforge/rapier3d-deterministic-compat` v`0.21.0` (`package.json`, `README.md`, `dist/pipeline/world.d.ts`, `dist/rapier_wasm3d.d.ts`) | Cross-platform deterministic WASM build (`-compat` embeds base64 WASM). `World.takeSnapshot(): Uint8Array` and `World.restoreSnapshot(data: Uint8Array): World` wrap `RawSerializationPipeline.serializeAll` / `deserializeAll`.                                                                                                           |
| [`docs/adr/0007-spatial-snapshots-and-tick-events.md`](../adr/0007-spatial-snapshots-and-tick-events.md)                                              | Separates continuous per-tick `SimulationSnapshot` state from discrete `SimulationEvent`s (`jumped`, `landed`, `collided`, `world_reset`) so single-tick occurrences survive multi-tick render frames.                                                                                                                                     |
| IETF `draft-eastlake-fnv` (Fowler–Noll–Vo specification)                                                                                              | Confirms 32-bit FNV-1a parameters: offset basis `2166136261` (`0x811c9dc5`), prime `16777619` (`0x01000193`), XOR-then-multiply modulo 2³².                                                                                                                                                                                                |
| Dimforge Rapier official docs (`rapier.rs/docs/user_guides/javascript/serialization`, `determinism`)                                                  | Confirms `enhanced-determinism` guarantees bit-identical IEEE 754-2008 cross-platform stepping when external inputs and math are deterministic, recommends snapshot byte hashing to verify sync, and warns that standard library transcendental functions (`Math.sin` / `Math.cos`) are not guaranteed cross-platform bit-identical.       |

### Subtle Determinism & Semantics Findings from Source Inspection

1. **Input Tick vs. Post-Step Snapshot Tick (`+1` offset):** Stepping `InputFrame` with `frame.tick === 74` mutates state and returns a `SimulationSnapshot` with `snapshot.tick === 75` while emitting `SimulationEvent`s stamped with `tick === 74`. In the built-in demo (`createDemoReplays`), perturbing `frame.tick === 74` keeps snapshots `0..74` byte-for-byte identical and triggers `firstDivergentTick === 75`.
2. **Transcendental Math in Kinematics:** `packages/sim/src/player-kinematics.ts` uses JS `Math.cos`/`Math.sin` on `intent.lookYaw`. For strict cross-engine / cross-CPU bit-exactness on non-zero yaw values, a future hardening pass should verify or substitute deterministic trig approximations (or quantize look angles).
3. **FNV-1a Code-Unit Hashing:** `hashSnapshot` feeds `payload.charCodeAt(i)` (UTF-16 code units) rather than UTF-8 octets into 32-bit FNV-1a. That is identical to UTF-8 for ASCII payloads (all current IDs/numbers), and should switch to `TextEncoder` if arbitrary Unicode entity IDs are ever added. Also, 32-bit FNV-1a has a ~50% birthday-bound collision chance around ~77k distinct snapshots; pairing it with 64-bit hashing (or comparing full canonical JSON on hash match during CI audits) eliminates silent collisions in very long fuzz suites.
4. **Rapier Handles & Metadata:** `World.takeSnapshot()` serializes physics bodies, colliders, islands, broad/narrow phases, joints, and integration parameters, **but does not serialize** `SimulationWorld`'s JS-side `SeededPrng.state`, `currentTick`, `dynamicEntities` metadata (`visual`, `state`), or `dynamicColliderOwners` map.

---

## 3. Empirical Measurements (This Worktree)

### A. Chromium (Playwright SwiftShader) — `packages/app/e2e/playground-replay.spec.ts`

180-tick demo run (`DEFAULT_LEVEL_CONFIG`: 2 static colliders, 1 player capsule, 1 dynamic landmark prop, 60 Hz fixed timestep):

```json
{
  "fullBuildMs": 51.39999997615814,
  "perTickStepMs": 0.17666666640175713,
  "snapshotJsonBytesPerTick": 745.0552486187845,
  "keyframeSeekMs": 12.600000023841858
}
```

- `fullBuildMs` (`51.40 ms`): `SimulationWorld.create` + 180 physics steps + 181 snapshots + FNV-1a hashing + UTF-8 JSON sizing.
- `perTickStepMs` (`0.1767 ms/tick`): pure `world.step(frame)` time.
- `snapshotJsonBytesPerTick` (`745.06 B/tick`): UTF-8 JSON size per snapshot (`~131.7 KiB` total for 181 snapshots).
- `keyframeSeekMs` (`12.60 ms`): live `SimulationWorld` re-simulation from tick `0` to mid-tick `90`.
- Repeat Chromium run (post-refactor): `fullBuildMs: 47.10 ms`, `perTickStepMs: 0.1678 ms/tick`, `snapshotJsonBytesPerTick: 745.0552486187845`, `keyframeSeekMs: 9.70 ms` (deterministic byte length identical across runs).
- Demo verification: `firstDivergentTick === 75`, ticks `0..74` match byte-for-byte, tick `75` reports `DIVERGED`, zero console/page errors.

### B. Node.js — Rapier v0.21.0 Binary Checkpoint Probe

Identical 2-static + 2-dynamic body scene in `@dimforge/rapier3d-deterministic-compat`:

| Measurement                            | Cold (1st call)        | Warm (20-call mean)    |
| -------------------------------------- | ---------------------- | ---------------------- |
| `world.takeSnapshot()` bytes           | `6,538 B` (`6.38 KiB`) | `6,538 B` (`6.38 KiB`) |
| `world.takeSnapshot()` latency         | `1.65 ms`              | `0.090 ms`             |
| `World.restoreSnapshot()` latency      | `4.84 ms`              | `0.287 ms`             |
| `world.step()` latency (180-tick mean) | —                      | `0.172 ms/tick`        |

_Note: All numbers above are empirical for the 2-dynamic-body greybox level. Scenes with hundreds of dynamic bodies or large static `trimesh` colliders will increase `takeSnapshot()` bytes linearly with active collider/body count._

---

## 4. Scaling Analysis at 60 Hz (Extrapolated from Measured Costs)

Using measured Chromium `perTickStepMs = 0.1767 ms`, `snapshotJsonBytesPerTick = 745.06 B`, and measured warm Rapier binary checkpoints (`6,538 B`, `0.287 ms` restore, `0.172 ms/tick` step):

| Strategy                                      | 1 min (3,600 ticks)                        | 10 min (36,000 ticks)                      | 60 min (216,000 ticks)                      |
| --------------------------------------------- | ------------------------------------------ | ------------------------------------------ | ------------------------------------------- |
| **Full-Frame JSON Snapshot Cache**            | `2.56 MiB` / `O(1)` seek                   | `25.58 MiB` / `O(1)` seek                  | `153.48 MiB` / `O(1)` seek                  |
| **Tick-0 Re-Sim Only (No Checkpoints)**       | `0 B` cache / avg `318 ms` (max `636 ms`)  | `0 B` cache / avg `3.18 s` (max `6.36 s`)  | `0 B` cache / avg `19.08 s` (max `38.16 s`) |
| **Rapier Keyframes every 60 ticks (1 Hz)**    | `0.37 MiB` / avg `5.4 ms` (max `10.4 ms`)  | `3.74 MiB` / avg `5.4 ms` (max `10.4 ms`)  | `22.45 MiB` / avg `5.4 ms` (max `10.4 ms`)  |
| **Rapier Keyframes every 300 ticks (0.2 Hz)** | `0.07 MiB` / avg `26.0 ms` (max `51.7 ms`) | `0.75 MiB` / avg `26.0 ms` (max `51.7 ms`) | `4.49 MiB` / avg `26.0 ms` (max `51.7 ms`)  |

**Key takeaway:** Pure full-frame JSON caches are ideal for short debug spikes (< 1–2 minutes, ~`2.6 MiB`), while pure tick-0 re-simulation breaks interactive scrubbing beyond ~10 seconds. Periodic binary Rapier checkpoints keep seek latency strictly bounded (`O(K)` where `K` is the checkpoint interval) at **~6.8× lower memory** (1 Hz) or **~34× lower memory** (0.2 Hz) than full-frame JSON snapshots.

---

## 5. Proposed Architecture: `SimulationCheckpoint` + Keyframed `Replay`

When promoting this spike into production tooling, add a minimal, opt-in checkpoint seam in `@greyboxed/sim` (keeping `Replay` itself compact and pure input frames):

```ts
export interface SimulationCheckpoint {
  readonly tick: Tick;
  readonly seed: Seed;
  readonly prngState: number; // uint32 from SeededPrng
  readonly physicsSnapshot: Uint8Array; // World.takeSnapshot()
  readonly entities: readonly {
    readonly id: EntityId;
    readonly colliderHandle: number;
    readonly visual: VisualSpec;
    readonly state: EntityState;
  }[];
  readonly playerState: PlayerEntityState;
}
```

### How It Combines with `Replay` for Instant Time-Travel

1. **Compact Persisted Format:** Disk/bug-report `Replay` files remain input-only (`header` + `frames[]`), ensuring tiny payloads and backward validation via `levelId` and `physicsRuntime`.
2. **In-Memory Sparse Keyframe Index:** On replay open (or periodically during live recording via `SimulationHost`), capture a `SimulationCheckpoint` every `K = 60` (interactive) or `K = 300` (60-minute soak) ticks. Capturing at 1 Hz costs `0.090 ms` once per second (`0.15%` of frame budget at 60 Hz).
3. **Bounded `O(1)` Scrubbing:** To seek to tick `T`:
   - Binary-search (or direct index `Math.floor(T / K)`) the nearest checkpoint with `checkpoint.tick <= T`.
   - Call `World.restoreSnapshot(checkpoint.physicsSnapshot)` (`0.29 ms`), restore `SeededPrng` state, `dynamicEntities`, `dynamicColliderOwners`, and `currentTick`.
   - Step the remaining `T - checkpoint.tick` input frames (`0..59` ticks, max `~10.4 ms` at 1 Hz).
4. **Two-Tier LRU Hot Window (Optional):** Cache full `SimulationSnapshot`s inside a sliding window around the playhead (e.g., `±120` ticks = ~`175 KiB`) so `-1 Tick` / `+1 Tick` stepping and playback remain strictly zero-allocation `O(1)`.
5. **Fast Binary Search for Divergence Bisection:** With keyframed checkpoints, finding `firstDivergentTick` across a 60-minute desync can compare checkpoint hashes every `K` ticks first, reducing worst-case bisection cost dramatically without caching all 216,000 JSON snapshots.
