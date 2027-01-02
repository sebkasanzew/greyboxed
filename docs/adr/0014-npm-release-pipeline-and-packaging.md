# 0014: npm Release Pipeline, `greyboxed` Org Packaging, Release Please, and OIDC Trusted Publishing

- **Status:** Accepted
- **Date:** 2027-01-02
- **Research:** [`docs/research/npm-release-pipeline-and-packaging.md`](../research/npm-release-pipeline-and-packaging.md)

## Decision

Publish **exactly 2** unscoped ESM-only npm packages (`greyboxed` and `create-greyboxed`, owned under your personal `sebkas` npm account or an available free org such as `greyboxed-dev`/`greyboxed-3d`) on a linked **`0.x`** cadence:

- **`greyboxed`** (`0.1.0`) — umbrella framework + CLI bin (`greyboxed` / `gb`) + guardrails + bundled `skills/` + bundled `docs/`
- **`create-greyboxed`** (`0.1.0`) — standalone thin-consumer scaffolder bin

All internal `@greyboxed/*` workspace packages (`contracts`, `sim`, `render-three`, `ui`, `runtime`, `workbench`, `guardrails`, `cli`, `app`) remain `"private": true` inside `greyboxed-monorepo`.

1. **Pack & declaration pipeline (`scripts/pack-framework-prototype.ts` + `scripts/lib/framework-pack-manifest.ts`):** bundles internal `@greyboxed/*` workspaces with Vite 8 / Rolldown into `dist/`, copies compiled `@greyboxed/guardrails` and `@greyboxed/cli`, copies top-level `skills/` (from `.agents/skills/`) and `docs/` (plus `GLOSSARY.md` and generated `llms.txt`), emits NodeNext-rewritten `.d.ts` declarations under `dist/types/`, and writes standalone manifests with zero `workspace:*` references and exact case-sensitive `repository.url: "git+https://github.com/sebkasanzew/greyboxed.git"`.
2. **Verification gates (`pnpm packages:build`, `pnpm packages:verify`, `pnpm framework:e2e`):** packs both `.tgz` tarballs, enforces zero `workspace:*` refs, OIDC metadata, bundled `skills/` & `docs/`, `publint --strict`, `attw --profile esm-only` (excluding non-JS/TS YAML/CSS exports), and full multi-PM isolated E2E (`pnpm`, `npm`, `bun`).
3. **Release Please (`release-please-config.json` + `.release-please-manifest.json` + `.github/workflows/release-please.yml`):** uses `linked-versions`, `bump-minor-pre-major: true`, `bump-patch-for-minor-pre-major: false` (`feat`/`feat!` → minor `0.x.0`, `fix`/`perf` → patch `0.1.x`).
4. **npm OIDC Trusted Publishing (`.github/workflows/release.yml`):** `workflow_dispatch` with `dry_run: true` default, `permissions: { contents: read, id-token: write }`, `npm >= 11.5.1`, zero `NPM_TOKEN` secret, safety guard rejecting `"private": true` before live publish, publishing with `--access public --provenance`.
5. **Safety lock (`"private": true`) until human claim:** both `packages/greyboxed/package.json` and `packages/create-greyboxed/package.json` ship with `"private": true` until the human completes [`docs/RELEASE-CHECKLIST.md`](../RELEASE-CHECKLIST.md).

## Considered Options

- **Changesets (`@changesets/cli`):** rejected for `0.1.0` in favor of Release Please driven directly by our already-enforced Conventional Commits hook.
- **Publishing 6+ individual `@greyboxed/*` packages:** rejected per [ADR 0018](0018-framework-package-topology.md) in favor of the single version-locked `greyboxed` umbrella plus `create-greyboxed`.
- **Long-lived `NPM_TOKEN` secret:** rejected in favor of npm OIDC Trusted Publishing with Sigstore provenance.

## Consequences

- Downstream apps install and upgrade one framework package (`greyboxed`) with zero version skew.
- `pnpm -r` topological scripts handle monorepo orchestration with no Turborepo overhead.
- Exact human-only release steps live in [`docs/RELEASE-CHECKLIST.md`](../RELEASE-CHECKLIST.md).
