# Hybrid two-lane 3D asset pipeline with collider-stripped published assets

We produce game-ready `.glb` assets in-repo through two complementary authoring lanes that converge on a single normalization, visual verification, and optimization pipeline:

- **Lane A (Procedural)** standardizes on `sculta-3d` (`.sculta` scripts compiled via CLI, with optional JSON sidecars for `spawn` markers and normalization targets) rather than requiring Blender/Python or maintaining a parallel TypeScript geometry DSL.
- **Lane B (Generative)** decouples 2D concept generation (`ImageProvider`: `fal`, `openai-compatible` for local servers like LM Studio, `local-http`) from Image-to-3D mesh generation (`Model3DProvider`: `fal`, `local-http`) behind an explicit concept approval gate (`--stage concept` → visual review → `--stage mesh`), keeping CI strictly offline.
- **Role split and collider stripping**: **Asset Sources** and **Normalized Assets** are separated into `levels/` and `props/`. **Normalized Assets** in `assets/raw/` retain their `collider` and `spawn` helper nodes so the headless Playwright 4-view preview (hosted in `@greyboxed/app` via `@greyboxed/render-three` to preserve the `three` dependency boundary) can overlay them; `assets:optimize` extracts static **Level** colliders into `colliders.manifest.json` and reusable prop colliders into `props.manifest.json`, then strips `collider`-only meshes from **Published Assets** in `packages/app/public/assets/` so `GLTFAssetLoader` never renders collision proxies.

## Considered Options

- **Supporting both `.sculta` and `.asset.ts` builders in Lane A**: dropped for simplicity because `sculta-3d` already supports multi-part named scene groups (`--scene`) and PBR materials (`mat()`), while geometry-less `spawn` markers and normalization targets are handled declaratively by the normalizer.
- **Single-step text-to-3D or single monolithic generative provider**: rejected because 2D concept review catches silhouette and style errors cheaply before 3D generation, and splitting `ImageProvider` from `Model3DProvider` lets developers mix local and cloud backends independently.
- **Git LFS for binary `.glb` and `.png` assets by default**: deferred as an opt-in recipe so forks and clones of the template remain zero-friction without LFS prerequisites or bandwidth quotas.

## Consequences

- All pipeline scripts under `scripts/` use TypeScript (`.ts`) checked by `pnpm check:fast`, while `three` remains confined to `@greyboxed/render-three`.
- **`sculta-3d@0.6.0` quarantine & escape-hatch rule**: Pin `sculta-3d` to exact `"0.6.0"` (MIT; switched from GPL-3.0 in `0.6.0`, launched Dec 2026 — high pre-1.0 churn and single-org bus-factor risk). Keep `.glb` as the sole contract past `scripts/assets-build.ts`. If `sculta-3d` needs to be replaced, swap the compiler behind `scripts/assets-build.ts` to `manifold-3d` (Apache-2.0 WASM) or headless Blender `bpy` (GPL-3.0 tool with unrestricted `.glb` output). `ahujasid/mcp-for-blender` (GPL-3.0) is permitted as an optional local interactive authoring tool only, never as a CI build compiler.
- Each asset lives in its own folder (`assets/src/{levels,props}/<id>/`, `assets/src/briefs/<id>/`, `assets/raw/{levels,props}/<id>/`, `packages/app/public/assets/{levels,props}/<id>/`).
- `assets:build` and `assets:generate` automatically emit `preview.png` and `preview.receipt.json` (with the `lod0` `.glb` SHA-256) alongside each **Normalized Asset** in `assets/raw/` so reviewers can inspect assets directly in git or GitHub; `assets:validate` fails if a preview is missing or out of sync. `assets/.previews/` remains gitignored for ad-hoc previews outside `assets/raw/`.
