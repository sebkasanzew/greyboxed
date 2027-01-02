# First-Time npm Release Checklist (`0.1.0`, `greyboxed` org)

This checklist covers the one-time human setup required before running a live publish of the **2** unscoped npm packages (`greyboxed` and `create-greyboxed`) from GitHub Actions. No automation in this repository publishes packages automatically until you complete these steps and explicitly run `Release` with `dry_run: false`.

## Target npm Packages (Only 2)

- **`greyboxed`** (`0.1.0`) — umbrella framework + CLI bin (`greyboxed` / `gb`) + guardrails + bundled `skills/` + bundled `docs/`
- **`create-greyboxed`** (`0.1.0`) — standalone thin-consumer scaffolder bin

All `@greyboxed/*` internal workspace packages (`contracts`, `sim`, `render-three`, `ui`, `runtime`, `workbench`, `guardrails`, `cli`, `app`) remain `"private": true` inside `greyboxed-monorepo`.

## 1. Create the Free `greyboxed` npm Org (and Optional JSR Scope)

1. Sign in to [npmjs.com](https://www.npmjs.com/) with 2FA enabled.
2. Unscoped package names are independent of org name: publish directly under your **`sebkas`** npm account (simplest, zero org needed) or create an available free npm org such as **`greyboxed-dev`** or **`greyboxed-3d`** (`https://www.npmjs.com/org/create`). _(The exact `greyboxed` org/username slug is already taken on npmjs.com.)_
   - Add `sebkasanzew` as Owner.
   - Verify the two unscoped package names are unclaimed:
     - `greyboxed`
     - `create-greyboxed`
3. _(Optional anti-squatting)_ Reserve the `@greyboxed` scope on [jsr.io](https://jsr.io/) to prevent namespace squatting. **No JSR publish is performed for `0.1.0`.**

## 2. Bootstrap Initial Package Ownership (Required Before OIDC Settings Appear)

npm OIDC Trusted Publishing settings live under each package's **Settings → Trusted Publisher** tab on npmjs.com.

- **Pending Trusted Publisher:** Can be configured directly on npmjs.com before first publish, **but note that pending Trusted Publishers expire after 48 hours** if no publish occurs within that window.
- **Standard local bootstrap (recommended if configuring right before launch):** Authenticate via `npm login` (creates a **2-hour** granular/session publish window on npmjs.com), publish the initial `0.1.0` tarballs once locally (`--access public`), then immediately configure OIDC Trusted Publishing in step 3 and do not retain a long-lived `NPM_TOKEN`.

## 3. Configure OIDC Trusted Publisher (No `NPM_TOKEN` Secret!)

For **both** `greyboxed` and `create-greyboxed`:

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

Both `packages/greyboxed/package.json` and `packages/create-greyboxed/package.json` intentionally ship with `"private": true` as a safety lock while the org/packages are unclaimed (`pnpm pack` still works for local verification and E2E).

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
   - Confirm `check:full`, `packages:build`, `packages:verify`, and dry-run tarball listing (`greyboxed-0.1.0.tgz`, `create-greyboxed-0.1.0.tgz`) pass.
2. Re-run **Release** with `dry_run: false`.
   - `.github/workflows/release.yml` fails fast if either package still has `"private": true`.
   - Confirm both `greyboxed` and `create-greyboxed` publish via OIDC with Sigstore provenance (`--access public --provenance`).

## 6. Post-Publish Verification

Run from outside this repository:

```bash
npm view greyboxed version dist.tarball repository.url
npm view create-greyboxed version dist.tarball repository.url
```

Test creating a fresh app with any package manager (and verify the `gb` short alias for `greyboxed`):

```bash
pnpm create greyboxed my-game
# or: npm create greyboxed@latest my-game
# or: bun create greyboxed my-game
cd my-game && pnpm exec gb doctor --json
```

Verify upgrading an existing consumer app:

```bash
pnpm up greyboxed
```

Verify on `npmjs.com`:

- Both packages display the **Provenance** badge ("Published from GitHub Actions · `sebkasanzew/greyboxed`").
- Zero `workspace:*` references exist in `node_modules/greyboxed/package.json`.
- `node_modules/greyboxed/skills/` and `node_modules/greyboxed/docs/llms.txt` are present.

## Release Please Versioning

`.github/workflows/release-please.yml` manages release PRs automatically on pushes to `main` using `release-please-config.json` and `.release-please-manifest.json` (`linked-versions`, `bump-minor-pre-major: true`, `bump-patch-for-minor-pre-major: false`):

- `feat:` / `feat!:` → minor bump (`0.x.0`)
- `fix:` / `perf:` → patch bump (`0.1.x`)
