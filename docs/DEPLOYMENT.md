# Deployment & PR Previews

`greyboxed` ships with a root [`vercel.json`](../vercel.json) configured for zero-config static builds on Vercel (production and per-PR preview deployments).

## One-Time Vercel Setup

1. Open [vercel.com/new](https://vercel.com/new) and import your GitHub repository.
   - The **free Hobby tier** supports public repositories and automatic GitHub PR previews with no paid plan required.
2. Keep the repository root as the Vercel **Root Directory** (Vercel reads `vercel.json` automatically).
   - `framework`: `null` (custom monorepo build)
   - `installCommand`: `pnpm install --frozen-lockfile`
   - `buildCommand`: `pnpm build`
   - `outputDirectory`: `packages/app/dist`
3. Verify the Node.js version in Vercel project settings is **24.x** (matching `engines.node` `>=24` in [`package.json`](../package.json); local development and GitHub CI can use Node 24+ or `.node-version` `v26.15.1`).
   - Also check the `packageManager` field (`pnpm@12.31.0`) — Vercel invokes Corepack when `packageManager` is declared.
4. Click **Deploy**.

No secrets or runtime environment variables are required for the default greybox build. To switch the default simulation runtime in a deployment, optionally set `VITE_SIM_RUNTIME=local` or `VITE_SIM_RUNTIME=worker` (see [`packages/app/.env.example`](../packages/app/.env.example)).

## Automatic PR Preview URLs

Once connected to GitHub, every push to a pull request branch triggers a Vercel Preview build and posts a comment on the PR with:

- A unique deployment URL for that commit, and
- A stable branch preview URL following the pattern:

```text
https://<project>-git-<branch>-<scope>.vercel.app
```

Reviewers can playtest the live WebGPU/WebGL2 build and any interactive playgrounds directly from the PR without checking out the branch locally.

## Multi-Page Examples (`/` and `/examples/*.html`)

`packages/app/vite.config.ts` uses `resolveAppHtmlInputs` to auto-discover build entry points in `packages/app/`:

- `packages/app/index.html` → deployed at `/`
- `packages/app/examples/<name>.html` → deployed at `/examples/<name>.html` (when `packages/app/examples/` exists)

Adding a new standalone example HTML file (for example `packages/app/examples/physics.html` pointing to `./physics-main.ts`, registered in `fallow.config.ts` `supportEntry`) automatically includes it in both production builds and every PR Preview URL — no edits to `vite.config.ts` or `vercel.json` are needed. Run `pnpm template:init` to strip `packages/app/examples/` when starting a clean game.

`packages/app/preview.html`, `packages/app/examples/preview.html`, and root-level extras (such as legacy `playground-*.html`) are **explicitly excluded** from builds and deployments. `preview.html` is used solely for local headless asset previews (`pnpm assets:preview`).

## Bundle Budget Enforcement on Vercel CI

Vercel runs `pnpm build`, which executes:

```text
pnpm --filter @greyboxed/app build && node scripts/check-bundle-budget.ts
```

Every emitted JavaScript chunk in `packages/app/dist/assets/` is checked against the per-chunk size limits in [`scripts/check-bundle-budget.ts`](../scripts/check-bundle-budget.ts). `packages/app/vite.config.ts` isolates `@dimforge/rapier3d-deterministic-compat` into a named `rapier-runtime-*.js` chunk via Rolldown `codeSplitting.groups` so multi-page playground builds sharing `@greyboxed/sim` never trip the 500 kB `app-chunk` limit. If a PR pushes any chunk over budget (for example by accidentally importing `three` or Rapier into the initial app chunk), the Vercel preview build fails immediately and surfaces the exact offending filename and size.

## Optional: `COOP` / `COEP` Headers for `SharedArrayBuffer`

The default **Simulation Bridge** uses `postMessage` and requires no special HTTP headers. If a game later opts into a `SharedArrayBuffer` ring buffer between the worker and renderer (see [`docs/FUTURE-IMPROVEMENTS.md`](./FUTURE-IMPROVEMENTS.md#2-zero-copy-binary-worker-transport-for-high-entity-counts-1000-entities)), add Cross-Origin Isolation headers to `vercel.json`:

```json
{
  "$schema": "https://openapi.vercel.sh/vercel.json",
  "framework": null,
  "installCommand": "pnpm install --frozen-lockfile",
  "buildCommand": "pnpm build",
  "outputDirectory": "packages/app/dist",
  "headers": [
    {
      "source": "/(.*)",
      "headers": [
        { "key": "Cross-Origin-Opener-Policy", "value": "same-origin" },
        { "key": "Cross-Origin-Embedder-Policy", "value": "require-corp" }
      ]
    }
  ]
}
```

### Caveats Before Enabling Cross-Origin Isolation

- **Third-party assets & embeds**: With `COEP: require-corp`, every cross-origin image, font, audio file, script, or `.glb` must send `Cross-Origin-Resource-Policy: cross-origin` (or appropriate CORS headers with `crossorigin` attributes), or the browser will block it.
- **Iframes & portals**: Embedding the deployed app inside another site's `<iframe>` (for example game portals, Notion, or docs embeds) requires the parent document to also be cross-origin isolated or compatible with the chosen COEP policy (`credentialless` can relax some resource fetches, though browser support differs from `require-corp`).
- **OAuth / popups**: `COOP: same-origin` severs `window.opener` references across origins, which can break popup-based auth or payment flows.
