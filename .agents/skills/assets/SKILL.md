---

name: assets
description: Adding, replacing, or troubleshooting 3D .glb assets, collider extraction, and the optimize/validate pipeline.
---

For authoring new 3D models from scratch (Sculta procedural scripts, generative 2D→3D briefs, and 4-view preview verification), use the `create-3d-asset` skill first.

1. Place **Normalized Assets** (`.glb`) under `assets/raw/levels/` (for static **Level** geometry) or `assets/raw/props/` (for reusable props) — never drop unoptimized models directly into `packages/app/public/assets/`. Use `<name>.glb` for `lod0` and `<name>.lod1.glb` / `<name>.lod2.glb` for lower LODs. Name static collision nodes with `collider` or `static` (or `extras.collider = true`) and spawn markers with `spawn` (or `extras.playerSpawn = true`).
2. Run `pnpm assets:optimize` to extract `levels/` colliders/spawns into `packages/app/public/assets/colliders.manifest.json` and `props/` bounds/colliders/LODs into `packages/app/public/assets/props.manifest.json`, strip `collider`-only meshes from **Published Assets**, and apply dedup, prune, weld, Meshopt compression, and WebP texture conversion.
3. Run `pnpm assets:validate` to verify every **Published Asset** in `packages/app/public/assets/` passes `gltf-validator` with zero errors/warnings and meets all `assets/art-bible.json` per-LOD triangle, draw-call, texture, grounded-pivot, collider-stripping, and manifest gates.
4. Load manifests using `LevelColliderManifestSchema` / `mergeColliderManifestIntoLevel` and `PropAssetManifestSchema` from `@greyboxed/contracts`, and reference `.glb` visuals through `VisualSpec` (`{ shape: "glb", url, scale }`) loaded by `GLTFAssetLoader`.
5. Verify completion: `pnpm assets:validate` reports all `.glb` files valid with exit code 0.
