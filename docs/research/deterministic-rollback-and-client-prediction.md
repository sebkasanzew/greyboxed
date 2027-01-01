# Deterministic Rollback & Client-Side Prediction in `greyboxed`

Status: Research + Playground Spike (`feat/rollback-netcode-spike`)
Interactive playground: `/examples/rollback-duel.html` (`packages/app/examples/rollback-duel.html`)
Automated verification: `packages/app/e2e/playground-netcode.spec.ts`

## Executive Summary

A 60 Hz GGPO-style deterministic rollback loop running on top of `@dimforge/rapier3d-deterministic-compat@0.21.0` (`World.takeSnapshot()` / `World.restoreSnapshot()`) achieved **zero desyncs** (`desyncCount === 0`, `0.000 m` oracle error) across 60 ms, 120 ms, and 200 ms RTT with 20 ms jitter in headless Chromium (`chromium-local` and `chromium-worker`). Even at 200 ms RTT, average rollback cost was **0.21 ms** (~1.26% of the 16.67 ms 60 Hz frame budget), with binary physics snapshots measuring **8.4–9.2 kB** for the 2-player + contested-ball arena.

By contrast, client-side prediction without rollback (`naive-predict`) desynchronized on **286–296 of 300 ticks** (11.06–12.15 m max error inside a 17 m × 17 m arena), while pessimistic `lockstep` stayed exact (`0` desyncs) at the cost of stalling **4 ticks** under 120 ms RTT / 20 ms jitter.

## Primary Sources

### 1. GGPO Rollback Architecture (Tony Cannon)

- Source: [`pond3r/ggpo`](https://github.com/pond3r/ggpo) and [`doc/DeveloperGuide.md`](https://github.com/pond3r/ggpo/blob/master/doc/DeveloperGuide.md).
- Core model: Each peer runs a full deterministic copy of the simulation and exchanges only compact tick-stamped inputs rather than full state payloads. Remote inputs are speculatively predicted (repeat-last-input), simulation advances immediately with zero local pause, and mispredictions trigger:
  1. Restore the saved state at the earliest mispredicted tick `t` (batching multiple packets arriving in the same frame into a single rollback).
  2. Re-simulate ticks `t .. currentTick - 1` using newly confirmed inputs and updated predictions.
  3. Present the reconciled state within the same frame budget.
- Mapping to this spike:
  - `save_gamestate` → `RollbackArenaWorld.takeBinaryState()`
  - `load_gamestate` → `RollbackArenaWorld.restoreBinaryState()`
  - `advance_frame` → `RollbackArenaWorld.stepPair()`
  - Sync ring buffer & packet batching → `RollbackSession` (`packages/app/src/rollback-session.ts`)

### 2. W3C WebRTC `RTCDataChannel` Transport

- Source: [W3C WebRTC 1.0 Recommendation — `RTCDataChannelInit`](https://www.w3.org/TR/webrtc/#dom-rtcdatachannelinit).
- Relevant transport guarantees:
  - `ordered: false` prevents head-of-line blocking when an older packet drops under jitter; newer input bundles continue arriving immediately.
  - `maxRetransmits: 0` configures unreliable fire-and-forget delivery over SCTP (mutually exclusive with `maxPacketLifeTime`).
- Architectural implication: Rollback netcode is designed around unreliable unordered datagrams carrying the last `N` redundant input ticks per packet so a single lost packet is recovered by the next frame without triggering TCP/SCTP stall latency. Our `SimulatedNetworkPipe` models out-of-order jittered arrival directly so `RollbackSession` exercises earliest-tick rollback batching.

### 3. Rapier Deterministic WASM & Snapshots (`@dimforge/rapier3d-deterministic-compat@0.21.0`)

- Sources:
  - [Rapier Determinism Guide](https://rapier.rs/docs/user_guides/rust/determinism/) (`enhanced-determinism` feature, IEEE 754-2008 compliance, exclusion of `simd8`).
  - [Rapier Serialization & Snapshots](https://rapier.rs/docs/user_guides/javascript/serialization/) (`world.takeSnapshot(): Uint8Array` and `World.restoreSnapshot(data: Uint8Array): World`).
  - Local type definitions: `packages/sim/node_modules/@dimforge/rapier3d-deterministic-compat/dist/pipeline/world.d.ts`, `dynamics/rigid_body_set.d.ts`, `geometry/collider_set.d.ts`.
- Determinism rules observed:
  - Cross-platform determinism requires the `enhanced-determinism` build (`@dimforge/rapier3d-deterministic-compat`, never the default package) and deterministic initial math / PRNG (`SeededPrng` with explicit `stateCursor` / `restoreStateCursor()` cursor snapshotting).
  - Non-physics game state (`tick`, `prngState`, `peerAState`, `peerBState`) must be stored alongside `rapierBytes` in `RollbackBinaryState` and restored atomically.
- **Wave 1 Rapier 0.21.0 Runtime Quirks (verified and guarded in `rollback-arena.ts` / `rollback-arena-helpers.ts`)**:
  1. `World.restoreSnapshot(corruptBytes)` returns `undefined`/`null` at runtime instead of throwing, despite its `.d.ts` return type of `World`. Always check `restoredCandidate === null || restoredCandidate === undefined` before touching the live world.
  2. `World.bodies.get(handle)` and `World.colliders.get(handle)` can return `undefined` (not `null`), and `Coarena.get` packs `(index, generation)` into `f64` subnormals (low 32 bits only). Always validate both nullishness and exact handle equality (`body.handle === expectedHandle` and `collider.handle === expectedHandle`), and call `restoredCandidate.free()` on failure to prevent WASM memory leaks.
  3. Recreate `EventQueue` (freeing the previous one) during restore so no stale collision contact events survive across a rollback boundary.

## Empirical Benchmark Results (300 Ticks / Case, 60 Hz, Seed `2026`)

> Note: After confirming GGPO rollback is the clear winner, the losing comparison modes (`naive-predict`, `lockstep`) and the 9-scenario matrix runner were removed from template core. This table preserves the original empirical comparison data for reference.

Collected from the initial `pnpm test:e2e` spike run on `/examples/rollback-duel.html` in headless Chromium (SwiftShader) via the 9-scenario comparison matrix:

### `chromium-local`

| Mode            | RTT (ms) | Jitter (ms) | Input Delay | Rollbacks | Re-sim Ticks | Max Depth | Avg Rollback (ms) | Snapshot (B) | Desyncs | Max Oracle Err (m) | Stall Ticks |
| --------------- | -------: | ----------: | ----------: | --------: | -----------: | --------: | ----------------: | -----------: | ------: | -----------------: | ----------: |
| `rollback`      |       60 |          20 |          1t |        35 |           46 |         2 |             0.134 |        8,474 |   **0** |              0.000 |           0 |
| `rollback`      |      120 |          20 |          1t |        61 |          159 |         4 |             0.138 |        8,474 |   **0** |              0.000 |           0 |
| `rollback`      |      200 |          20 |          1t |        59 |          288 |         6 |             0.210 |        8,474 |   **0** |              0.000 |           0 |
| `rollback`      |      120 |          20 |          0t |        61 |          220 |         5 |             0.131 |        8,466 |   **0** |              0.000 |           0 |
| `rollback`      |      120 |          20 |          2t |        59 |           98 |         3 |             0.076 |        9,201 |   **0** |              0.000 |           0 |
| `naive-predict` |       60 |          20 |          1t |         0 |            0 |         0 |             0.000 |        8,425 |     286 |             12.151 |           0 |
| `naive-predict` |      120 |          20 |          1t |         0 |            0 |         0 |             0.000 |        9,189 |     296 |             11.056 |           0 |
| `naive-predict` |      200 |          20 |          1t |         0 |            0 |         0 |             0.000 |        9,189 |     295 |             11.056 |           0 |
| `lockstep`      |      120 |          20 |          1t |         0 |            0 |         0 |             0.000 |        8,474 |   **0** |              0.000 |           4 |

### `chromium-worker`

| Mode            | RTT (ms) | Jitter (ms) | Input Delay | Rollbacks | Re-sim Ticks | Max Depth | Avg Rollback (ms) | Snapshot (B) | Desyncs | Max Oracle Err (m) | Stall Ticks |
| --------------- | -------: | ----------: | ----------: | --------: | -----------: | --------: | ----------------: | -----------: | ------: | -----------------: | ----------: |
| `rollback`      |       60 |          20 |          1t |        35 |           46 |         2 |             0.131 |        8,474 |   **0** |              0.000 |           0 |
| `rollback`      |      120 |          20 |          1t |        61 |          159 |         4 |             0.144 |        8,474 |   **0** |              0.000 |           0 |
| `rollback`      |      200 |          20 |          1t |        59 |          288 |         6 |             0.207 |        8,474 |   **0** |              0.000 |           0 |
| `rollback`      |      120 |          20 |          0t |        61 |          220 |         5 |             0.136 |        8,466 |   **0** |              0.000 |           0 |
| `rollback`      |      120 |          20 |          2t |        59 |           98 |         3 |             0.076 |        9,201 |   **0** |              0.000 |           0 |
| `naive-predict` |       60 |          20 |          1t |         0 |            0 |         0 |             0.000 |        8,425 |     286 |             12.151 |           0 |
| `naive-predict` |      120 |          20 |          1t |         0 |            0 |         0 |             0.000 |        9,189 |     296 |             11.056 |           0 |
| `naive-predict` |      200 |          20 |          1t |         0 |            0 |         0 |             0.000 |        9,189 |     295 |             11.056 |           0 |
| `lockstep`      |      120 |          20 |          1t |         0 |            0 |         0 |             0.000 |        8,474 |   **0** |              0.000 |           4 |

### Key Observations

1. **Snapshot size is dominated by contact manifolds**: `rapierBytes` fluctuates between **8,425 B** and **9,201 B** (~776 B delta) depending on active collision manifolds at the sampled tick. At 128 ticks in the ring buffer, worst-case snapshot memory is **~1.15 MB** — trivial for both main thread and Web Worker memory budgets.
2. **Input delay trades feel for rollback CPU cleanly**: At 120 ms RTT / 20 ms jitter, raising input delay from `0` ticks (0 ms) to `2` ticks (33.3 ms) reduced total re-simulated ticks from **220 → 98** (**55.5% reduction**), max rollback depth from **5 → 3 ticks**, and average rollback duration from **0.136 ms → 0.076 ms**.
3. **Sub-millisecond headroom**: At 200 ms RTT (max depth 6 ticks), average rollback time is **0.21 ms** (total 12.4 ms across 59 rollbacks in 5 s of gameplay), leaving >98% of the 60 Hz frame budget for rendering and game rules.
4. **Identical determinism across runtime contexts**: Every count, depth, snapshot byte size, and oracle error matched identically between `chromium-local` and `chromium-worker`.

## Path to Multi-Peer `InputFrame` in `@greyboxed/contracts`

This spike intentionally kept `SimulationWorld` and `InputFrame` untouched by introducing a compact `RollbackArenaWorld` + `PeerPairInputFrame` inside `@greyboxed/sim`. When promoting multiplayer into production:

1. **Multi-peer `InputFrame` schema (`@greyboxed/contracts`)**:
   - Generalize single-player `InputFrame` to either a versioned `MultiPeerInputFrame = { tick: Tick; peers: readonly PeerInput[] }` (sorted deterministically by `EntityId`) or keep `InputFrame` for single-player and add `PeerInputFrame` / `NetworkInputBundle` with a `peers` record keyed by `EntityId`.
   - Extend `ReplayHeader` with peer count / slot IDs so golden replays stay self-describing and validated by `ReplayMismatchError`.
2. **First-class binary checkpoint API on `SimulationWorld` (`@greyboxed/sim`)**:
   - Add `takeCheckpoint()` / `restoreCheckpoint()` wrapping `DeterministicPhysicsWorld`'s `World.takeSnapshot()` / `World.restoreSnapshot()` with the same nullish + handle-equality guards and `EventQueue` reset proven in `rollback-arena.ts`.
   - Persist `SeededPrng.getState()`, `dynamicEntities` metadata, and active `EntityState` payloads alongside `rapierBytes`.
3. **Worker-hosted rollback coordinator (`@greyboxed/app`)**:
   - Run `RollbackSession` inside `simulation.worker.ts` so WebRTC `RTCDataChannel` (`ordered: false, maxRetransmits: 0`) packets arrive off the main thread and visual smoothing (`render-three`) interpolates away small single-tick corrections without blocking input sampling.
4. **Desync telemetry & periodic checksums**:
   - Exchange lightweight FNV-1a hashes (`hashSnapshot`) every 30–60 ticks over the data channel using confirmed ticks only, allowing peers to detect non-deterministic drift immediately in live matches.
5. **Cross-architecture CI check**:
   - Before shipping real P2P multiplayer, verify golden replay hashes match between Chromium x86_64, Chromium ARM64, Firefox, and Safari WebKit (especially trigonometric/floating-point paths in `computePlayerKinematics`, replacing `Math.sin`/`Math.cos` with deterministic approximations or Rapier's math helpers if cross-browser drift ever appears).
