# Level Authoring — 2-Way glTF 2.0 Workflow

`greyboxed` compiles standard **glTF 2.0 (`.glb`)** scenes directly into validated `LevelConfig` data and exports any `LevelConfig` back to an editable `.glb` with visible color-coded meshes, PBR materials, and custom properties.

You can start a **Level** in `/playground-editor.html` (or from code), export it to `.glb`, edit it in **Blender**, **Godot 4**, or **Unreal Engine 5**, re-import it to playtest live physics, and repeat indefinitely.

```mermaid
flowchart LR
  A["greyboxed LevelConfig / courtyard"] -->|"Export .glb<br/>(CLI or /playground-editor.html)"| B[".glb Scene<br/>(color-coded meshes + extras)"]
  B -->|"Open & edit"| C["Blender / Godot 4 / UE5"]
  C -->|"Re-export glTF 2.0 (.glb)"| D["Updated .glb"]
  D -->|"levels:compile or Import .glb"| E["Validated LevelConfig<br/>+ optional stripped .art.glb"]
  E -->|"Instant Playtest"| F["Deterministic Rapier Sim + Three.js"]
  E -->|"Export .glb again"| B
```

## Quick Start CLI

```bash
# Export a built-in preset or LevelConfig JSON to an editable .glb
pnpm levels:export courtyard --out assets/levels/courtyard.glb
pnpm levels:export my-level.level.json --out assets/levels/my-level.glb

# Validate with gltf-validator and compile back to LevelConfig JSON
pnpm levels:compile assets/levels/courtyard.glb --out packages/app/public/levels/courtyard.level.json

# If your .glb also includes non-helper visual art meshes, extract them cleanly
pnpm levels:compile assets/levels/custom.glb \
  --out packages/app/public/levels/custom.level.json \
  --art-out packages/app/public/levels/custom.art.glb
```

Built-in preset IDs accepted by `levels:export`: `default`, `courtyard`, `spiral-tower`, `parkour-gauntlet`, `crate-courtyard`.

> Sample level location: `assets/levels/courtyard.glb` and `packages/app/public/levels/courtyard.level.json` (kept outside `packages/app/public/assets/` so prop preview checks in `scripts/assets-validate.ts` stay isolated).

## Node Naming Convention

World transforms (`translation`, `rotation`, `scale`) are always resolved recursively, so grouping objects under parent **Empty** / **Node3D** / **Actor** transforms works cleanly in all three tools.

| Prefix / Name          | `gb_kind` alias | Compiled `LevelConfig` field                               | Visual in Exported `.glb`                                  |
| ---------------------- | --------------- | ---------------------------------------------------------- | ---------------------------------------------------------- |
| `SPAWN_PLAYER`         | `spawn`         | `playerSpawn`                                              | Cyan diamond beacon                                        |
| `COL_<id>`             | `static`        | `staticObjects[]`                                          | Opaque PBR mesh (`box` / `sphere` / `capsule` / `trimesh`) |
| `TRIG_goal_<id>`       | `trigger`       | `triggerVolumes[]` (`kind: "goal"`)                        | Translucent emerald volume                                 |
| `TRIG_hazard_<id>`     | `trigger`       | `triggerVolumes[]` (`kind: "hazard"`)                      | Translucent crimson volume                                 |
| `TRIG_checkpoint_<id>` | `trigger`       | `triggerVolumes[]` (`kind: "checkpoint"`)                  | Translucent sky-blue volume                                |
| `PLAT_<id>`            | `platform`      | `kinematicPlatforms[]`                                     | Opaque cyan/amber platform mesh                            |
| `PROP_<id>`            | `prop`          | `props[]`                                                  | Opaque proxy mesh (with `gb_prop_url` if `.glb` prop)      |
| Any other mesh         | _(none)_        | Excluded from physics; extracted to `--art-out` `.art.glb` | Preserved intact                                           |

## Custom Properties Reference

The compiler accepts **both**:

1. Flat **DCC-friendly `gb_*` custom properties** (easy to inspect and edit in Blender, Godot 4, and UE5).
2. Namespaced **`extras.greyboxed`** JSON metadata (written automatically on export for lossless round-trips).

### Scene Properties (`scene.extras`)

| Flat Key                | `extras.greyboxed` Key | Type     | Description                                       |
| ----------------------- | ---------------------- | -------- | ------------------------------------------------- |
| `gb_id`                 | `id`                   | `string` | Level ID (e.g. `"courtyard"`)                     |
| `gb_ground_half_extent` | `groundHalfExtent`     | `number` | Playable half-extent in meters                    |
| `gb_gravity_y`          | `gravityY`             | `number` | Negative vertical gravity in m/s² (default `-18`) |

### Node Properties (`node.extras`)

| Flat Key                | `extras.greyboxed` Key | Applies To                              | Description                                                                    |
| ----------------------- | ---------------------- | --------------------------------------- | ------------------------------------------------------------------------------ |
| `gb_kind`               | `kind`                 | All                                     | `"spawn" \| "static" \| "trigger" \| "platform" \| "prop"`                     |
| `gb_id`                 | `id`                   | All                                     | Override entity ID derived from node name                                      |
| `gb_collider`           | `collider.shape`       | `static`, `trigger`, `platform`, `prop` | `"box" \| "sphere" \| "capsule" \| "trimesh"`                                  |
| `gb_color`              | `visual.colorHex`      | `static`, `platform`, `prop`            | Hex color string (`"#0ea5e9"`) or 24-bit integer                               |
| `gb_trigger_kind`       | `triggerKind`          | `trigger`                               | `"goal" \| "hazard" \| "checkpoint"`                                           |
| `gb_trigger_once`       | _(warns)_              | `trigger`                               | Parsed and warned (ignored until one-shot triggers exist in sim)               |
| `gb_platform_axis`      | `travelOffset`         | `platform`                              | `"x" \| "y" \| "z"` motion axis (default `"y"`)                                |
| `gb_platform_amplitude` | `travelOffset`         | `platform`                              | Travel distance in meters along axis (default `2`)                             |
| `gb_platform_period`    | `periodTicks`          | `platform`                              | Oscillation period in fixed ticks (default `180`, min `2`)                     |
| `gb_prop_url`           | `visual.url`           | `prop`                                  | Published `.glb` URL (e.g. `"/assets/props/crate/crate.glb"`)                  |
| `gb_random_xz`          | `randomXz`             | `prop`                                  | JSON string `{"minX":2,"maxX":5,"minZ":2,"maxZ":5}` or `[minX,maxX,minZ,maxZ]` |

## DCC & Engine Workflows

### Blender (4.x)

1. **Import:** `File → Import → glTF 2.0 (.glb/.gltf)` and choose `assets/levels/courtyard.glb`.
2. **Edit:** Move/rotate/scale `COL_*`, `TRIG_*`, `PLAT_*`, `PROP_*`, or `SPAWN_PLAYER` directly. Add custom properties in **Object Properties → Custom Properties** (`gb_kind`, `gb_collider`, `gb_platform_axis`, etc.).
3. **Export:** `File → Export → glTF 2.0 (.glb/.gltf)` with:
   - **Format:** `glTF Binary (.glb)`
   - **Include → Custom Properties:** ✅ **Enabled** (required so `gb_*` / `extras.greyboxed` survive)
   - **Transform → +Y Up:** ✅ **Enabled** (matches glTF / Three.js / Rapier coordinate system)
4. **Re-import:** Drop the exported `.glb` directly onto `/playground-editor.html` or run `pnpm levels:compile`.

### Godot 4

1. **Import:** Copy `assets/levels/courtyard.glb` into your Godot project `res://levels/`.
2. **Edit:** Open the scene, instance or inherit it, edit transforms and node names (`COL_*`, `TRIG_goal_*`, `PLAT_*`, `PROP_*`, `SPAWN_PLAYER`). Attach metadata properties in the Inspector under **Node → Metadata** (`gb_kind`, `gb_collider`, etc.).
3. **Export:** `Scene → Export As... → glTF 2.0 Scene...` (`*.glb`), keeping custom metadata export enabled.
4. **Re-import:** Drop onto `/playground-editor.html` or run `pnpm levels:compile`.

### Unreal Engine 5

1. **Import:** Import `courtyard.glb` using Interchange / glTF Importer.
2. **Edit:** Arrange level blockout actors using the exact `COL_*`, `TRIG_*`, `PLAT_*`, `PROP_*`, `SPAWN_PLAYER` names. Add user metadata tags/properties matching `gb_*` where supported by your exporter.
3. **Export:** Export selected level geometry via **File → Export Selected → glTF Binary (`.glb`)** with `+Y Up` conversion and extras enabled.
4. **Re-import:** Drop onto `/playground-editor.html` or run `pnpm levels:compile`.

## Browser Editor (`/playground-editor.html`)

- **Import `.glb`:** Click **Import .glb** or drag-and-drop any `.glb` directly onto the 3D viewport.
- **Export `.glb`:** Click **Export .glb** to download `<level-id>.glb` ready for Blender/Godot/UE5.
- **Round-Trip Self-Test:** Exports in memory, re-imports, and verifies exact lossless semantic equality (reports byte size, node count, warning count, and any diffs).
- **Bundle note:** `@gltf-transform/core` is dynamically imported only when you invoke `.glb` import/export/self-test in `/playground-editor.html`, adding **0.00 kB** to the production `index.html` bundle.
