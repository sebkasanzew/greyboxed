# 0014: npm Release Pipeline, `tsdown` Packaging, Changesets, and OIDC Trusted Publishing

- **Status:** Proposed
- **Date:** 2027-01-02
- **Research:** [`docs/research/npm-release-pipeline-and-packaging.md`](../research/npm-release-pipeline-and-packaging.md)

## Decision

Publish `greyboxed` core packages (`@greyboxed/contracts`, `@greyboxed/sim`, `@greyboxed/render-three`, and any future package opting in via `publishConfig`) as **ESM-only** npm packages on a lockstep **`0.x`** cadence using:

1. **`tsdown` (`0.23.13`)** powered by Rolldown (`1.6.0`) and `rolldown-plugin-dts` (`0.31.3`) emitting `dist/*.js` (`fixedExtension: false`) and bundled `dist/*.d.ts` directly via native `typescript@7.1.2`.
2. **Zero-build workspace dev via `publishConfig`:** package `exports` stay pointed at `./src/index.ts` (and `./testing/index.ts`) for local Vite, Vitest, TypeScript, and Fallow workflows; `publishConfig.exports`, `publishConfig.types`, and `files: ["dist"]` govern packed tarballs and published manifests.
3. **Manifest-driven package discovery (`scripts/lib/packages.ts`):** `packages:build`, `packages:verify`, and `packages:smoke` automatically pick up every `packages/*/package.json` declaring `publishConfig` — future umbrella (`greyboxed`) or CLI (`@greyboxed/cli`) packages plug in with zero script edits.
4. **Verification gates before publish:**
   - `scripts/verify-packages.ts` (`pnpm packages:verify`): packs `.tgz` tarballs, enforces zero `workspace:*` refs, exact case-sensitive `repository.url`, `publint run --strict`, and `attw --profile esm-only`.
   - `scripts/smoke-consumer-tarball.ts` (`pnpm packages:smoke`): installs packed `.tgz` tarballs outside the repo via `npm install`, runs strict TS 7 `tsc --noEmit`, executes a 60-tick deterministic Rapier3D `SimulationWorld` + `runReplay` check in Node, and runs a Vite 8 production build.
5. **Changesets (`@changesets/cli@3.2.0`)** with a `fixed` group for lockstep `0.x` versioning (Three.js-style: `0.minor.patch`, migration notes in `.changeset/*.md` for breaking minors).
6. **npm OIDC Trusted Publishing** in `.github/workflows/release.yml` (`permissions: { contents: read, id-token: write }`, `npm >= 11.5.1`, no `NPM_TOKEN` secret), manually dispatched with `dry_run: true` by default.
7. **Safety lock (`"private": true`) until human claim:** publishable packages keep `"private": true` until the human completes `docs/RELEASE-CHECKLIST.md` (org creation, OIDC setup, and explicit removal of `private: true` in the `0.1.0` launch PR).

## Considered Options

- **`tsup` (esbuild) or raw `tsc` emit:** `tsup` splits bundling away from Vite 8/Rolldown's engine and lags on native TS 7 `.d.ts` integration; raw `tsc --module NodeNext` rejects existing extensionless relative imports and exposes internal source paths without bundling.
- **Release Please instead of Changesets:** relies solely on Conventional Commits, making migration notes and post-hoc bump corrections for breaking `0.x` minors harder than editing a `.changeset/*.md` file directly in the PR.
- **Long-lived `NPM_TOKEN` secret:** rejected in favor of npm OIDC Trusted Publishing with automatic Sigstore provenance.
- **Switching workspace `exports` to `./dist/*`:** rejected because it breaks zero-build workspace dev and slows every local edit/test loop.
- **Moving `three` / `@dimforge/rapier3d-deterministic-compat` to `peerDependencies` in Wave 1:** deferred as an explicit open decision. Keeping exact pinned `dependencies` in Wave 1 guarantees determinism and avoids version drift without altering existing package resolution.

## Consequences

- Zero runtime source files in `packages/*/src` were modified; `packages/app` stays private (`ignore`d by Changesets, excluded from `publishConfig` discovery).
- All externals (`three`, `three/addons/*`, `@dimforge/rapier3d-deterministic-compat`, `zod`, `stats-gl`, `@greyboxed/contracts`, and optional peer `vitest` for `@greyboxed/contracts/testing`) remain unbundled.
- `pnpm check:full` remains untouched and fast; release verification adds `pnpm packages:build`, `pnpm packages:verify`, and `pnpm packages:smoke` as dedicated gates run by `.github/workflows/release.yml`.
- Future `1.0.0` readiness should revisit whether `three` moves to `peerDependencies` (to prevent duplicate `three` instances in consumer apps) and whether `isolatedDeclarations: true` should be turned on for Oxc-accelerated `.d.ts` emit.
