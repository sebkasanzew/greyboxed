# First-Time npm Release Checklist (`0.1.0`)

This checklist covers the one-time human setup required before running a live publish of `@greyboxed/*` packages from GitHub Actions. No automation in this repository publishes packages automatically until you complete these steps and explicitly run `Release` with `dry_run: false`.

## 1. Claim the `@greyboxed` Scope on npmjs.com

1. Sign in to [npmjs.com](https://www.npmjs.com/) with 2FA enabled.
2. Create the **`greyboxed`** npm organization (free tier supports unlimited public scoped packages).
3. Verify the target package names are unclaimed:
   - `@greyboxed/contracts`
   - `@greyboxed/sim`
   - `@greyboxed/render-three`
   - (Future: `greyboxed` umbrella, `@greyboxed/cli`)

## 2. Bootstrap Initial Package Ownership (Required Before OIDC Settings Appear)

npm OIDC Trusted Publishing settings live under each package's **Settings → Trusted Publisher** tab on npmjs.com. Depending on current npm UI support for brand-new packages, you may either:

- **Option A (preferred if available):** Create the pending Trusted Publisher directly on the org/package settings before first publish.
- **Option B (standard bootstrap):** Publish a `0.1.0` placeholder or initial `0.1.0` release once locally with a short-lived granular token (`--access public`), then immediately revoke the token and switch to OIDC Trusted Publishing in step 3.

## 3. Configure OIDC Trusted Publisher (No `NPM_TOKEN` Secret!)

For **each** package (`@greyboxed/contracts`, `@greyboxed/sim`, `@greyboxed/render-three`):

1. Open `https://www.npmjs.com/package/<pkg>/access` → **Trusted Publisher**.
2. Select **GitHub Actions** and enter exact case-sensitive values:
   - **Organization / User:** `sebkasanzew`
   - **Repository:** `greyboxed`
   - **Workflow filename:** `release.yml`
   - **Environment:** _(leave blank unless you add a GitHub Environment gate to `release.yml`)_
3. Save. Do **not** store a long-lived `NPM_TOKEN` in GitHub repository secrets.

Requirements verified by `.github/workflows/release.yml`:

- `permissions: { contents: read, id-token: write }`
- `npm >= 11.5.1` (bundled with Node 26 via `.node-version`)
- Exact case-sensitive `repository.url` in every publishable `package.json`:
  `git+https://github.com/sebkasanzew/greyboxed.git`

## 4. Flip `private: true` in the `0.1.0` Launch PR

Publishable packages intentionally ship with `"private": true` while the scope is unclaimed so no accidental `npm publish` or `pnpm publish` can succeed (`pnpm pack` still works for local verification and smoke tests).

In the dedicated `0.1.0` launch PR:

1. Remove `"private": true` from:
   - `packages/contracts/package.json`
   - `packages/sim/package.json`
   - `packages/render-three/package.json`
2. Run locally:

   ```bash
   pnpm check:full
   pnpm packages:build
   pnpm packages:verify
   pnpm packages:smoke
   ```
3. Merge to `main`.

## 5. Run Dry-Run, Then First Live `0.1.0` Release

1. In GitHub Actions, open **Release** → **Run workflow**:
   - Branch: `main`
   - `dry_run`: **`true`**
   - Confirm `check:full`, `packages:build`, `packages:verify`, `packages:smoke`, and tarball listing all pass.
2. Re-run **Release** with `dry_run: false`.
   - Note: `.github/workflows/release.yml` fails fast if any publishable package still has `"private": true`.
   - Confirm `changeset publish --no-git-tag` succeeds using OIDC with Sigstore provenance (no `NPM_TOKEN`).
3. Create and push the release tag once verified:

   ```bash
   git tag v0.1.0
   git push origin v0.1.0
   ```

## 6. Post-Publish Verification

Run from outside this repository:

```bash
npm view @greyboxed/contracts version dist.tarball repository.url
npm view @greyboxed/sim version dependencies
npm view @greyboxed/render-three version dependencies
```

Check in an isolated directory:

1. `npm install @greyboxed/contracts @greyboxed/sim @greyboxed/render-three`
2. Confirm no `workspace:*` strings exist in `node_modules/@greyboxed/*/package.json`.
3. Confirm the **Provenance** badge ("Published from GitHub Actions · `sebkasanzew/greyboxed`") appears on each package page on `npmjs.com`.
4. Confirm `npm pack @greyboxed/sim` / consumer Vite build succeeds cleanly.

## Troubleshooting

- **`403 / ENEEDAUTH` during OIDC publish:** Verify workflow filename (`release.yml`), org/repo case (`sebkasanzew/greyboxed`), `permissions.id-token: write`, and `npm >= 11.5.1`.
- **Provenance mismatch error:** Confirm `repository.url` in `package.json` matches `git+https://github.com/sebkasanzew/greyboxed.git` byte-for-byte.
- **Accidental `1.0.0` bump in Changesets PR:** Edit the PR's package versions and changelog back to `0.<minor>.0` before merging.
