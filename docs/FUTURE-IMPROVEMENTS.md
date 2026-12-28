# Future Architectural & Agent-First Improvements

This document captures the remaining architectural and agent-ergonomics findings identified during the initial template review that were intentionally deferred beyond the core five deepening refactors (kind-agnostic spatial **Snapshots**, coherent **Simulation Bridge** pacing, folding `PhysicsPort` into `@greyboxed/sim`, unified **Level** & `.glb` collider descriptors, and latched 3D **Input Frames** with discrete **Simulation Events**).

Each item below describes a concrete scaling bottleneck for 3D game or 3D simulation development with AI coding agents, along with a recommended path when the project hits that threshold.

---

## 1. Visual and Spatial Verification for Coding Agents ("3D Blindness")

### Problem

`packages/app/e2e/smoke.spec.ts` currently verifies DOM HUD telemetry (`hud-ticks`, `hud-pos`, `hud-event`), `<canvas>` dimensions, and zero console/page errors. While deterministic **Simulation** behavior is thoroughly verified in Vitest, **the 3D visual output is opaque to automated checks**:

- A pure-black canvas, inverted normals, broken WebGPU/WebGL2 shaders, missing lighting, or a camera pointing away from the player passes `check:fast`, `check:full`, and `check:deep`.
- Common 3D asset authoring mistakes by coding agents — `.glb` models exported at centimeter scale ($100\times$ too large), off-center origin pivots causing entities to float or sink into the ground, or broken z-fighting — produce zero runtime errors.

### Recommended Direction

1. **Debug Scene Telemetry Hook (`VITE_GAME_DEBUG=true`)**: Expose a read-only diagnostic snapshot on `window.__GREYBOXED_SCENE_DIAGNOSTICS__` reporting:
   - Total rendered draw calls and triangle count.
   - Which **Entity** bounding boxes currently intersect the active camera frustum.
   - Minimum world-space clearance between grounded **Entities** and static **Level** surfaces (detecting visual floor-sinking or floating pivots automatically).
2. **Canvas Pixel & Visual Sanity Assertions in Playwright**:
   - Assert non-uniform framebuffer luminance/color variance in `smoke.spec.ts` (catching blank/black render regressions immediately, even under SwiftShader).
   - Add opt-in deterministic camera-preset screenshot baselines for key **Level** viewpoints.

---

## 2. Zero-Copy Binary Worker Transport for High Entity Counts (1,000+ Entities)

### Problem

Moving single `SimulationStepOutput` payloads across `postMessage` halved worker cloning overhead compared to sending full `SnapshotPair`s, which is comfortable for tens or low hundreds of **Entities** at 60 Hz. However, in large-scale 3D simulations (swarms, debris, projectiles, crowd or traffic simulations with 1,000–10,000 dynamic **Entities**):

- Structured cloning thousands of nested `{ position: { x, y, z }, velocity: { x, y, z }, rotation: { x, y, z, w } }` objects at 60 Hz creates main-thread and worker deserialization spikes and garbage-collection stalls.
- Allocating new `EntitySnapshot` objects during per-frame interpolation multiplies short-lived heap pressure at 120–240 Hz display refresh rates.

### Recommended Direction

1. **Flat `Float32Array` Transform Buffers (`Transferable` Ping-Pong Pool)**:
   - Pack continuous transforms into a flat Structure-of-Arrays or stride-10 `Float32Array` (`px, py, pz, vx, vy, vz, qx, qy, qz, qw` per entity index) and transfer buffer ownership back and forth between the worker and UI thread via `postMessage(msg, [buffer])` (zero-copy, zero GC).
   - Reserve structured JSON messages strictly for sparse structural changes (entity spawn/despawn descriptors, discrete **Simulation Events**).
2. **Optional `SharedArrayBuffer` Ring Buffer**:
   - When deployed with Cross-Origin Isolation headers (`Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Embedder-Policy: require-corp`), allow the render loop to interpolate directly from a lock-free double/triple `SharedArrayBuffer` written by the worker.

---

## 3. Full Deterministic Checkpointing & Mid-Run State Serialization

### Problem

The previously removed `SaveStateSchema` stub stored only `{ tick, seed, playerPosition }`, which cannot restore a deterministic 3D **Simulation**: velocities, angular momenta, Rapier contact/island warm-start caches, dynamic **Entity** registry state, and the internal `SeededPrng` cursor were all missing. Without full mid-run state snapshots:

- Agents and tests must replay from **Tick** 0 to reach late-game scenarios.
- Features like instant quicksave/quickload, rewind debugging, or rollback multiplayer prediction/resimulation cannot restore exact mid-run physics continuity.

### Recommended Direction

- Combine Rapier's native binary world serialization (`world.takeSnapshot()` / `World.restoreSnapshot(bytes)`), the `SeededPrng` internal uint32 state cursor, `currentTick`, and the serialized dynamic **Entity** metadata map into a single versioned `SimulationCheckpoint` envelope verified by round-trip golden determinism tests (`restore(takeCheckpoint())` followed by $N$ **Ticks** produces the exact same `hashSnapshot` as uninterrupted execution).

---

## 4. Guardrail Calibration as 3D Gameplay Deepens

### Problem

Two strict guardrails work well for a compact template but create predictable friction as agents build richer 3D gameplay systems:

1. **Hard 250-Line File Ceiling (`fallow.config.ts` → `health.maxFileLines: 250`)**:
   - Deep 3D modules (such as complex character kinematics, procedural **Level** generation, or multi-stage AI steering) can legitimately grow to 300–450 lines while maintaining a tiny external interface. A rigid 250-line cap nudges coding agents to split cohesive modules prematurely into shallow pass-through helper files, re-introducing cross-file bouncing.
2. **90% Mutation Score Break Threshold on Continuous 3D Math (`stryker.config.mjs` → `thresholds.break: 90`)**:
   - Mutation testing excels on discrete state transitions, queue invariants, and event rules. On continuous 3D vector/quaternion math, geometric epsilons (`1e-12`, `0.9995`), and damping formulas, Stryker generates many equivalent or near-boundary floating-point mutants (`<` vs `<=`), tempting agents to write brittle magic-number assertions rather than behavioral property tests.

### Recommended Direction

- Raise `maxFileLines` (e.g. to `400`) or treat 250 as an advisory warning while enforcing cyclomatic/cognitive complexity and public-interface narrowness instead.
- Pair Stryker mutation testing on discrete **Simulation** orchestration (`world.ts`, `pacer.ts`, `input.ts`, `replay.ts`) with property-based testing (e.g., `fast-check` invariants: quaternion unit-norm preservation, monotonic interpolation bounds, frame-rate invariance, determinism under arbitrary input streams) for continuous 3D math modules.

---

## 5. 3D Spatial Audio, Animation State, and Instanced Rendering

### Problem

As soon as a game moves past greybox primitives:

- Discrete **Simulation Events** (`jumped`, `landed`, `collided`, `world_reset`) reach the view, but there is no audio port or positional Web Audio consumer yet.
- `VisualSpec` (`{ shape: "glb", url, scale }`) mounts static `.glb` hierarchies, without declarative animation clip/blend state (`idle`, `run`, `jump`) driven from `EntityState` + `RenderFrame.dtSeconds`.
- Spawning hundreds of identical `.glb` or primitive props creates individual `THREE.Mesh` draw calls rather than automatic `THREE.InstancedMesh` batching.

### Recommended Direction

- Add an optional `AudioViewPort` (with a `NullAudioView` test adapter) consuming `RenderFrame.events` and listener pose (`camera` / primary player) to drive Web Audio `PannerNode`s.
- Extend `VisualSpec` / `EntitySnapshot` with optional declarative animation state (`clip`, `playbackRate`, `loop`) advanced by `AnimationMixer.update(frame.dtSeconds)` inside `@greyboxed/render-three`.
- Pool identical non-animated primitive and `.glb` prop geometries into `InstancedMesh` batches inside `ThreeSceneView` when instance counts exceed a threshold.

---

## 6. Async Runtime `.glb` Level Bootstrapping & Multi-Level Transitions

### Problem

`pnpm assets:optimize` now compiles static `.glb` collider meshes and spawn markers into `packages/app/public/assets/colliders.manifest.json`, and `mergeColliderManifestIntoLevel` merges that manifest into `LevelConfig`. However, `bootstrapGame` currently boots `DEFAULT_LEVEL_CONFIG` directly without fetching `colliders.manifest.json` over HTTP or supporting mid-session **Level** switching.

### Recommended Direction

- Add a `LevelLoader` in `@greyboxed/app` that optionally fetches and validates `/assets/colliders.manifest.json` via `LevelColliderManifestSchema` before initializing the **Simulation Bridge**, and add a `loadLevel(levelConfig)` transition lifecycle to `SimulationBridge` and `RenderViewPort` so games can progress across multiple **Levels** without recreating the WebGL/WebGPU context.
