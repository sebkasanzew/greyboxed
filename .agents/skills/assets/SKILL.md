---

name: assets
description: Adding, replacing, or troubleshooting 3D .glb assets, collider extraction, and the optimize/validate pipeline.
---

For authoring new 3D models from scratch (Sculta procedural scripts, generative 2D→3D briefs, and 4-view preview verification), use the `create-3d-asset` skill first.

1. Place each **Normalized Asset** in its own folder under `assets/raw/levels/<id>/` (for static **Level** geometry) or `assets/raw/props/<id>/` (for reusable props) — never drop unoptimized models directly into `packages/app/public/assets/`. Use `<id>.glb` for `lod0`, `<id>.lod1.glb` / `<id>.lod2.glb` for lower LODs, and keep its auto-generated `preview.png` + `preview.receipt.json` alongside it. Name static collision nodes with `collider` or `static` (or `extras.collider = true`) and spawn markers with `spawn` (or `extras.playerSpawn = true`).
2. Run `pnpm assets:optimize` to extract `levels/` colliders/spawns into `packages/app/public/assets/colliders.manifest.json` and `props/` bounds/colliders/LODs into `packages/app/public/assets/props.manifest.json`, strip `collider`-only meshes from **Published Assets**, and apply dedup, prune, weld, Meshopt compression, and WebP texture conversion.
3. Run `pnpm assets:validate` to verify every **Published Asset** in `packages/app/public/assets/` passes `gltf-validator` with zero errors/warnings, meets all `assets/art-bible.json` per-LOD triangle, draw-call, texture, grounded-pivot, collider-stripping, and manifest gates, and has a fresh `preview.png` + `preview.receipt.json` in `assets/raw/` whose `sourceSha256` matches the `.glb`.
4. Load manifests using `LevelColliderManifestSchema` / `mergeColliderManifestIntoLevel` and `PropAssetManifestSchema` from `@greyboxed/contracts`, and reference `.glb` visuals through `VisualSpec` (`{ shape: "glb", url, scale }`) loaded by `GLTFAssetLoader`.
5. Verify completion: `pnpm assets:validate` reports all `.glb` files valid with exit code 0.
