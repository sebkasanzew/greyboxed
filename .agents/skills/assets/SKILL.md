---

name: assets
description: Adding, replacing, or troubleshooting 3D .glb assets and the optimize/validate pipeline.
---

1. Place source `.glb` files under `assets/raw/` (never drop unoptimized models directly into `packages/app/public/assets/`).
2. Run `pnpm assets:optimize` to apply dedup, prune, weld, Meshopt compression, and WebP texture conversion into `packages/app/public/assets/`.
3. Run `pnpm assets:validate` to verify every `.glb` in `packages/app/public/assets/` passes `gltf-validator` with zero errors and zero warnings.
4. Load runtime assets exclusively through `GLTFAssetLoader.loadGlb` (enforces `.glb` extension and Meshopt decoding).
5. Verify completion: `pnpm assets:validate` reports all `.glb` files valid with exit code 0.
