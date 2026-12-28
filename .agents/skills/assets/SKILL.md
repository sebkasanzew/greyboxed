---

name: assets
description: Adding, replacing, or troubleshooting 3D .glb assets, collider extraction, and the optimize/validate pipeline.
---

1. Place source `.glb` files under `assets/raw/` (never drop unoptimized models directly into `packages/app/public/assets/`). Name static collision nodes with `collider` or `static` (or `extras.collider = true`) and spawn markers with `spawn` (or `extras.playerSpawn = true`).
2. Run `pnpm assets:optimize` to apply dedup, prune, weld, extract static trimesh colliders and spawn points into `packages/app/public/assets/colliders.manifest.json`, and apply Meshopt compression and WebP texture conversion.
3. Run `pnpm assets:validate` to verify every `.glb` in `packages/app/public/assets/` passes `gltf-validator` with zero errors and zero warnings.
4. Merge extracted manifests into `LevelConfig` via `LevelColliderManifestSchema` and `mergeColliderManifestIntoLevel`, and reference `.glb` visuals through `VisualSpec` (`{ shape: "glb", url, scale }`) loaded by `GLTFAssetLoader`.
5. Verify completion: `pnpm assets:validate` reports all `.glb` files valid with exit code 0.
