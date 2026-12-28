---

name: create-3d-asset
description: Authoring or generating game-ready 3D .glb assets in greyboxed via Lane A (Sculta) or Lane B (2-stage generative briefs), normalizing, and visually verifying them with 4-view previews.
---

## 1. Read the Art Bible and Choose a Lane

Read `assets/art-bible.json` first for coordinate conventions (Right-Handed Y-Up, forward `-Z`, bottom-center pivot `(0,0,0)`), palette, style prefix, and per-LOD triangle/draw-call/texture budgets.

- **Lane A (Procedural — Sculta `.sculta`)**: Use for hard-surface props, architecture, modular kits, platforms, blockouts, and **Levels** needing exact dimensions or explicit `collider`/`static` geometry.
- **Lane B (Generative — **Asset Brief** `.json`)**: Use for organic props, foliage, rocks, characters, and hero sculptures.

## 2. Author the Asset Source

### Lane A (`assets/src/props/<name>.sculta` or `assets/src/levels/<name>.sculta`)

- Sculta uses **Z-up internally** and converts to **Y-up** on `.glb` export (so `move(0, 0, z)` moves vertically!).
- In `--strict` mode, assign every mesh expression (e.g. `body = box(1, 1, 1) | bevel("all", 0.05) | mat("amber", color=(0.96, 0.62, 0.04), roughness=0.75, metallic=0.05) | group("crate/body")`).
- Optional sidecar `<name>.meta.json`:

  ```json
  {
    "targetHeightMeters": 1.0,
    "colliderMode": "box",
    "lods": ["lod1"],
    "spawns": [{ "name": "spawn_main", "x": 0, "y": 1, "z": 0 }]
  }
  ```
- Build and normalize into `assets/raw/`:

  ```bash
  pnpm assets:build <name>
  ```

### Lane B (`assets/src/briefs/<name>.json`)

- Author an **Asset Brief** JSON (`id`, `role`: `"prop" | "level"`, `prompt`, `targetHeightMeters`, `colliderMode`: `"box" | "trimesh" | "none"`, optional `lods`, optional provider overrides).
- Configure providers via `.env` (see `.env.example`): Stage 1 `ImageProvider` (`fal`, `openai-compatible` for LM Studio/LocalAI, `local-http`) and Stage 2 `Model3DProvider` (`fal` with `trellis-2` / `hunyuan3d` / `rodin` / `meshy` / `tripo`, or `local-http`).
- Stage 1 (generate 2D concept PNG and stop for review):

  ```bash
  pnpm assets:generate --stage concept <name>
  ```
- Inspect `assets/src/briefs/<name>.concept.png`. Once approved, run Stage 2 (Image-to-3D + normalization):

  ```bash
  pnpm assets:generate --stage mesh <name>
  ```

  _(Pass `--auto` to run both stages without pausing.)_

## 3. Closed-Loop Visual & Structural Verification

Never model blind. Run the headless 4-view contact sheet preview on the **Normalized Asset**:

```bash
pnpm assets:preview assets/raw/props/<name>.glb
```

Inspect both outputs in `assets/.previews/` (gitignored):

1. `*.png` — Front, Right, Top, and 3/4 Perspective with a 1 m grid, green wireframe `collider` overlay, and `spawn` axes. Check silhouette, orientation, z-fighting, and collider fit.
2. `*.receipt.json` — Verify `boundsMeters`, `pivotMinYMeters` (within `±0.01 m`), `visualTriangles`, `drawCalls`, `colliderNodes`, and `nonBlankPixelCoverage`.

Iterate on the `.sculta` script or **Asset Brief** until both the PNG and receipt are clean.

## 4. Publish and Validate

```bash
pnpm assets:optimize && pnpm assets:validate
```

See the `assets` skill for how **Published Assets**, `colliders.manifest.json`, and `props.manifest.json` integrate into `LevelConfig` and `GLTFAssetLoader`.

> **Opt-in Git LFS**: Git LFS is intentionally disabled in the template for zero-friction clones. If a game grows past ~50 MB of binary `.glb`/`.png` assets, run `git lfs install` and add `assets/raw/**/*.glb filter=lfs diff=lfs merge=lfs -text` and `packages/app/public/assets/**/*.glb filter=lfs diff=lfs merge=lfs -text` to `.gitattributes`.
