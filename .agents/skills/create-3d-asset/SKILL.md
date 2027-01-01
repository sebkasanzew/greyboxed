---

name: create-3d-asset
description: Authoring or generating game-ready 3D .glb assets in greyboxed via Lane A (Sculta) or Lane B (2-stage generative briefs), normalizing, and visually verifying them with 4-view previews.
---

## 1. Read the Art Bible and Choose a Lane

Read `assets/art-bible.json` first for coordinate conventions (Right-Handed Y-Up, forward `-Z`, bottom-center pivot `(0,0,0)`), palette, style prefix, and per-LOD triangle/draw-call/texture budgets.

- **Lane A (Procedural — Sculta `.sculta`)**: Use for hard-surface props, architecture, modular kits, platforms, blockouts, and **Levels** needing exact dimensions or explicit `collider`/`static` geometry.
- **Lane B (Generative — **Asset Brief** `.json`)**: Use for organic props, foliage, rocks, characters, and hero sculptures.

Each asset lives in its own dedicated folder (`<role>/<id>/`) so its source, LODs, and committed preview stay grouped together.

## 2. Author the Asset Source

### Lane A (`assets/src/props/<id>/<id>.sculta` or `assets/src/levels/<id>/<id>.sculta`)

- Sculta uses **Z-up internally** and converts to **Y-up** on `.glb` export (so `move(0, 0, z)` moves vertically!).
- In `--strict` mode, assign every mesh expression (e.g. `body = box(1, 1, 1) | bevel("all", 0.05) | mat("amber", color=(0.96, 0.62, 0.04), roughness=0.75, metallic=0.05) | group("crate/body")`).
- Optional sidecar `assets/src/props/<id>/meta.json`:

  ```json
  {
    "targetHeightMeters": 1.0,
    "colliderMode": "box",
    "lods": ["lod1"],
    "spawns": [{ "name": "spawn_main", "x": 0, "y": 1, "z": 0 }]
  }
  ```
- Build, normalize, and auto-generate `preview.png` + `preview.receipt.json` into `assets/raw/<role>/<id>/`:

  ```bash
  pnpm assets:build <id>
  ```

### Lane B (`assets/src/briefs/<id>/brief.json`)

- Author an **Asset Brief** JSON (`id`, `role`: `"prop" | "level"`, `prompt`, `targetHeightMeters`, `colliderMode`: `"box" | "trimesh" | "none"`, optional `lods`, optional provider overrides).
- Configure providers via `.env` (see `.env.example`): Stage 1 `ImageProvider` (`fal`, `openai-compatible` for LM Studio/LocalAI, `local-http`) and Stage 2 `Model3DProvider` (`fal` with `trellis-2` / `hunyuan3d` / `rodin` / `meshy` / `tripo`, or `local-http`).
- Stage 1 (generate 2D concept PNG and stop for review):

  ```bash
  pnpm assets:generate --stage concept <id>
  ```
- Inspect `assets/src/briefs/<id>/concept.png`. Once approved, run Stage 2 (Image-to-3D + normalization + auto-preview):

  ```bash
  pnpm assets:generate --stage mesh <id>
  ```

  _(Pass `--auto` to run both stages without pausing.)_

## 3. Closed-Loop Visual & Structural Verification

`pnpm assets:build` and `pnpm assets:generate --stage mesh` automatically render `preview.png` and `preview.receipt.json` inside `assets/raw/<role>/<id>/` (committed to git so reviewers can inspect models directly in the repo or on GitHub). You can also re-run preview standalone at any time:

```bash
pnpm assets:preview assets/raw/props/<id>/<id>.glb
```

Inspect both files in `assets/raw/<role>/<id>/`:

1. `preview.png` — Front, Right, Top, and 3/4 Perspective with a 1 m grid, green wireframe `collider` overlay, and `spawn` axes. Check silhouette, orientation, z-fighting, and collider fit.
2. `preview.receipt.json` — Verify `boundsMeters`, `pivotMinYMeters` (within `±0.01 m`), `visualTriangles`, `drawCalls`, `colliderNodes`, `nonBlankPixelCoverage`, and `sourceSha256`.

Iterate on the `.sculta` script or **Asset Brief** until both the PNG and receipt are clean.

## 4. Publish and Validate

```bash
pnpm assets:optimize && pnpm assets:validate
```

`pnpm assets:validate` also verifies that every `lod0` asset in `assets/raw/` has an up-to-date `preview.png` and `preview.receipt.json` matching its SHA-256 hash.

See the `assets` skill for how **Published Assets**, `colliders.manifest.json`, and `props.manifest.json` integrate into `LevelConfig` and `GLTFAssetLoader`.

## 5. `sculta-3d@0.6.0` Quarantine & Escape-Hatch Rule

- **Exact pin**: Keep `sculta-3d` pinned to exact `"0.6.0"` in root `package.json` (no caret/tilde). It switched from GPL-3.0 to MIT in `0.6.0` and launched in December 2026, carrying high pre-1.0 churn and single-org bus-factor risk.
- **`.glb` quarantine boundary**: `.glb` is the **sole contract** past `scripts/assets-build.ts`. Nothing downstream (`assets-normalize.ts`, `assets-optimize.ts`, `assets-validate.ts`, or any workspace package) may import `sculta-3d` or assume `.sculta`-specific internals.
- **Escape hatches**: If `sculta-3d` breaks, stalls, or diverges from requirements, swap the generator behind `scripts/assets-build.ts` to either:
  - `manifold-3d` (Apache-2.0 WASM) for deterministic programmatic CSG/procedural solids exported to `.glb`.
  - Headless Blender `bpy` (GPL-3.0 CLI tool; exported `.glb` assets are unrestricted output) for complex procedural geometry and modifiers.
- **Interactive authoring (local only)**: `ahujasid/mcp-for-blender` (GPL-3.0) may be used as an optional **local interactive authoring tool** for sculpting or iterating assets that are exported to `.glb` and normalized into `assets/raw/` — it is **not** a CI build compiler.

> **Opt-in Git LFS**: Git LFS is intentionally disabled in the template for zero-friction clones. If a game grows past ~50 MB of binary `.glb`/`.png` assets, run `git lfs install` and add `assets/raw/**/*.glb filter=lfs diff=lfs merge=lfs -text` and `packages/app/public/assets/**/*.glb filter=lfs diff=lfs merge=lfs -text` to `.gitattributes`.
