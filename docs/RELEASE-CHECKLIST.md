# First-Time npm Release Checklist (`0.1.0`, `@sebkas`)

This checklist covers the one-time human setup required before running a live publish of the **2** `@sebkas` npm packages from GitHub Actions. No automation in this repository publishes packages automatically until you complete these steps and explicitly run `Release` with `dry_run: false`.

## Target npm Packages (Only 2)

- **`@sebkas/greyboxed`** (`0.1.0`) — umbrella framework + CLI bin + guardrails + bundled `skills/` + bundled `docs/`
- **`@sebkas/create-greyboxed`** (`0.1.0`) — standalone thin-consumer scaffolder bin

All `@greyboxed/*` internal workspace packages (`contracts`, `sim`, `render-three`, `ui`, `runtime`, `workbench`, `guardrails`, `cli`, `app`) remain `"private": true` inside `greyboxed-monorepo`.

## 1. Confirm the `@sebkas` Scope on npmjs.com

1. Sign in to [npmjs.com](https://www.npmjs.com/) with 2FA enabled.
2. Confirm you own the **`@sebkas`** user scope or organization.
3. Verify the two package names are unclaimed:
   - `@sebkas/greyboxed`
   - `@sebkas/create-greyboxed`

## 2. Bootstrap Initial Package Ownership (Required Before OIDC Settings Appear)

npm OIDC Trusted Publishing settings live under each package's **Settings → Trusted Publisher** tab on npmjs.com.

- **Option A (preferred if available):** Configure pending Trusted Publisher directly on npmjs.com before first publish.
- **Option B (standard bootstrap):** Publish the initial `0.1.0` tarballs once locally with a short-lived granular token (`--access public`), then immediately revoke the token and switch to OIDC Trusted Publishing in step 3.

## 3. Configure OIDC Trusted Publisher (No `NPM_TOKEN` Secret!)

For **both** `@sebkas/greyboxed` and `@sebkas/create-greyboxed`:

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
- Exact case-sensitive `repository.url` in both packed manifests:
  `git+https://github.com/sebkasanzew/greyboxed.git`

## 4. Flip `private: true` in the `0.1.0` Launch PR

Both `packages/greyboxed/package.json` and `packages/create-greyboxed/package.json` intentionally ship with `"private": true` as a safety lock while the scope is unclaimed (`pnpm pack` still works for local verification and E2E).

In the dedicated `0.1.0` launch PR:

1. Remove `"private": true` from:
   - `packages/greyboxed/package.json`
   - `packages/create-greyboxed/package.json`
2. Run locally:

   ```bash
   pnpm check:full
   pnpm packages:build
   pnpm packages:verify
   pnpm framework:e2e
   ```
3. Merge to `main`.

## 5. Run Dry-Run, Then First Live `0.1.0` Release

1. In GitHub Actions, open **Release** → **Run workflow**:
   - Branch: `main`
   - `dry_run`: **`true`**
   - Confirm `check:full`, `packages:build`, `packages:verify`, and dry-run tarball listing pass.
2. Re-run **Release** with `dry_run: false`.
   - `.github/workflows/release.yml` fails fast if either package still has `"private": true`.
   - Confirm both `@sebkas/greyboxed` and `@sebkas/create-greyboxed` publish via OIDC with Sigstore provenance (`--access public --provenance`).

## 6. Post-Publish Verification

Run from outside this repository:

```bash
npm view @sebkas/greyboxed version dist.tarball repository.url
npm view @sebkas/create-greyboxed version dist.tarball repository.url
```

Test creating a fresh app with any package manager (and verify the `gb` short alias for `greyboxed`):

```bash
pnpm create @sebkas/greyboxed my-game
# or: npm create @sebkas/greyboxed@latest my-game
# or: bun create @sebkas/greyboxed my-game
cd my-game && pnpm exec gb doctor --json
```

Verify on `npmjs.com`:

- Both packages display the **Provenance** badge ("Published from GitHub Actions · `sebkasanzew/greyboxed`").
- Zero `workspace:*` references exist in `node_modules/@sebkas/greyboxed/package.json`.
- `node_modules/@sebkas/greyboxed/skills/` and `node_modules/@sebkas/greyboxed/docs/llms.txt` are present.

## Release Please Versioning

`.github/workflows/release-please.yml` manages release PRs automatically on pushes to `main` using `release-please-config.json` and `.release-please-manifest.json` (`linked-versions`, `bump-minor-pre-major: true`, `bump-patch-for-minor-pre-major: false`):

- `feat:` / `feat!:` → minor bump (`0.x.0`)
- `fix:` / `perf:` → patch bump (`0.1.x`)
