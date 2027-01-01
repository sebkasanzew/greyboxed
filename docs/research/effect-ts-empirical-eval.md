# Empirical Evaluation of Effect.ts (`effect@4.2.3`) for `greyboxed`

> **Plain-English TL;DR:** **Do Not Adopt in Core.** We ran a controlled single-shot A/B benchmark with `flash_lite` comparing plain TypeScript + Zod + `AbortController` (**Control**) against `effect@4.2.3` armed with a verified 1-page v4 cheatsheet (**Effect**) on two real `greyboxed` async tasks (22 hidden Vitest grading tests total), alongside Vite 8 bundle sizing, TS 7.1.2 / Oxlint / Biome checks, and a 60 Hz simulation microbenchmark. Control passed **16 / 22 (72.7%)** tests with **1** TS 7 error; Effect passed **3 / 22 (13.6%)** tests with **18** TS 7 errors, **15** Oxlint errors, **+18.9%** more LOC, **13.1×** larger unpacked install size than Zod, and **20.28×–58.11×** slower 60 Hz tick execution.

## Agent-Dev Benefit Verdict

| Dimension                           | Rating / Status                      | Rationale                                                                                                                                                                                                |
| ----------------------------------- | ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Overall Verdict**                 | **Do Not Adopt in Core**             | Negative ROI for both runtime performance and LLM agent reliability on `effect@4.2.3` vs existing Zod + `AbortController` + pure TS contracts.                                                           |
| **Agent-Dev Benefit (Single-Shot)** | **Negative** (`3/22` vs `16/22`)     | Even with a verified 1-page `effect@4.2.3` cheatsheet, `flash_lite` hit `await`-in-generator syntax errors (`1b-effect`) and hallucinated 7 removed Effect v3 / non-existent APIs (`2b-effect`).         |
| **TS 7.1.2 Compatibility**          | **PASS** (0 internal `.d.ts` errors) | `effect@4.2.3` itself compiles cleanly under `strict`, `exactOptionalPropertyTypes`, `noUncheckedIndexedAccess`, `noPropertyAccessFromIndexSignature`, `verbatimModuleSyntax`, and `erasableSyntaxOnly`. |
| **Oxlint Friction**                 | **PASS with caveat**                 | `.oxlintrc.json` enables `eslint(no-underscore-dangle)` via `suspicious: error`; reading `err._tag` on `Data.TaggedError` fails unless narrowed via `instanceof` or `Effect.catchTag`.                   |
| **Production App Delta**            | **0.00 kB**                          | Keeping `effect` out of `@greyboxed/app` preserves the existing `index.html` and `level` chunk footprint.                                                                                                |

## Architecture Recommendation by Package

```mermaid
flowchart LR
  subgraph Core["Core Packages — Do Not Adopt Effect.ts"]
    C["@greyboxed/contracts\n(Pure types & Zod schemas)"]
    S["@greyboxed/sim\n(60 Hz deterministic loop\n20x-58x slower with Effect)"]
    R["@greyboxed/render-three\n(WebGPU/WebGL2 behind RenderViewPort)"]
    A["@greyboxed/app\n(Composition root, workers, UI\n0.00 kB bundle delta)"]
  end

  subgraph Tooling["CLI / Build Scripts — Optional Niche Only"]
    SC["scripts/\n(Keep plain Node/TS today;\nonly revisit Effect v4 if complex\nmulti-step CLI orchestration arises)"]
  end

  C --> S
  C --> R
  C --> A
  S --> A
  R --> A
```

| Package                   | Recommendation       | Reason                                                                                                                                            |
| ------------------------- | -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@greyboxed/contracts`    | **Do Not Adopt**     | Pure types/schemas only; `effect` Schema alone adds **+50.05 kB raw / +13.35 kB gzip** over `effect` core while repo already ships `zod@4.6.7`.   |
| `@greyboxed/sim`          | **Do Not Adopt**     | Fixed 60 Hz deterministic simulation loop; Effect adds **20.28×–58.11×** CPU overhead and **2.26×–6.56×** heap allocation per tick.               |
| `@greyboxed/render-three` | **Do Not Adopt**     | Frame-bound WebGPU/WebGL2 rendering behind `RenderViewPort`; zero need for Effect fibers or runtime.                                              |
| `@greyboxed/app`          | **Do Not Adopt**     | Worker bridges and HUD already use clean `AbortController` + `@ui-sdk` + `zod`; avoids **62.99–113.04 kB raw** runtime weight.                    |
| `scripts/`                | **Defer (Plain TS)** | Only theoretical future niche for Effect v4 if heavy retry/concurrency CLI pipelines emerge; not justified today given agent v3/v4 API confusion. |

## Methodology & Transparency

- **Environment:** Node `v24+`, TypeScript `7.1.2`, Vite `8.4.6`, Oxlint `1.100.0`, Biome `2.6.12`, Vitest `5.1.2`, repo base commit `f0a9a1f`.
- **Arms:**
  - **Control (`1a-control`, `2a-control`)**: `zod@4.6.7` + native `async`/`await` + `AbortController`.
  - **Effect (`1b-effect`, `2b-effect`)**: `effect@4.2.3` + a verified 1-page `effect@4.2.3` cheatsheet (every cheatsheet snippet pre-verified under TS 7.1.2, Oxlint `--type-aware --deny-warnings`, and Biome).
- **Tasks:**
  - **Task 1 (`LevelBundleLoader`, 12 hidden tests):** Fetch with retry/backoff (max 3 attempts on `NetworkError` only), per-attempt timeout (`TimeoutError`, no retry), `AbortSignal` cancellation (pre-aborted, mid-fetch, mid-acquisition), JSON parse & manifest validation (including duplicate asset IDs), sequential asset acquisition with zero-leak rollback, and concurrent call isolation.
  - **Task 2 (`SessionController`, 10 hidden tests):** `init` / `loadLevel` / `exportReplay` / `dispose` lifecycle, schema validation of `LevelConfig`, overlapping `loadLevel` supersede semantics (`SupersededError`, hanging load #1 must not block #2, stale rejection must not poison session), idempotent `dispose()` settling all in-flight calls even when the backend hangs, post-dispose `DisposedError`, and isolated concurrent `exportReplay` errors.
- **Model & Loop:** Single-shot generation with `flash_lite` — no interactive `tsc` or Vitest repair loop. Each arm was then graded blindly against the hidden Vitest suite plus strict `tsc`, `oxlint --type-aware --deny-warnings`, and `biome check`.
- **Sample-size caveat (`n = 1` per arm):** A single-shot `n = 1` run with a fast, low-cost model does not prove frontier models cannot write valid Effect v4 code after multi-turn compiler feedback. For example, a single `tsc` pass would immediately catch `2a-control`'s `parseResult.value` typo (potentially lifting Control from `5/10` to `9/10` on Task 2) as well as `1b-effect`'s `await`-in-generator syntax error and `2b-effect`'s renamed v3 methods. What this experiment **does** demonstrate clearly is the out-of-the-box agent ergonomics gap: even with an accurate v4 cheatsheet directly in context, `effect@4.2.3`'s breaking API surface creates far more friction and hallucination than plain TypeScript + Zod.

## A/B Scorecard

| Metric                                             |            `1a-control` (Task 1) |                                                                               `1b-effect` (Task 1) |                              `2a-control` (Task 2) |                                                                                    `2b-effect` (Task 2) |       Control Total |              Effect Total |
| -------------------------------------------------- | -------------------------------: | -------------------------------------------------------------------------------------------------: | -------------------------------------------------: | ------------------------------------------------------------------------------------------------------: | ------------------: | ------------------------: |
| **Hidden Tests Passed**                            |              **11 / 12** (91.7%) |                                                                                  **0 / 12** (0.0%) |                                 **5 / 10** (50.0%) |                                                                                      **3 / 10** (30.0%) | **16 / 22** (72.7%) |        **3 / 22** (13.6%) |
| **Unhandled Rejections**                           |                                0 |                                                                                     0 (parse fail) |                                                  1 |                                                                                                       3 |                   1 |                         3 |
| **TS 7.1.2 Strict Errors**                         |                            **0** |                                                                                                  3 |                                              **1** |                                                                                                      15 |               **1** |                        18 |
| **Oxlint Errors** (`--type-aware --deny-warnings`) |                                7 |                                                                                        2 (aborted) |                                              **0** |                                                                                                      13 |               **7** |                        15 |
| **Biome Errors** (format / imports)                |                                2 |                                                                                        3 (aborted) |                                                  2 |                                                                                                       2 |               **4** |                         5 |
| **Lines of Code (`wc -l`)**                        |                          **269** |                                                                                       317 (+17.8%) |                                            **171** |                                                                                            206 (+20.5%) |             **440** |              523 (+18.9%) |
| **Idiomatic Primitives Used**                      | `AbortController`, Zod `.refine` | Partial (`Data.TaggedError`, `timeoutOrElse`, `Effect.result`); skipped `acquireRelease` & `retry` | `AbortController`, `Promise.race`, Zod `safeParse` | Partial (`Data.TaggedError`, `Schema.Struct`); hallucinated v3 `catchAll*` / `Cause.*` / `currentFiber` |      Clean baseline | Mixed + v3 hallucinations |

### Primary Failure Causes

- **`1a-control` (11/12):** Failed only test #6. The timeout callback sets `timedOut = true` and aborts `attemptController`, not `abortController`, so the `catch` block checks `if (abortController.signal.aborted)` (`false`) and retries the timeout as a `NetworkError`. Oxlint flagged 6 `eslint(no-await-in-loop)` errors and 1 unnecessary `as LevelManifest` assertion.
- **`1b-effect` (0/12):** Module failed Vite/Oxc transform with 2 parse errors (`TS1308`): raw `await deps.releaseAssetHandle(handle)` inside a non-async `Effect.gen(function* () { ... })` generator at lines 253 and 274. Also hit `TS2322` at line 103 (`options.timeoutMs` not narrowed inside closure). Did not use `Effect.acquireRelease` or `Effect.retry`.
- **`2a-control` (5/10):** Zero Oxlint errors! Failed tests #1, #3, #4, #5 from a single typo at line 85: `parseResult.value` instead of `parseResult.data` on `ZodSafeParseSuccess` (`TS2339`). Vitest stripped types and passed `undefined` into `backend.loadLevel(undefined)`. Failed test #6 because `exportReplay()` never races against disposal/abort, so a hanging backend export blocks `dispose()` settlement. One unhandled rejection (`stale backend boom`) occurred in test #5 after the early `TypeError`.
- **`2b-effect` (3/10):** Severe Effect v3 → v4 hallucination despite the cheatsheet. Imported unused `Deferred` and `Exit`, and called 7 non-existent APIs: `Fiber.RuntimeFiber`, `Effect.currentFiber`, `Effect.catchAllCause`, `Effect.catchAll`, `Cause.isInterrupt`, `Cause.isInterrupted`, and `Cause.failureOption`. Also wrapped `yield*` in synchronous `try/catch` and returned `Data.TaggedError` (`_tag`) where `SessionError` (`tag`) was expected. Tests #2, #9, and #10 passed only because they never entered the broken `loadLevel` / `dispose` paths.

## Per-Test Hidden Grading Matrix (All 22 Tests)

### Task 1: `LevelBundleLoader` (12 Tests)

| #   | Test Case                                                                        | `1a-control` | `1b-effect` | Notes                                                                   |
| --- | -------------------------------------------------------------------------------- | :----------: | :---------: | ----------------------------------------------------------------------- |
| 1   | Happy path fetches, validates, and acquires all asset handles in order           |     PASS     |    FAIL     | `1b`: Oxc parse error (`await` in `Effect.gen` L253, L274)              |
| 2   | Retries transient `NetworkError` and succeeds on attempt 2 with `backoffMs * 1`  |     PASS     |    FAIL     | `1b`: parse error                                                       |
| 3   | Exhausts max retries (3 attempts) and returns `NetworkError` with `attempts=3`   |     PASS     |    FAIL     | `1b`: parse error                                                       |
| 4   | Does NOT retry on `ParseError` (exactly 1 attempt)                               |     PASS     |    FAIL     | `1b`: parse error                                                       |
| 5   | Does NOT retry on `ValidationError` (invalid `gravityY`, empty `id`)             |     PASS     |    FAIL     | `1b`: parse error                                                       |
| 6   | Enforces `timeoutMs` per attempt, does NOT retry, returns `TimeoutError`         |   **FAIL**   |    FAIL     | `1a`: returned `NetworkError` (checked wrong signal); `1b`: parse error |
| 7   | Mid-flight `AbortSignal` during fetch/backoff returns `AbortedError` immediately |     PASS     |    FAIL     | `1b`: parse error                                                       |
| 8   | Pre-aborted signal returns `AbortedError` without calling `fetchText`            |     PASS     |    FAIL     | `1b`: parse error                                                       |
| 9   | Mid-flight `AbortSignal` during asset acquisition releases acquired handles      |     PASS     |    FAIL     | `1b`: parse error                                                       |
| 10  | Failure acquiring asset #2 releases asset #1 (zero leaks, no double release)     |     PASS     |    FAIL     | `1b`: parse error                                                       |
| 11  | Rejects duplicate asset IDs with `ValidationError` and acquires zero handles     |     PASS     |    FAIL     | `1b`: parse error                                                       |
| 12  | Concurrent independent `loadBundle` calls do not interfere                       |     PASS     |    FAIL     | `1b`: parse error                                                       |

### Task 2: `SessionController` (10 Tests)

| #   | Test Case                                                                           | `2a-control` | `2b-effect` | Notes                                                                                              |
| --- | ----------------------------------------------------------------------------------- | :----------: | :---------: | -------------------------------------------------------------------------------------------------- |
| 1   | Happy path `init`, `loadLevel`, and `exportReplay`                                  |   **FAIL**   |  **FAIL**   | `2a`: `parseResult.value` is `undefined`; `2b`: `Effect.catchAllCause is not a function`           |
| 2   | Invalid `loadLevel` fails ONLY that call; concurrent `exportReplay` succeeds        |     PASS     |    PASS     | Both short-circuit before the buggy `loadLevel` execution path                                     |
| 3   | Overlapping `loadLevel` #1 & #2 (#1 slower) → #1 `SupersededError`, #2 wins         |   **FAIL**   |  **FAIL**   | `2a`: `parseResult.value` typo; `2b`: `Effect.catchAllCause is not a function`                     |
| 4   | Overlapping `loadLevel` #1 hangs forever → #2 completes, #1 `SupersededError`       |   **FAIL**   |  **FAIL**   | `2a`: `parseResult.value` typo; `2b`: `Effect.catchAllCause is not a function` (+ unhandled rej)   |
| 5   | Stale backend rejection after supersede does not crash or poison newer load         |   **FAIL**   |  **FAIL**   | `2a`: `parseResult.value` typo (+ unhandled rej); `2b`: `Effect.catchAllCause is not a function`   |
| 6   | `dispose()` settles all in-flight `loadLevel` & `exportReplay` even if hanging      |   **FAIL**   |  **FAIL**   | `2a`: `exportReplay()` lacks abort race (202ms timeout); `2b`: `Effect.catchAll is not a function` |
| 7   | `dispose()` is idempotent — `backend.dispose()` called once across concurrent calls |     PASS     |  **FAIL**   | `2b`: `Effect.catchAll is not a function` (+ unhandled rej)                                        |
| 8   | Calls after `dispose()` fail cleanly with `DisposedError` without calling backend   |     PASS     |  **FAIL**   | `2b`: `Effect.catchAll is not a function` inside `dispose()` setup                                 |
| 9   | Backend `exportReplay` error returns `BackendError` only for that call              |     PASS     |    PASS     | Neither hits the buggy `loadLevel`/`dispose` code paths                                            |
| 10  | Concurrent `exportReplay` calls stay isolated when one fails                        |     PASS     |    PASS     | Both isolate independent calls                                                                     |

## Bundle Size & Install Footprint (Vite 8.4.6)

| Artifact / Package                            |      Raw Size |    Gzip Size | Notes                                                                 |
| --------------------------------------------- | ------------: | -----------: | --------------------------------------------------------------------- |
| `effect@4.2.3` core (no Schema)               |  **62.99 kB** | **17.69 kB** | Minimal `Effect.gen` / `tryPromise` / `timeoutOrElse` / `retry` probe |
| `effect@4.2.3` core + `Schema`                | **113.04 kB** | **31.04 kB** | `+50.05 kB` raw / `+13.35 kB` gzip delta for `Schema` alone           |
| `zod@4.6.7` manifest probe                    | **109.89 kB** | **26.17 kB** | Standalone manifest validation benchmark                              |
| Existing `@greyboxed/app` `level-w_Vt1YLG.js` |  **88.72 kB** | **24.94 kB** | Current Zod chunk already shipped in `dist/assets/`                   |
| `@greyboxed/app` chunk budget                 |      `500 kB` |            — | Enforced by `scripts/check-bundle-budget.ts`                          |

**Unpacked npm footprint:** `effect@4.2.3` is **16.06 MB download / 80.42 MB unpacked (4,768 files, 150 top-level modules)** with zero runtime/peer deps (MIT). By comparison, `zod@4.6.7` is **6.15 MB unpacked (840 files)** — **13.1×** smaller on disk. (Note: `effect@3.22.6` also pulls `fast-check` and `@standard-schema/spec` as runtime dependencies; `effect@4.2.3` removed them.)

## 60 Hz Simulation Microbenchmark

Measured in Node `v24+` with `--expose-gc`, `10,000` warmup ticks, `50,000` measured ticks × 3 runs (identical sink checksum `2.198595` across all modes):

| Mode                         | Median µs / tick | p99 Sample µs / tick | Run Spread (µs/tick)       | Slowdown vs Sync | Median Heap Delta | Heap Ratio |
| ---------------------------- | ---------------: | -------------------: | -------------------------- | ---------------: | ----------------: | ---------: |
| **Pure Sync Baseline**       |    **0.0152 µs** |             0.166 µs | `[0.0159, 0.0152, 0.0147]` |        **1.00×** |       **8.60 MB** |  **1.00×** |
| **Effect Direct Sync**       |        0.3083 µs |             0.917 µs | `[0.3083, 0.1634, 0.3275]` |       **20.28×** |          19.39 MB |  **2.26×** |
| **Effect.gen (Single Step)** |        0.8008 µs |             2.250 µs | `[0.7287, 0.8991, 0.8008]` |       **52.68×** |          42.21 MB |  **4.91×** |
| **Effect.gen (Two Step)**    |        0.8833 µs |             2.167 µs | `[0.7272, 0.8967, 0.8833]` |       **58.11×** |          56.44 MB |  **6.56×** |

While sub-microsecond per call looks small in isolation, a **20×–58×** CPU tax and **2.3×–6.6×** GC churn inside `@greyboxed/sim`'s fixed-timestep inner loop buys zero determinism benefit and directly degrades frame headroom and replay throughput.

## Side-by-Side Real `flash_lite` Code Excerpts

### 1. Task 1 Timeout Handling & Cleanup (`1a-control` vs `1b-effect`)

In **`1a-control/index.ts` (L119–L135)** — clean structure, one subtle wrong-signal bug (`attemptController` aborted, `abortController` checked):

```ts
if (abortController.signal.aborted) {
  if (timedOut && timeoutMs !== undefined) {
    return {
      ok: false,
      error: { tag: "TimeoutError", timeoutMs },
    };
  }
  return { ok: false, error: { tag: "AbortedError", message: "Operation aborted" } };
}
```

In **`1b-effect/index.ts` (L249–L257)** — skipped `Effect.acquireRelease` and wrote illegal `await` inside `Effect.gen`, crashing Vite/Oxc before a single test ran:

```ts
if (acquisitionFailed && acquisitionError !== undefined) {
  // Release all already acquired handles
  for (const handle of acquiredHandles) {
    try {
      await deps.releaseAssetHandle(handle); // TS1308: only allowed in async functions
    } catch {
      // ignore release errors during cleanup
    }
  }
```

### 2. Task 2 Validation & Concurrency (`2a-control` vs `2b-effect`)

In **`2a-control/index.ts` (L79–L86)** — clean `safeParse`, single TS7-caught typo (`.value` instead of `.data`) broke 4 tests at runtime under Vitest:

```ts
const parseResult = LevelConfigSchema.safeParse(rawInput);
if (!parseResult.success) {
  const message = parseResult.error.issues.map((i) => i.message).join("; ");
  return { ok: false, error: { tag: "ValidationError", message } };
}

const config = parseResult.value; // TS2339: ZodSafeParseSuccess has .data, not .value
```

In **`2b-effect/index.ts` (L119–L121 & L150–L156)** — hallucinated removed Effect v3 and invented APIs even with a verified `effect@4.2.3` cheatsheet in context:

```ts
// Set ourselves as active load fiber
const fiber = yield* Effect.currentFiber; // TS2339: does not exist in effect@4.2.3
activeLoadFiber = fiber;
// ...
const wrapped = Effect.catchAllCause(program, (cause) => { // Runtime TypeError in v4
  if (Cause.isInterrupted(cause)) { // TS2551: does not exist in v4
    return Effect.fail(new SupersededError({ levelId }));
  }
  const failure = Cause.failureOption(cause); // TS2339: does not exist in v4
```

## Key `effect@4.2.3` Breaking Changes Observed

Documented directly from the installed `effect@4.2.3` package during cheatsheet verification (these drove `2b-effect`'s hallucinations):

- `Either` removed → replaced by `Result` (`Effect.result`, `Schema.decodeUnknownResult`)
- `ServiceMap` does not exist → `Context.Service`
- `Effect.fork` removed → `Effect.forkChild`, `Effect.forkIn`, `Effect.forkDetach`
- `Fiber.await` removed → `Fiber.join`, `Fiber.awaitAll`
- `Schedule.both` / `intersect` / `union` removed → `Effect.retry({ schedule, times, while })`
- `Effect.timeoutOrElse` takes `{ duration, orElse }` (not `onTimeout`)
- `Effect.catchAll` / `Effect.catchAllCause` removed → `Effect.catch` / `Effect.catchCause`

## Actionable Conclusion

Keep `greyboxed` on **pure TypeScript + `zod@4.6.7` + standard `AbortController`** across all workspace packages. Do **not** add `effect` to `package.json`. Revisit only if a standalone CLI tool inside `scripts/` requires complex structured concurrency and Effect v4 training/tooling maturity catches up with strict LLM coding agents.

Explore the interactive breakdown at **`/playground-effect-eval.html`**.
