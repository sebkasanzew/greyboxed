# Visual Regression Testing

`greyboxed` pairs structural **Scene Diagnostics** assertions (`pnpm test:e2e`) with an opt-in Playwright pixel regression suite (`pnpm test:visual`).

## How This Complements Scene Diagnostics

| Check                                                            | Suite                                           | What it proves                                                                                                        | CI Gate                                                                                     |
| ---------------------------------------------------------------- | ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| **Scene Diagnostics** (`window.__GREYBOXED_SCENE_DIAGNOSTICS__`) | `pnpm test:e2e` (`packages/app/e2e/`)           | Numeric invariants: `tick`, non-blank framebuffer, triangle count, camera frustum visibility, player ground clearance | Required on every PR (`e2e` job)                                                            |
| **Visual Regression Baselines** (`toHaveScreenshot`)             | `pnpm test:visual` (`packages/app/e2e-visual/`) | Pixel-level appearance: lighting, shaders, reticle, frosted glass backdrop blur, layout alignment, popover placement  | Opt-in (isolated from `pnpm test:e2e` so OS font/SwiftShader drift never breaks normal E2E) |

## Suite Architecture

- **Config**: `playwright.visual.config.ts` (uses a dedicated per-worktree port `5200 + worktreeSlot * 2`, overridable via `E2E_VISUAL_LOCAL_PORT`, and `VISUAL_REUSE_SERVER=1` to reuse a local dev server).
- **Specs**: `packages/app/e2e-visual/visual-regression.spec.ts` (kept separate from `packages/app/e2e/`).
- **Project**: `chromium-local` (`Desktop Chrome`, `1280x720`, `deviceScaleFactor: 1`, `reducedMotion: "reduce"`, SwiftShader ANGLE flags matching `playwright.config.ts`).
- **Thresholds**: `maxDiffPixelRatio: 0.015`, `animations: "disabled"`.
- **Snapshot template**: `{testDir}/__screenshots__/{arg}-{platform}{ext}` so macOS (`-darwin.png`) and Linux (`-linux.png`) baselines never collide.
- **Reports**: Written to the gitignored `playwright-report/` folder (`html` reporter with `open: "never"`).

## Captured Baselines

| Snapshot                           | Route & State                                                                  | Stabilization                                                                                          |
| ---------------------------------- | ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------ |
| `release-default.png`              | `/` clean release viewport (canvas + reticle, zero debug chrome)               | `document.fonts.ready`, `tick >= 1`, player grounded, non-blank framebuffer, 4 stable animation frames |
| `dev-workbench-inspect.png`        | `/?dev=1` with `courtyard` level loaded in Inspect mode                        | `document.fonts.ready`, `courtyard` selected, `crate.glb` HTTP 200 loaded, 4 stable animation frames   |
| `dev-workbench-schema-popover.png` | `/?dev=1` with `courtyard` loaded and Schema popover open beside the left rail | Same as above plus `schema-popover-content`, badges, and copy button visible                           |

## Workflow

```mermaid
flowchart LR
  A["UI / shader / asset change"] --> B["pnpm test:visual"]
  B -->|Matches baseline| C["Pass (0 regressions)"]
  B -->|Pixel diff > 1.5%| D["Inspect playwright-report diff"]
  D -->|Bug| E["Fix code & re-run test:visual"]
  D -->|Intended change| F["pnpm test:visual:update"]
  F --> G["Commit updated PNG baseline"]
```

## Local Commands

```bash
# Verify against existing baselines for the current OS platform
pnpm test:visual

# Regenerate baselines for the current OS platform after an intended visual change
pnpm test:visual:update

# Open the interactive HTML pixel diff report after a failure
pnpm exec playwright show-report
```

## Linux CI Parity with Docker

Font rasterization and headless SwiftShader WebGL/WebGPU output differ slightly between macOS and Linux. Always generate or verify `-linux.png` baselines inside the official Playwright Docker image matching the installed `@playwright/test` version (`1.66.1`):

```bash
docker run --rm --ipc=host \
  -v "$PWD":/work -w /work \
  mcr.microsoft.com/playwright:v1.66.1-noble \
  bash -lc "corepack enable && pnpm install --frozen-lockfile && pnpm test:visual:update"
```

Verify determinism by running `pnpm test:visual` twice inside the container before committing the updated `packages/app/e2e-visual/__screenshots__/*-linux.png` files:

```bash
docker run --rm --ipc=host \
  -v "$PWD":/work -w /work \
  mcr.microsoft.com/playwright:v1.66.1-noble \
  bash -lc "corepack enable && pnpm test:visual && pnpm test:visual"
```

> Never rename a `-darwin.png` baseline to `-linux.png`. Update Linux baselines only from the pinned Playwright Docker image.
