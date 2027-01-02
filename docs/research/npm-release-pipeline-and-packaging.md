# npm Release Pipeline & Packaging for `greyboxed` (`0.x`)

> **Scope:** Primary-source evaluation of TypeScript 7.1.2 library bundling, `0.x` monorepo versioning, tarball verification, and npm OIDC Trusted Publishing for transforming `greyboxed` (`@greyboxed/contracts`, `@greyboxed/sim`, `@greyboxed/render-three`, and future `greyboxed` / `@greyboxed/cli` packages) into publishable ESM-only npm packages.

## Summary Verdict

| Decision Area                 | Winner                                           | Version Installed         | Why                                                                                                                                                                                                                                        |
| ----------------------------- | ------------------------------------------------ | ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Library Bundler + `.d.ts`** | **`tsdown`** (Rolldown + `rolldown-plugin-dts`)  | `0.23.13`                 | Native `typescript@7.1.2` `.d.ts` emit, same Rust engine family as Vite 8 (`rolldown@1.6.0`), built-in `deps.neverBundle`, code-splits multi-entry packages (`@greyboxed/contracts` + `./testing`), 332 ms total build for all 3 packages. |
| **Manifest & Type Gate**      | **`publint` + `@arethetypeswrong/cli`** (`attw`) | `0.3.25` / `0.18.6`       | Validates packed `.tgz` tarballs directly (`--strict` and `--profile esm-only`) alongside custom `workspace:*` + OIDC `repository.url` manifest checks.                                                                                    |
| **Monorepo `0.x` Versioning** | **Changesets** (`fixed` group)                   | `@changesets/cli@3.2.0`   | Explicit, human/agent-editable `.changeset/*.md` files with migration notes for breaking `0.x` minors; lockstep `fixed` group; zero git-history rewriting when fixing bump severity.                                                       |
| **CI Publishing Auth**        | **npm OIDC Trusted Publishing**                  | `npm >= 11.5.1` (Node 26) | Zero long-lived `NPM_TOKEN` secrets; GitHub Actions `id-token: write` mints short-lived tokens with automatic Sigstore provenance attestations.                                                                                            |
| **Zero-Build Workspace Dev**  | **`publishConfig.exports`** + `files: ["dist"]`  | `pnpm@12.31.0`            | Workspace `exports` remain `./src/index.ts` (and `./testing/index.ts`); `pnpm pack` empirically rewrites `exports`, `types`, and `workspace:*` → `0.1.0` inside `.tgz` tarballs.                                                           |

## 1. Bundling Stack Comparison (TypeScript 7.1.2 + Vite 8 / Rolldown)

`greyboxed` uses `typescript@7.1.2` (native compiler, ADR `0002`), `vite@8.4.6` (Rolldown), strict `tsconfig.base.json` (`erasableSyntaxOnly`, `exactOptionalPropertyTypes`, `noUncheckedIndexedAccess`, `verbatimModuleSyntax`), and extensionless relative imports inside package source (e.g., `export { ... } from "./assets"`).

| Criterion                                                             | **`tsdown` (`0.23.13`)**                                                                                                                                                            | **`tsup` (esbuild-based)**                                                         | **Raw `tsc` (TS 7 emit + `isolatedDeclarations`)**                                             |
| --------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| **TypeScript 7.1.2 support**                                          | **Native** — declares peer `"typescript": "^5.0.0 \|\| ^6.0.0 \|\| ^7.0.0"`; verified log: `Emit types with typescript@7.1.2`.                                                      | Legacy; esbuild bundles JS while `.d.ts` relies on older TS JS compiler API hooks. | Native JS/DTS emit, no bundling.                                                               |
| **Extensionless relative imports (`./assets`)**                       | Handled natively by Rolldown (`moduleResolution: "Bundler"`).                                                                                                                       | Handled by esbuild.                                                                | Fails under `moduleResolution: "NodeNext"` unless every internal import is rewritten to `.js`. |
| **Multi-entry code splitting (`@greyboxed/contracts` + `./testing`)** | **Automatic** — emits `dist/index.js`, `dist/testing.js`, and shared chunk `dist/src-*.js` + shared `.d.ts` chunk with zero duplication.                                            | Optional splitting; weaker `.d.ts` chunking.                                       | Emits mirror file tree (`dist/src/*`, `dist/testing/*`); exposes internal filenames.           |
| **Vite 8 / Rolldown alignment**                                       | Same Rolldown + Oxc core; `deps.neverBundle` cleanly preserves `three`, `three/addons/*`, `@dimforge/rapier3d-deterministic-compat`, `zod`, `stats-gl`, and `@greyboxed/contracts`. | Separate bundler (esbuild) from Vite 8's Rolldown.                                 | No externalization or chunking semantics.                                                      |
| **Optional `isolatedDeclarations` fast path**                         | Supported automatically via Oxc (`oxc-transform`) if `isolatedDeclarations: true` is adopted later — zero config change.                                                            | Not natively integrated.                                                           | Requires adding explicit return types across every exported symbol in all packages now.        |
| **Measured build time (all 3 packages, JS + `.d.ts`)**                | **229 ms parallel wall-clock** (`contracts`: 229 ms, `render-three`: 169 ms, `sim`: 150 ms; sequential: 332 ms).                                                                    | N/A (uninstalled)                                                                  | N/A (blocked on extensionless imports).                                                        |

### Key Verified Findings

1. **`tsdown` + `rolldown-plugin-dts@0.31.3` handles TS 7.1.2 out of the box** without installing `@typescript/typescript6` (preserving ADR `0002`).
2. **`@greyboxed/contracts/testing` imports `vitest`**: declaring `vitest` as an optional `peerDependency` (`peerDependenciesMeta.vitest.optional: true`) and keeping it external via `deps.neverBundle` prevents bundling `vitest` into `dist/testing.js` while keeping runtime `@greyboxed/contracts` free of test dependencies.
3. **`three/addons/*` subpaths and dynamic `import("stats-gl")`**: regex externalization (`/^three(\/|$)/`, `/^stats-gl(\/|$)/`, `/^@dimforge\/rapier3d-deterministic-compat(\/|$)/`) leaves all addons, WASM runtimes, and lazy telemetry imports external for the consumer's bundler.
4. **`fixedExtension: false`** emits clean `.js` and `.d.ts` files matching `"type": "module"` across all packages.
5. **Target inference**: `tsdown` infers `target: node24.0.0` from `engines.node: ">=24"` while `platform: "neutral"` avoids injecting Node built-ins into browser-safe packages like `@greyboxed/render-three`.
6. **Note on `isolatedDeclarations`**: We did **not** force `isolatedDeclarations: true` in Wave 1 to keep the diff strictly out of runtime source files. Because `tsdown` already emits all 3 packages' `.d.ts` in 332 ms total via native TS 7.1.2, `isolatedDeclarations` + Oxc remains a zero-friction optional optimization if package count grows substantially.

Sources:

- `tsdown` official docs & package metadata: `npm view tsdown@0.23.13 peerDependencies` (`typescript: "^5.0.0 || ^6.0.0 || ^7.0.0"`), [tsdown.dev](https://tsdown.dev/options/dts), [tsdown.dev/options/tsup-comparison](https://tsdown.dev/guide/migrate-from-tsup)
- `rolldown-plugin-dts@0.31.3` verified locally against `typescript@7.1.2`
- TypeScript `isolatedDeclarations` reference: [typescriptlang.org](https://www.typescriptlang.org/tsconfig/#isolatedDeclarations)

## 2. `0.x` Monorepo Versioning: Changesets vs. Release Please

`greyboxed` uses Three.js-style `0.x` versioning (`0.minor.patch`): `patch` for fixes, `minor` for features **or** breaking changes (with migration notes), staying on `0.x` until API stability warrants `1.0.0`.

| Criterion                                     | **Changesets (`@changesets/cli@3.2.0`)**                                                                                                                                           | **Release Please**                                                                                                                  |
| --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| **Change intent source**                      | Explicit `.changeset/*.md` file committed in each PR.                                                                                                                              | Derived solely from Conventional Commit subjects/footers.                                                                           |
| **Lockstep versioning**                       | First-class `fixed: [[...]]` group in `.changeset/config.json`.                                                                                                                    | `linked-versions` plugin + `.release-please-manifest.json`.                                                                         |
| **Migration notes for `0.x` breaking minors** | First-class rich Markdown inside the PR; easy to edit/review directly in the Version Packages PR.                                                                                  | Derived from commit body `BREAKING CHANGE:` footers; fixing typos requires rewriting git history or `Release-As:` override commits. |
| **Agent-friendliness**                        | Agents write a self-contained `.changeset/<slug>.md` with explicit bump level and migration instructions.                                                                          | Easy for commit hooks, but rigid when a PR mixes `feat:` scope with intended `patch` release severity.                              |
| **`0.x` edge case**                           | Caution: major bumps or cascading peer updates can jump `0.x` → `1.0.0`; mitigate with `onlyUpdatePeerDependentsWhenOutOfRange: true` and human review of the Version Packages PR. | Handles `0.x` breaking changes as `minor` when configured for pre-1.0 mode.                                                         |
| **pnpm `workspace:*` support**                | Native support; `changeset publish` delegates to `pnpm publish` and rewrites `workspace:*`.                                                                                        | Requires `node-workspace` plugin coordination.                                                                                      |

**Recommendation:** **Changesets** fits `greyboxed`'s PR-driven, agent-authored workflow better because breaking `0.x` minor migration notes are editable first-class files reviewed alongside code, and lockstep `fixed` groups plug straight into pnpm 12 workspaces.

Sources:

- `@changesets/cli@3.2.0` package metadata & config docs: [github.com/changesets/changesets](https://github.com/changesets/changesets)
- Release Please comparison: [github.com/googleapis/release-please](https://github.com/googleapis/release-please)

## 3. npm OIDC Trusted Publishing & Provenance

Long-lived `NPM_TOKEN` secrets create unnecessary supply-chain blast radius. npm **Trusted Publishing** exchanges a short-lived GitHub Actions OIDC JWT directly with `registry.npmjs.org` and attaches **Sigstore provenance attestations** automatically for public repositories.

Verified requirements:

1. **Workflow permissions:** `permissions: { contents: read, id-token: write }`.
2. **CLI & runtime versions:** `npm >= 11.5.1` and `Node.js >= 22.14.0` (this repo pins Node 26 via `.node-version`, bundling npm `11.20.0`).
3. **No `NPM_TOKEN` / `NODE_AUTH_TOKEN`:** Omit token secrets so npm/pnpm uses OIDC exchange directly.
4. **Exact case-sensitive `repository.url`:** Every publishable `package.json` must declare `"url": "git+https://github.com/sebkasanzew/greyboxed.git"` (enforced automatically by `validatePackedManifest()` in `scripts/lib/packages.ts`).
5. **Cloud-hosted runners only:** GitHub-hosted `ubuntu-latest` runners satisfy OIDC attestation requirements.

Sources:

- npm Trusted Publishing documentation: [docs.npmjs.com/trusted-publishers](https://docs.npmjs.com/trusted-publishers)
- pnpm publish & provenance docs: [pnpm.io/cli/publish](https://pnpm.io/cli/publish)

## 4. Empirical Verification (`pnpm 12.31.0`, Node `v26.13.1`)

Measured against packed `.tgz` tarballs in an isolated temp directory outside the repository:

| Package                   | Version | Build (ms) |  Tarball | Unpacked | `manifest` | `publint --strict` | `attw --profile esm-only` |
| ------------------------- | ------- | ---------: | -------: | -------: | :--------: | :----------------: | :-----------------------: |
| `@greyboxed/contracts`    | `0.1.0` |     229 ms | 14.80 KB | 92.77 KB |    PASS    |        PASS        |           PASS            |
| `@greyboxed/sim`          | `0.1.0` |     150 ms | 16.16 KB | 63.58 KB |    PASS    |        PASS        |           PASS            |
| `@greyboxed/render-three` | `0.1.0` |     169 ms | 22.40 KB | 88.57 KB |    PASS    |        PASS        |           PASS            |

Verified tarball `package.json` behavior in `pnpm@12.31.0`:

- `pnpm pack` succeeds while `"private": true` remains set for safety.
- `publishConfig.exports` and `publishConfig.types` cleanly replace source `exports` inside `package/package.json`.
- `"@greyboxed/contracts": "workspace:*"` is rewritten to `"@greyboxed/contracts": "0.1.0"`.
- `"files": ["dist"]` excludes `src/`, `tests/`, and `tsconfig.json` while keeping root `LICENSE`.
- Isolated outside-repo consumer smoke test (`pnpm packages:smoke`) completed in **4,193 ms** warm cache (10,732 ms cold cache): `npm install` of `.tgz` tarballs, zero `workspace:*` assertions, strict TS 7 `tsc --noEmit`, 60-tick deterministic Rapier3D `SimulationWorld` + `ReplayRecorder` + `runReplay` (`hash=24ce43cf`), and full Vite 8 production build importing all 3 packages.
