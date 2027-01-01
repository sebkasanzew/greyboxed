# OSS Replacement Audit & Competitive Uniqueness Explorer

> **Scope:** Research audit of every custom subsystem in `greyboxed` against actively maintained open-source alternatives, plus an honest uniqueness scorecard and competitive comparison against web 3D engines and AI-agent starter kits.
>
> **Interactive companion:** Open `/examples/oss-audit.html` (linked from `/examples/`) to filter verdicts, search subsystems, inspect candidates side-by-side, export filtered decisions as Markdown, and explore the competitive landscape.
>
> **Status — Synced with `main` (`68ea521`):** Draft PR `#26` is intentionally kept **unmerged as a living reference**. Most initial "Replace Now" and "Adopt Now" items have already shipped on `main`.

---

## Shipped on `main` (`68ea521`) — Status Ledger

| Area                                                                           |      PR      | Status on `main`                                                            |
| :----------------------------------------------------------------------------- | :----------: | :-------------------------------------------------------------------------- |
| Native ES2025 `Uint8Array.toBase64` / `fromBase64`                             |    `#33`     | **Shipped / Adopted** (replaced custom base64 codec)                        |
| Shared Vite + Chromium asset preview pool & blank probe dedupe                 |    `#32`     | **Shipped / Adopted**                                                       |
| Built-in `three/addons` `OrbitControls` for inspect mode                       |    `#34`     | **Shipped / Adopted** (gameplay `SpringArmCamera` separate from `#23`)      |
| Isolated Playwright `toHaveScreenshot()` (`pnpm test:visual`)                  |    `#35`     | **Shipped / Adopted** alongside `SceneDiagnostics` (`#14`)                  |
| Lazy `stats-gl` GPU/frame monitor (`Perf` toggle + `DEV-INSPECTION.md`)        |    `#36`     | **Shipped / Adopted**                                                       |
| `@ui-sdk/web` default 2D + 3D bridge + `no-native-select-{html,ts}` guardrails | `#30`, `#24` | **Shipped / Adopted** (shared `createUiSelect` helper)                      |
| Pure MIT ZzFX v1.4.0 synth + lazy HRTF `WebAudioView` + `no-raw-audio-context` |    `#16`     | **Shipped / Adopted** (`/examples/audio-showcase.html`)                     |
| `InstancedEntityPool` (`THREE.InstancedMesh`) + transferable `TransformBuffer` |    `#17`     | **Shipped / Adopted** (winning-tech-only, `/examples/crowd-benchmark.html`) |
| Multimodal `CompositeInputSource` (keyboard + gamepad + touch)                 |    `#18`     | **Shipped / Adopted** (`/examples/input-showcase.html`)                     |
| `check:determinism` + `visual-debug` skill (`sculta-3d` CI-validated)          |    `#29`     | **Shipped / Adopted**                                                       |
| Dev Workbench + Blender 5 / Godot / UE5 round-trip scene compiler              |    `#25`     | **Shipped / Adopted** (`/examples/editor.html`)                             |
| Live Replay Record/Load popover + Ghost Diff inspector                         |    `#21`     | **Shipped / Adopted** (`/examples/replay-inspector.html`)                   |
| 60 Hz GGPO `RollbackArenaWorld` + bounded arena + Oracle Ghost                 |    `#24`     | **Shipped / Adopted** (`/examples/rollback-duel.html`)                      |
| Isolated `packages/app/examples/` boundary + atomic `pnpm template:init`       | `#37`, `#38` | **Shipped / Adopted** (8 optional example levels stripped cleanly)          |

**Current `main` footprint (`68ea521`):** `contracts/src` `1,234` LoC · `sim/src` `2,873` LoC · `render-three/src` `3,558` LoC · `app/src` `13,901` LoC · `examples/` `5,951` LoC (8 example levels) · `scripts/` (non-test) `3,488` LoC · `8` `ast-grep` rules.

---

## Original Baseline Executive Summary (Historical Snapshot)

`greyboxed` has unusually strong **engineering guardrails** (`9.5/10`) and **architectural discipline** (`9/10`), but **41.5% of its non-test codebase lives in `scripts/`** and its actual game-engine feature surface is still early (`2.5/10`). The smartest move is **surgical replacement** of generic plumbing while protecting the deterministic simulation core and native guardrail stack as our genuine moat.

| Verdict                  | Count | Key Subsystems                                                                                                                                 | Action                                                                              |
| :----------------------- | :---: | :--------------------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------- |
| **Replace Now**          |   2   | Base64 codec (PR `#15`), editor camera & gizmos (PR `#25`)                                                                                     | Swap to native ES2025 `Uint8Array` base64 and built-in `three/addons` controls      |
| **Adopt Now**            |   3   | Playwright visual regression, `fast-check` property tests, dev-time GPU/Three.js inspectors & MCPs                                             | Add alongside existing probes; recalibrate Stryker mutation config                  |
| **Quarantine / Freeze**  |   3   | `sculta-3d` (`0.6.0`), Lane B AI asset gen, `assets-preview.ts` concurrency & duplicate blank check                                            | Pin & isolate behind `.glb` contract; keep escape hatches documented; freeze Lane B |
| **Hybrid / Adopt Later** |   9   | Character controller, orbit camera, instancing, audio, multi-touch, inspector UI, multiplayer, worker transport/serialization, perf/diff tools | Adopt only when a real game feature hits the documented trigger                     |
| **Keep Custom**          |   4   | `@greyboxed/contracts` + `@greyboxed/sim`, zero-`AGENTS.md` guardrail stack, `SceneDiagnostics` (PR `#14`), glTF SDK wrappers                  | Protect and evolve — this is the repo's real differentiation                        |

---

## Local Reality Check (`main`)

Snapshot measured on `main` (15 commits, 1 normalized prop: `crate`):

| Area                          | Non-test LoC |   Share   | Notes                                          |
| :---------------------------- | :----------: | :-------: | :--------------------------------------------- |
| `packages/contracts/src`      |     814      |   14.3%   | Shared ports, schemas, snapshots, events       |
| `packages/sim/src`            |    1,239     |   21.8%   | Deterministic Rapier3D physics & sim rules     |
| `packages/render-three/src`   |     608      |   10.7%   | Three.js WebGPU/WebGL2 adapter                 |
| `packages/app/src`            |     665      |   11.7%   | Bootstrap, HUD, input, worker bridge           |
| **Subtotal `packages/*/src`** |  **3,326**   | **58.5%** | Runtime + contract code                        |
| **`scripts/` (non-test)**     |  **2,356**   | **41.5%** | Asset pipeline, worktrees, typecheck, budgets  |
| **Total Non-test LoC**        |  **5,682**   | **100%**  | Early template footprint with heavy automation |

**Concrete parity gap verified locally:** `webglRenderer.shadowMap.enabled = true` is set **only** on the WebGL2 branch (`packages/render-three/src/renderer.ts:54`), not on the WebGPU branch. Any visual regression or shadow work needs WebGPU parity verified explicitly.

---

## Decision Architecture Map

```mermaid
flowchart TD
  Start["Audit Custom Subsystem or Tooling Gap"] --> Q1{"Is it core deterministic sim or repo guardrails?"}
  Q1 -->|Yes| Keep["Keep Custom: Protect as Moat"]
  Q1 -->|No| Q2{"Is a zero-dep native or installed OSS replacement ready?"}
  Q2 -->|Yes| Replace["Replace Now or Adopt Now"]
  Q2 -->|No| Q3{"Is the upstream tool pre-1.0, volatile, or high bus-factor?"}
  Q3 -->|Yes| Quarantine["Quarantine, Pin Exact Version, Document Escape Hatch"]
  Q3 -->|No| Hybrid["Hybrid / Adopt Later: Wait for Concrete Trigger"]

  Keep --> K1["contracts + sim + Rapier internal"]
  Keep --> K2["Zero-AGENTS.md guardrail stack"]
  Keep --> K3["SceneDiagnostics spatial CI probe"]
  Keep --> K4["glTF SDK wrappers in scripts/"]

  Replace --> R1["ES2025 Uint8Array base64"]
  Replace --> R2["three/addons OrbitControls + TransformControls"]
  Replace --> R3["Playwright toHaveScreenshot + fast-check + GPU MCPs"]

  Quarantine --> QN1["sculta-3d pinned at 0.6.0 behind .glb"]
  Quarantine --> QN2["Freeze Lane B AI mesh generation"]

  Hybrid --> H1["Rapier KinematicCharacterController / camera-controls"]
  Hybrid --> H2["BatchedMesh / InstancedMesh2 / ZzFX / howler.js"]
  Hybrid --> H3["tweakpane / lil-gui / trystero / colyseus"]
```

---

## 1. Immediate Wins (`Replace Now` / `Adopt Now`)

### 1.1 Base64 Codec (PR `#15`, 86 LoC `base64.ts`) — **Replace Now**

- **Replacement:** Native ES2025 / Baseline 2025 `Uint8Array.prototype.toBase64()` and `Uint8Array.fromBase64()`.
- **Local Verification:** Verified on Node `v26.13.1` (`typeof Uint8Array.prototype.toBase64 === "function"`, `typeof Uint8Array.fromBase64 === "function"`). Supported in Chrome 140+, Firefox 133+, Safari 18.2+.
- **Action:** Bump TS `lib`/target or add a tiny ambient `.d.ts`, delete custom 86 LoC bit-twiddling codec, and wrap `SyntaxError` into `CheckpointMismatchError`.
- **Risk / Cost:** Zero bytes added, faster native C++ implementation, standard strict alphabet/padding validation.

### 1.2 Level Editor Camera & Gizmos (PR `#25`) — **Replace Now (on promotion from spike)**

- **Replacement:** `three/addons/controls/OrbitControls.js` + `three/addons/controls/TransformControls.js` from [`mrdoob/three.js`](https://github.com/mrdoob/three.js) (MIT, ~123.7k stars, already installed at `three@0.188.0`).
- **Action:** Do not maintain custom orbit math or custom drag gizmos when promoting PR `#25` out of spike status. Reuse the official addons (0 KB new dependency).
- **Trade-off:** Keep gameplay camera (`SpringArmCamera`, PR `#23`) separate from editor controls.

### 1.3 Visual Regression Diffing (alongside PR `#14`) — **Adopt Now**

- **Replacement / Addition:** Built-in Playwright `expect(canvas).toHaveScreenshot()` from [`microsoft/playwright`](https://github.com/microsoft/playwright) (Apache-2.0, already installed at `@playwright/test@1.66.1`).
- **Important nuance:** This **complements** — and does **not** replace — `SceneDiagnostics`'s fast 144-pixel spatial/frustum/clearance probe. Use `SceneDiagnostics` for structural/spatial assertions (floor sinking, off-frustum entities, draw calls) and `toHaveScreenshot()` with a pinned Linux Docker baseline for visual regressions.

### 1.4 Property-Based Testing — **Adopt Now (devDependency)**

- **Candidate:** [`dubzzz/fast-check`](https://github.com/dubzzz/fast-check) (`v5.x`, MIT, ~5.5k stars, 0 KB prod) + `@fast-check/vitest`.
- **Best Targets:** Continuous 3D math and serialization invariants — quaternion normalization/slerp, fixed-timestep accumulator conservation, `transform-buffer` packing/unpacking round-trips, and `canonicalSerialize` determinism/order-independence.
- **Note:** Only add when starting the next sim test slice (do not alter `package.json` in this research PR).

### 1.5 Stryker Mutation Testing Calibration — **Recalibrate Now**

- **Current config (`stryker.config.mjs`):** Runs full Vitest suite with thresholds `high: 95, low: 90, break: 90`.
- **Action:**
  - Add `vitest: { related: true }` to cut redundant test runs per mutant.
  - Evaluate `ignoreStatic: true` to speed up incremental/CI mutation runs.
  - Calibrate thresholds for floating-point equivalent mutants instead of enforcing a blind `95/90/90` bar on pure 3D math code.

### 1.6 Dev-Time 3D Inspection & MCPs — **Adopt Now (local/dev tooling)**

| Tool                                                                                        | License | Approx Stars | Backend         | Role                                                                                                    |
| :------------------------------------------------------------------------------------------ | :------ | :----------: | :-------------- | :------------------------------------------------------------------------------------------------------ |
| [`BabylonJS/Spector.js`](https://github.com/BabylonJS/Spector.js)                           | MIT     |    ~1.6k     | WebGL / WebGL2  | Frame capture, draw call & shader uniform inspection                                                    |
| [`brendan-duncan/webgpu_inspector`](https://github.com/brendan-duncan/webgpu_inspector)     | MIT     |     ~389     | WebGPU          | Pipeline, bind group, and render-pass debugging                                                         |
| [`DmitriyGolub/threejs-devtools-mcp`](https://github.com/DmitriyGolub/threejs-devtools-mcp) | MIT     |     ~64      | Three.js (live) | Bridges `greyboxed`'s weak AI interactive loop (`3.5/10`) by giving coding agents live scene inspection |

---

## 2. Quarantine, Freeze & Fix Hygiene

### 2.1 `sculta-3d` (`wrong-nebula/sculta`, `v0.6.0`) — **Keep Quarantined**

- **License & Velocity:** MIT (**switched from GPL-3.0 in `0.6.0`**), explosive Dec 2026 launch (<1 month old), viral star spike (~13k → 40k+), rapid pre-1.0 churn.
- **Risk:** Single-org concentration and high bus-factor risk. Never leak `sculta-3d` types or DSL outside the build boundary.
- **Verdict:** Keep strictly quarantined behind `scripts/assets-build.ts`, pin exact version `0.6.0`, and keep `.glb` as the sole contract into the runtime.
- **Documented Escape Hatches:**
  - [`elalish/manifold`](https://github.com/elalish/manifold) (`manifold-3d`, Apache-2.0, ~2.5k stars, WASM) — deterministic CSG/manifold boolean geometry compiler.
  - Headless **Blender `bpy`** (GPL-3.0 tool, unrestricted `.glb` output) — battle-tested fallback for complex parametric or bevel/rig workflows.
  - Note: [`ahujasid/mcp-for-blender`](https://github.com/ahujasid/mcp-for-blender) (~42k stars, GPL-3.0) is an **interactive local authoring tool**, not a deterministic CI build compiler.

### 2.2 Lane B AI Asset Generation (`scripts/assets-generate.ts`) — **Freeze**

- Provider SDKs and generative 3D mesh APIs churn every 3–6 months.
- **Verdict:** Freeze Lane B and provider glue until a real game actually requires automated AI mesh generation. Keep the current `.glb` normalization/validation pipeline ready regardless of source.

### 2.3 `scripts/assets-preview.ts` Hygiene — **Fix When Scaling Past 1 Prop**

- Currently spawns **1 Vite server + 1 Chromium browser per asset** under `Promise.all`, which will thrash RAM/CPU as soon as asset counts grow past the single `crate` prop.
- Deduplicate `preview-renderer.ts`'s blank-canvas check onto PR `#14`'s shared `scene-diagnostics.ts` rather than maintaining two separate pixel-probe implementations.

---

## 3. Hybrid / Adopt Later (Triggered by Real Needs)

Do **not** install these speculatively. Wait until a real game feature crosses the trigger column.

| Subsystem                          | Recommended Candidate(s)                                                                                                                                                                                                                                                                                                                                                                                                                                             | Skipped / Avoided                                                                                                                                           | Trigger to Adopt                                                                                                                                                                      |
| :--------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Character Controller**           | Built-in Rapier `KinematicCharacterController` (`world.createCharacterController`, already installed, 0 KB extra)                                                                                                                                                                                                                                                                                                                                                    | `pmndrs/ecctrl` (~820⭐) & `BVHEcctrl` (~140⭐): hard React/R3F coupling; `JoltPhysics.js` (~616⭐) / `@babylonjs/havok` (~2.1 MB WASM SIMD same-arch only) | Levels add stairs, steep slopes, or autostepping                                                                                                                                      |
| **Non-Gameplay Orbit Camera**      | [`yomotsu/camera-controls`](https://github.com/yomotsu/camera-controls) (`v3.1.2`, MIT, ~2.5k⭐, ~15–20 KB gz)                                                                                                                                                                                                                                                                                                                                                       | Replacing `SpringArmCamera` (95 LoC, PR `#23`)                                                                                                              | Need polished smooth-damped editor/inspector orbits beyond `OrbitControls`                                                                                                            |
| **Instancing & Batching**          | Built-in `THREE.BatchedMesh` (0 KB extra, mixed geometries); [`@three.ez/instanced-mesh`](https://github.com/agargaro/instanced-mesh) (`InstancedMesh2`, `v0.3.16`, MIT, ~490⭐)                                                                                                                                                                                                                                                                                     | Custom culling/BVH instancer                                                                                                                                | Scene hits draw-call bottlenecks or needs per-instance frustum culling / BVH picking                                                                                                  |
| **Audio**                          | [`KilledByAPixel/ZzFX`](https://github.com/KilledByAPixel/ZzFX) (<1 KB gz, MIT) routed through `WebAudioView` HRTF `PannerNode`; [`goldfire/howler.js`](https://github.com/goldfire/howler.js) (~25.5k⭐, MIT, ~7 KB gz)                                                                                                                                                                                                                                             | `Tone.js` (~45–55 KB gz overkill for SFX)                                                                                                                   | ZzFX for tiny procedural synth SFX; `howler.js` when adding sampled `.ogg`/`.mp3` or music                                                                                            |
| **Multi-Touch & Gamepad**          | [`yoannmoinet/nipplejs`](https://github.com/yoannmoinet/nipplejs) (`v1.0.4`, May 2025, MIT, ~2k⭐); keep custom `GamepadInputSource` (153 LoC)                                                                                                                                                                                                                                                                                                                       | `gamecontroller.js` (stale ~2023, callback-based)                                                                                                           | Mobile build requires floating/dynamic virtual joysticks                                                                                                                              |
| **Level Inspector / Tuning UI**    | [`cocopon/tweakpane`](https://github.com/cocopon/tweakpane) (`v4.0.5`, MIT, ~4.9k⭐, zero-framework TS) or [`georgealways/lil-gui`](https://github.com/georgealways/lil-gui) (`v0.21.0`, MIT, ~1.7k⭐); optional desktop greyboxing: **TrenchBroom** (GPL-3.0, needs `.map` → `.glb`)                                                                                                                                                                                | `pmndrs/leva` (React), `pmndrs/triplex` (R3F + AGPL-3.0), `theatre-js` (stale `v0.7.0` + AGPL-3.0 studio)                                                   | Need live runtime tweaking panel or brush-based level greyboxing                                                                                                                      |
| **Live Multiplayer**               | [`@trystero-p2p/core`](https://github.com/dmotz/trystero) (`v0.25+`, MIT, ~2.9k⭐, ~19.7 KB gz); [`colyseus/colyseus`](https://github.com/colyseus/colyseus) (`0.18.x`, MIT, ~7.6k⭐, SDK ~58 KB gz); [`geckos.io`](https://github.com/geckosio/geckos.io) (BSD-3-Clause, ~1.5k⭐); [`heroiclabs/nakama`](https://github.com/heroiclabs/nakama) (Apache-2.0, ~14k⭐); [`gschup/ggrs`](https://github.com/gschup/ggrs) (`v0.12.0`, MIT/Apache-2.0, ~710⭐, Rust only) | `netplayjs` (stale `v0.4.1`), `croquet/multisynq` (vendor lock-in)                                                                                          | Trystero for serverless WebRTC P2P; Colyseus for authoritative rooms + prediction; geckos.io for raw Node WebRTC UDP; Nakama for accounts/matchmaking; ggrs only if sim moves to Rust |
| **Worker & Serialization**         | Keep custom `WorkerSimulationBridge` (217 LoC) & transferable `Float32Array` ping-pong; [`padenot/ringbuf.js`](https://github.com/padenot/ringbuf.js) (~244⭐, MPL-2.0) if COOP/COEP approved; [`kriszyp/msgpackr`](https://github.com/kriszyp/msgpackr) (`2.1.4`, MIT, ~700⭐)                                                                                                                                                                                      | `Comlink` (~1.2 KB gz hides push/transferable contract); premature ECS rewrite (`bitECS` `v0.4.0` ~1.6k⭐ / `koota` ~780⭐)                                 | Only add `ringbuf.js` with COOP/COEP headers; `msgpackr` if dropping JSON checkpoints; ECS only if game complexity demands it                                                         |
| **Perf Overlay & Non-PW PNG Diff** | [`RenaudRohlinger/stats-gl`](https://github.com/RenaudRohlinger/stats-gl) (MIT, ~292⭐, WebGL+WebGPU); [`dmtrKovalenko/odiff`](https://github.com/dmtrKovalenko/odiff) (MIT, ~3.3k⭐)                                                                                                                                                                                                                                                                                | Custom FPS/GPU timers or hand-rolled PNG diff loops                                                                                                         | Need live GPU frame-time overlay or ultra-fast CLI PNG diffs outside Playwright                                                                                                       |

---

## 4. Keep Custom (Genuine Moat)

These components are small, tightly integrated with `greyboxed`'s architecture, and deliver differentiation no drop-in OSS package matches:

1. **`@greyboxed/contracts` + `@greyboxed/sim`** — deterministic Rapier3D kept strictly internal behind clean ports, `FramePacer`, `Replay`, `SimulationCheckpoint`, `PlayerInteraction`, `RollbackArenaWorld`, `SeededPrng` (35 LoC), and `canonicalSerialize` + FNV-1a (~30 LoC).
2. **Zero-`AGENTS.md` Native Guardrail Stack** — TS `7.1.2`, Oxlint `1.100`, Biome `2.6`, Fallow `4.1`, ast-grep `0.51`, Stryker `10.3`, Vitest `5.1`, Playwright `1.66`, Lefthook. Enforces architectural boundaries, determinism, and file/duplication budgets mechanically instead of hoping agents remember prose rules.
3. **`SceneDiagnostics` (PR `#14`, 240 LoC)** — spatial/frustum/clearance/144-pixel CI probe tailored for catching classic agent 3D mistakes (cm-scale `.glb`, floating/sunk pivots, camera looking away).
4. **glTF SDK Wrappers (`scripts/assets-{normalize,optimize,validate}.ts`)** — already thin wrappers delegating to `@gltf-transform/*`, `meshoptimizer`, and `gltf-validator`. **Do NOT replace them with shell CLIs**; keeping them typed in-process avoids subprocess fragility and preserves structured error checks.

---

## 5. Uniqueness Scorecard

| Dimension                                           |    Score     | Plain-English Rationale                                                                               |
| :-------------------------------------------------- | :----------: | :---------------------------------------------------------------------------------------------------- |
| **Guardrail automation density (zero-`AGENTS.md`)** | **9.5 / 10** | Strict TS 7 + Oxlint + Biome + Fallow boundaries + ast-grep + Stryker + golden replays + Playwright   |
| **Architectural discipline**                        | **9.0 / 10** | Clean contracts/sim/render-three/app layering, push-based worker bridge, Rapier isolated inside `sim` |
| **Asset contract rigor**                            | **8.0 / 10** | Normalized `.glb` sole contract, automated optimize/validate gates, deterministic collider metadata   |
| **AI interactive loop (MCP / live inspection)**     | **3.5 / 10** | Good headless checks, but lacks live Three.js/WebGPU MCP scene inspection like PlayCanvas             |
| **Game-engine feature completeness**                | **2.5 / 10** | Single normalized prop (`crate`), WebGPU shadow parity gap, no editor UI/audio/multiplayer yet        |
| **Community maturity**                              | **1.0 / 10** | Brand-new template repo (15 commits, solo maintainer)                                                 |

---

## 6. Competitive Landscape

### 6.1 Full 3D Engines & Frameworks

| Engine / Stack                                                                                              | Maintainer & License       |   Approx Stars   | Rendering / Physics                             | AI / Determinism Edge                                         | Best Fit                                                             |
| :---------------------------------------------------------------------------------------------------------- | :------------------------- | :--------------: | :---------------------------------------------- | :------------------------------------------------------------ | :------------------------------------------------------------------- |
| **`greyboxed`**                                                                                             | Solo / template            |        —         | Three.js WebGPU/WebGL2 + Rapier3D deterministic | Zero-`AGENTS.md` guardrails, golden replays, tiny TS core     | Deterministic web games/sims built heavily by AI coding agents       |
| [**PlayCanvas**](https://github.com/playcanvas/engine)                                                      | Snap · MIT                 |      ~17.7k      | WebGPU + WebGL2                                 | Official `editor-mcp-server` & `skills`; mature visual editor | Teams wanting mature WebGPU engine + official AI MCP editor workflow |
| [**Babylon.js**](https://github.com/BabylonJS/Babylon.js)                                                   | Microsoft · Apache-2.0     |      ~26.8k      | WebGPU + WebGL2 (v9.0) + Havok WASM SIMD        | Built-in Inspector; enterprise stability                      | Heavy feature-complete 3D web apps needing Microsoft-backed engine   |
| [**Three.js**](https://github.com/mrdoob/three.js) + [**R3F**](https://github.com/pmndrs/react-three-fiber) | Community / pmndrs · MIT   | ~123.7k / ~34.8k | WebGPU + TSL + WebGL2                           | Massive ecosystem & examples                                  | React apps or custom rendering stacks where R3F ergonomics fit       |
| [**Threlte**](https://github.com/threlte/threlte)                                                           | Community · MIT            |      ~3.4k       | Three.js (Svelte)                               | Declarative Svelte 5 integration                              | Svelte teams building interactive 3D                                 |
| [**TresJS**](https://github.com/Tresjs/tres)                                                                | Community · MIT            |      ~3.8k       | Three.js (Vue)                                  | Declarative Vue 3 integration                                 | Vue teams building interactive 3D                                    |
| **Needle Engine**                                                                                           | Needle · Proprietary       |        —         | Three.js + Unity/Blender export                 | Pro plan €49/mo                                               | Studios authoring directly in Unity/Blender targeting web            |
| **Wonderland Engine**                                                                                       | Wonderland · Proprietary   |        —         | Custom WASM WebGL2/WebGPU                       | 10% royalty >$120k revenue                                    | High-perf WebXR / VR experiences                                     |
| **Rogue Engine**                                                                                            | Rogue · Proprietary        |        —         | Three.js editor                                 | Visual Unity-like workflow                                    | Three.js devs wanting a commercial visual editor                     |
| [**Bevy**](https://github.com/bevyengine/bevy)                                                              | Community · MIT/Apache-2.0 |       ~51k       | Rust/WASM (`wgpu`) + `avian3d`                  | `bevy_ggrs` rollback ECS                                      | Teams willing to pay Rust/WASM compile-time & ecosystem cost         |
| [**Godot 4**](https://github.com/godotengine/godot)                                                         | Godot Foundation · MIT     |      ~123k       | WebGL2 export / WebGPU experimental             | Full visual editor, GDScript/C#                               | Traditional cross-platform indie games with web as secondary export  |

### 6.2 AI-Agent Peer Starters

| Repository                                                                                                                              | Notable Angle                               | Relationship to `greyboxed`                                              |
| :-------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------ | :----------------------------------------------------------------------- |
| [`bandinopla/threejs-agent-game-starter`](https://github.com/bandinopla/threejs-agent-game-starter)                                     | Agent-oriented Three.js starter             | Closest conceptual peer; lighter architectural/mutation guardrails       |
| [`JarSeal/aekasha-js`](https://github.com/JarSeal/aekasha-js)                                                                           | `SharedArrayBuffer` + Rapier + ECS          | Reference point if `greyboxed` ever adopts COOP/COEP ring buffers or ECS |
| [`ryanfitzpatrickio/threejs-playground`](https://github.com/ryanfitzpatrickio/threejs-playground)                                       | Fixed-step / determinism verification focus | Direct peer validating fixed-step headless testing value                 |
| [`vibe-stack/ggez`](https://github.com/vibe-stack/ggez) (~237⭐)                                                                        | Rapid AI-assisted 3D game scaffold          | Higher speed-to-prototype, lower determinism/boundary enforcement        |
| [`instructa/viber3d`](https://github.com/instructa/viber3d)                                                                             | Vibe-coding 3D web game starter             | Prompt-first ergonomics over long-term maintainability                   |
| [`jonit-dev/vibe-coder-3d`](https://github.com/jonit-dev/vibe-coder-3d) (~54⭐)                                                         | Lightweight AI 3D starter                   | Minimal template without asset validation or mutation testing            |
| [`chongdashu/vibejam-starter-pack`](https://github.com/chongdashu/vibejam-starter-pack)                                                 | Game-jam starter kit                        | Optimized for jam speed, not replay determinism                          |
| [`majidmanzarpour/vibe-coding-starter-pack-3d-multiplayer`](https://github.com/majidmanzarpour/vibe-coding-starter-pack-3d-multiplayer) | 3D multiplayer starter                      | Useful comparison when adding live networking rooms                      |

---

## 7. Plain-English Guide: When to Pick `greyboxed` vs X

- **Pick `greyboxed`** when your game or simulation requires **headless determinism, replay verification, strict AI-agent guardrails, and zero framework lock-in** with a small readable TypeScript core.
- **Pick PlayCanvas** when you want a mature WebGPU engine **plus** a full cloud/local visual editor and **official MCP server & agent skills** out of the box.
- **Pick Babylon.js** when you want batteries-included enterprise 3D (Havok WASM, Inspector, shaders, GUI) backed by Microsoft and Apache-2.0.
- **Pick Three.js + R3F / Threlte / TresJS** when your 3D scene lives inside an existing React/Svelte/Vue product app rather than a standalone deterministic simulation.
- **Pick Bevy** when you are happy writing **Rust** and want native-speed ECS + `bevy_ggrs` rollback netcode.
- **Pick Godot 4** when web is a secondary export target and you want a full traditional game editor with animation trees, tilemaps, and desktop/mobile exports.

---

## 8. Recommended Next Steps (Priority Order)

1. **Fix WebGPU shadow parity** (`packages/render-three/src/renderer.ts:54` only enables `shadowMap` on WebGL2).
2. **Replace custom base64 codec (PR `#15`)** with native `Uint8Array.prototype.toBase64` / `fromBase64` + `CheckpointMismatchError` wrapper.
3. **Adopt `OrbitControls` + `TransformControls`** when promoting level editor spike (PR `#25`).
4. **Add Playwright `toHaveScreenshot()`** alongside `SceneDiagnostics` (PR `#14`) with a pinned Linux Docker baseline.
5. **Add `fast-check` + `@fast-check/vitest`** as devDependencies for quaternion, accumulator, `transform-buffer`, and `canonicalSerialize` properties.
6. **Recalibrate `stryker.config.mjs`** (`vitest: { related: true }`, evaluate `ignoreStatic: true`, tune float math thresholds).
7. **Fix `scripts/assets-preview.ts`** concurrency and deduplicate blank-canvas check onto `scene-diagnostics.ts` before adding a second `.glb` prop.
8. **Keep `sculta-3d` pinned at `0.6.0`** behind `scripts/assets-build.ts` and keep Lane B frozen.
