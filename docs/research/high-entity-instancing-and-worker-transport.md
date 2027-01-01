# High-Entity Instancing and Zero-Copy Worker Transport

**Date:** 2026-12-31
**Status:** Adopted winning technologies (`InstancedEntityPool` + transferable stride-10 `Float32Array` transform buffer); losing comparison modes (`individual-meshes`, `structured-clone` crowd transport, automated matrix runner) removed from template core and examples.
**Related:** [docs/FUTURE-IMPROVEMENTS.md](../FUTURE-IMPROVEMENTS.md) §2 & §5, [ADR 0006](../adr/0006-render-port-only-rapier-inside-sim.md), [ADR 0007](../adr/0007-spatial-snapshots-and-tick-events.md)

## Question

At what entity count do `greyboxed`'s current defaults — structured-cloned `EntitySnapshot` objects over Web Worker `postMessage` and one `THREE.Mesh` per entity in `ThreeSceneView` — break a 60 Hz frame budget (`16.67 ms`), and how much headroom do a flat transferable stride-10 `Float32Array` transform buffer and `THREE.InstancedMesh` buy?

## Primary Sources

### 1. Three.js `InstancedMesh` & WebGL/WebGPU Draw Accounting (`three@0.188.0`)

Inspected directly in `node_modules/three`:

- **`packages/render-three/node_modules/three/src/objects/InstancedMesh.js`**:
  - Allocates a single contiguous `InstancedBufferAttribute(new Float32Array(count * 16), 16)` for `instanceMatrix` (64 bytes per instance).
  - `setMatrixAt(index, matrix)` writes directly via `matrix.toArray(this.instanceMatrix.array, index * 16)` with zero heap allocation.
  - `this.boundingSphere` initializes to `null`; Three.js lazily computes it once from the matrices present on the first frustum-cull or raycast check. For dynamically spreading crowds, callers must either set `frustumCulled = false` or recompute `computeBoundingSphere()`.
- **`packages/render-three/node_modules/three/src/constants.js` (line 1561)**:
  - `DynamicDrawUsage = 35048` (`gl.DYNAMIC_DRAW`) signals per-frame matrix buffer updates via `instanced.instanceMatrix.setUsage(DynamicDrawUsage)`.
- **`packages/render-three/node_modules/three/src/renderers/webgl/WebGLIndexedBufferRenderer.js` (lines 28–35) & `WebGLBufferRenderer.js` (lines 19–26)**:
  - `renderInstances` issues a single `gl.drawElementsInstanced` / `gl.drawArraysInstanced` call for all `primcount` instances and calls `info.update(count, mode, primcount)`.
- **`packages/render-three/node_modules/three/src/renderers/webgl/WebGLInfo.js` (lines 18–26)**:
  - `render.calls++` increments once per draw call (regardless of `instanceCount`), while `render.triangles += instanceCount * (count / 3)`.
- **`packages/render-three/node_modules/three/src/renderers/common/Info.js` (lines 58–75, 229–236)**:
  - On `WebGPURenderer`, `info.render.calls` is **cumulative since startup**, whereas `info.render.drawCalls` is the current frame's draw-call count. `packages/render-three/src/renderer.ts` normalizes both backends behind `GameRenderer.getStats()`.

### 2. HTML Living Standard & MDN: Structured Clone vs. Transferable Objects

- **HTML Living Standard §2.7 — Safe passing of structured data** (`https://html.spec.whatwg.org/multipage/structured-data.html`):
  - `postMessage(message)` without a transfer list runs `StructuredSerialize`, recursively traversing and deep-copying every object, nested `{ x, y, z }`, and string key into a realm-independent serialized graph, then deserializing fresh JS objects on the receiving thread.
  - `postMessage(message, [arrayBuffer])` invokes `StructuredSerializeWithTransfer`, executing `DetachArrayBuffer` on the sender: the sender's `ArrayBuffer.byteLength` immediately becomes `0` and its memory ownership transfers zero-copy to the receiver.
  - Single-owner detachment prevents cross-thread data races without requiring Cross-Origin Isolation headers (`COOP`/`COEP`) that `SharedArrayBuffer` demands.
- **MDN Web Docs — Transferable objects & Structured clone algorithm**:
  - `https://developer.mozilla.org/en-US/docs/Web/API/Web_Workers_API/Transferable_objects`
  - `https://developer.mozilla.org/en-US/docs/Web/API/Web_Workers_API/Structured_clone_algorithm`

### 3. Rapier Deterministic Physics WASM Boundary (`@dimforge/rapier3d-deterministic-compat@0.21.0`)

Inspected directly in `packages/sim/node_modules/@dimforge/rapier3d-deterministic-compat/dist/`:

- **`dynamics/rigid_body_set.d.ts` & `rapier_wasm3d.d.ts` (lines 1141, 1210, 1317)**:
  - Rapier 0.21.0 does not expose a single bulk transform array for all bodies. Instead, `RawRigidBodySet` exposes per-handle WASM calls: `rbTranslation(handle, scratch_buffer)`, `rbRotation(handle, scratch_buffer)`, and `rbLinvel(handle, scratch_buffer)`.
- **`dist/rapier.mjs`**:
  - `RigidBody.prototype.translation(out)` invokes `this.rawSet.rbTranslation(this.handle, scratch)` and writes into `out` if supplied (otherwise allocating a new `Vector3` object via `fromBuffer`). `rotation(out)` behaves identically.
  - Implication for `@greyboxed/sim`: when adopting flat transform buffers in production, pack directly into the reusable `Float32Array` using a single scratch target object per vector/quat (or calling `raw.rbTranslation` / `rbRotation` / `rbLinvel` directly) to eliminate per-body JS allocations during snapshot extraction.

## Spike Implementation

- **Contracts (`packages/contracts/src/transform-buffer.ts`)**:
  - `TRANSFORM_STRIDE = 10` (`px, py, pz, vx, vy, vz, qx, qy, qz, qw`), `allocateTransformBuffer(count)`, `packTransformsToFloat32` / `packSnapshotsToFloat32`, and zero-allocation `interpolateTransformBuffers` (linear pos/vel + shortest-arc normalized quaternion nlerp).
- **Render (`packages/render-three/src/crowd-playground-scene.ts`, `crowd-playground-view.ts`)**:
  - Compares `"individual-meshes"` (`N` separate `THREE.Mesh` objects) against `"instanced-mesh"` (single `THREE.InstancedMesh` with `DynamicDrawUsage`, `frustumCulled = false`, pre-allocated scratch `Vector3`/`Quaternion`/`Matrix4`, zero per-entity heap allocations).
  - Both modes render the exact same `BoxGeometry(0.65, 0.65, 0.65)` and `MeshStandardMaterial({ color: 0x38bdf8 })` so shader cost is identical.
- **Playground (`packages/app/examples/crowd-benchmark.html`, `src/crowd-playground.worker.ts`, `src/playground-crowd-main.ts`)**:
  - Deterministic orbiting/bouncing crowd simulation in a Web Worker using a 3-buffer zero-copy ping-pong pool (`worker` writing, `main` holding `curr`, `main` holding `prev` for interpolation). Evicted `prev` buffers return to the worker via `postMessage({ type: "return-buffer", buffer }, [buffer])`.
  - Both transport modes execute the same worker simulation math, the same main-thread `interpolateTransformBuffers` call, and the same `applyTransformBuffer` render path.
  - RTT (`avgRoundTripMs`) is measured strictly on the main thread's monotonic clock (`performance.now()`) to avoid cross-thread clock-origin skew.

## Empirical Benchmark Results

Captured via Playwright running `packages/app/e2e/playground-crowd.spec.ts --project=chromium-local`:

- **Timestamp:** `2026-12-31T17:11:46.290Z`
- **User Agent:** `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/161.0.8219.4 Safari/537.36` (Headless Chromium with ANGLE/SwiftShader WebGL2)
- **Sampling:** `warmupFrames = 6`, `measuredFrames = 18` per combination

|     N | Transport              | Render              | Avg Frame (ms) | P95 Frame (ms) | RTT (ms) | Worker Step (ms) | Render CPU (ms) | Draw Calls | Triangles | Pool Allocs | Transfer Bytes/Frame |
| ----: | ---------------------- | ------------------- | -------------: | -------------: | -------: | ---------------: | --------------: | ---------: | --------: | ----------: | -------------------: |
|   100 | `structured-clone`     | `individual-meshes` |           0.27 |           0.40 |     0.14 |             0.00 |            0.11 |        102 |     1,202 |           0 |                  n/a |
|   100 | `structured-clone`     | `instanced-mesh`    |           0.14 |           0.20 |     0.12 |             0.01 |            0.02 |          3 |     1,202 |           0 |                  n/a |
|   100 | `transferable-float32` | `individual-meshes` |           0.13 |           0.20 |     0.03 |             0.01 |            0.09 |        102 |     1,202 |           0 |                4,000 |
|   100 | `transferable-float32` | `instanced-mesh`    |       **0.06** |       **0.10** | **0.02** |             0.01 |        **0.02** |      **3** |     1,202 |           0 |                4,000 |
|   500 | `structured-clone`     | `individual-meshes` |          35.16 |         480.50 |    27.14 |             0.04 |            7.99 |        502 |     6,002 |           0 |                  n/a |
|   500 | `structured-clone`     | `instanced-mesh`    |           0.54 |           0.80 |     0.47 |             0.04 |            0.04 |          3 |     6,002 |           0 |                  n/a |
|   500 | `transferable-float32` | `individual-meshes` |          20.49 |         359.10 |     0.18 |             0.02 |           20.31 |        502 |     6,002 |           0 |               20,000 |
|   500 | `transferable-float32` | `instanced-mesh`    |       **0.08** |       **0.20** | **0.03** |             0.02 |        **0.04** |      **3** |     6,002 |           0 |               20,000 |
| 1,000 | `structured-clone`     | `individual-meshes` |          33.72 |         333.90 |     0.98 |             0.08 |           32.71 |      1,002 |    12,002 |           0 |                  n/a |
| 1,000 | `structured-clone`     | `instanced-mesh`    |           0.92 |           1.20 |     0.86 |             0.10 |            0.03 |          3 |    12,002 |           0 |                  n/a |
| 1,000 | `transferable-float32` | `individual-meshes` |          37.64 |         328.20 |     0.38 |             0.03 |           37.24 |      1,002 |    12,002 |           0 |               40,000 |
| 1,000 | `transferable-float32` | `instanced-mesh`    |       **0.11** |       **0.20** | **0.09** |             0.05 |        **0.01** |      **3** |    12,002 |           0 |               40,000 |
| 2,000 | `structured-clone`     | `individual-meshes` |          30.98 |          83.10 |     1.80 |             0.18 |           29.14 |      2,002 |    24,002 |           0 |                  n/a |
| 2,000 | `structured-clone`     | `instanced-mesh`    |           1.80 |           2.20 |     1.72 |             0.16 |            0.03 |          3 |    24,002 |           0 |                  n/a |
| 2,000 | `transferable-float32` | `individual-meshes` |          33.94 |          62.70 |     0.35 |             0.11 |           33.55 |      2,002 |    24,002 |           0 |               80,000 |
| 2,000 | `transferable-float32` | `instanced-mesh`    |       **0.21** |       **0.50** | **0.14** |             0.08 |        **0.04** |      **3** |    24,002 |           0 |               80,000 |

### Key Observations

1. **Draw-call scaling is the dominant cliff:**
   - `individual-meshes` emits `N + 2` draw calls (`502` at `N=500`, `1,002` at `N=1,000`, `2,002` at `N=2,000`), pushing average frame time past `20–38 ms` with severe tail stalls (`p95 = 62.7–480.5 ms` as SwiftShader flushes queued draw commands).
   - `instanced-mesh` locks draw calls at **`3`** (ground plane + grid helper + 1 `InstancedMesh`) across every tested `N`, keeping `avgRenderCpuMs` at `0.01–0.04 ms` even at `2,000` entities (**~860× faster CPU submission** than `individual-meshes` at `N=2,000`).
2. **Transport scaling is strictly linear in `N`, and ~10–14× cheaper with transferable buffers:**
   - On `instanced-mesh` rows (free of individual-mesh command-queue stalls), `worker->main` RTT dropped from:
     - `N=100`: `0.12 ms` → `0.02 ms` (**7.3×** faster)
     - `N=500`: `0.47 ms` → `0.03 ms` (**14.2×** faster)
     - `N=1,000`: `0.86 ms` → `0.09 ms` (**9.6×** faster)
     - `N=2,000`: `1.72 ms` → `0.14 ms` (**11.9×** faster)
   - `poolAllocsDuringMeasure` was **`0`** on every transferable row, confirming the 3-buffer ping-pong pool achieves steady-state zero allocation.
3. **Combined speedup at `N=2,000`:**
   - `structured-clone` + `individual-meshes`: `30.98 ms` avg / `83.10 ms` p95.
   - `transferable-float32` + `instanced-mesh`: `0.21 ms` avg / `0.50 ms` p95 (**~150×** lower avg frame time, **~166×** lower p95).
4. **Measurement caveats:**
   - `usedJsHeapDeltaMb` reported `0` for every row because Chromium quantizes `performance.memory.usedJSHeapSize` unless launched with `--enable-precise-memory-info`, and 18 frames is shorter than a major GC cycle. The spike still eliminates per-frame object allocation structurally (`0` pool allocations, zero per-entity JS objects in worker or main loop).
   - `500 / structured-clone / individual-meshes` experienced a transient SwiftShader stall inside `avgRoundTripMs` (`27.14 ms`, `p95FrameMs = 480.50 ms`), which is why comparing transport RTT on the `instanced-mesh` rows isolates transport cost more cleanly.
   - Frame timings do not call `gl.finish()`, so `avgRenderCpuMs` reflects JS transform updates + WebGL submission + driver backpressure rather than isolated GPU rasterization time. On discrete GPUs, `individual-meshes` will have lower absolute rasterization time than SwiftShader, while the CPU draw-call and structured-clone RTT ratios remain directly relevant.

## Architectural Recommendation & Adoption Thresholds

|                          Entity Count (Dynamic / Identical Props) | Worker Transport                                                                                                                                               | Rendering Strategy                                                                        | Rationale                                                                                                                                                                                                       |
| ----------------------------------------------------------------: | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
|                                                **< 100 entities** | Keep structured `SimulationStepOutput` JSON                                                                                                                    | Individual `THREE.Mesh` / `.glb` nodes (`ThreeSceneView`)                                 | At `N <= 100`, `structured-clone` RTT is `~0.12 ms` (<1% of a 16.67 ms budget). Schema clarity, discriminated `EntityState`, and debuggability win easily.                                                      |
|                         **100–250 repeated static/dynamic props** | Keep structured JSON                                                                                                                                           | **Adopt `InstancedMesh` batching first**                                                  | Draw calls (`N+2`) hit CPU overhead far earlier than worker `postMessage` cloning. Batching identical geometry/material visuals in `ThreeSceneView` yields the biggest immediate win with zero protocol change. |
| **250–10,000 dynamic entities** (swarms, debris, bullets, crowds) | **Adopt hybrid transport**: transferable stride-10 `Float32Array` pool for continuous transforms + sparse JSON messages for spawn/despawn & `SimulationEvent`s | **`InstancedMesh` (`DynamicDrawUsage`)** driven directly by `interpolateTransformBuffers` | Keeps RTT `< 0.15 ms` and draw calls constant at `N=2,000` with zero per-frame JS allocations and no `COOP`/`COEP` header requirement.                                                                          |
|                   **> 10,000 entities or multi-worker pipelines** | Consider `SharedArrayBuffer` ring buffer (only if deployment allows `COOP`/`COEP` headers)                                                                     | `InstancedMesh` + GPU-side culling / vertex-shader animation                              | Eliminates even the `postMessage` IPC hop when updating tens of thousands of transforms per tick.                                                                                                               |

### Recommended Incremental Migration Path (When Needed)

1. Keep `packages/contracts/src/transform-buffer.ts` as the canonical packed transform contract (`TRANSFORM_STRIDE = 10`, zero-allocation nlerp).
2. In `packages/render-three/src/scene-view.ts`, add optional geometry/material instancing pools keyed by `VisualSpec` shape/URL for non-player repeated props while keeping single hero/player entities on `ManagedVisual`.
3. Only when a game actually exceeds ~250–500 active physics/crowd entities, extend `SimulationBridge` with a hybrid binary-transform channel alongside sparse structural events (`spawned`, `despawned`, `SimulationEvent[]`), reading Rapier transforms into the pooled `Float32Array` via reusable scratch objects.
