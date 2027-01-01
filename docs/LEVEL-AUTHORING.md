# Level Authoring — External Tools + 2-Way glTF 2.0 Workflow

`greyboxed` compiles standard **glTF 2.0 (`.glb`)** scenes directly into validated `LevelConfig` data and exports any `LevelConfig` back to an editable `.glb` with color-coded meshes, PBR materials, and custom properties.

**All level editing happens exclusively in external 3D tools** (**Blender 4**, **Godot 4**, or **Unreal Engine 5**). The browser workbench at `/playground-editor.html` is **100% read-only preview, inspection, debug, import/export, and live playtest**.

```mermaid
flowchart LR
  A["greyboxed LevelConfig / courtyard"] -->|"Export .glb…<br/>(CLI or /playground-editor.html)"| B[".glb Scene<br/>(color-coded meshes + gb_* extras)"]
  B -->|"Open & edit"| C["Blender 4 / Godot 4 / UE5"]
  C -->|"Re-export glTF 2.0 (.glb)"| D["Updated .glb"]
  D -->|"levels:compile or Import .glb…"| E["Validated LevelConfig<br/>+ optional stripped .art.glb"]
  E -->|"Inspect & Playtest"| F["Deterministic Rapier Sim + Three.js"]
  E -->|"Export .glb… again"| B
```

## Quick Start CLI

```bash
# Export a built-in level or LevelConfig JSON to an editable .glb
pnpm levels:export courtyard --out assets/levels/courtyard.glb
pnpm levels:export stepping-stones --out assets/levels/stepping-stones.glb
pnpm levels:export courtyard-pillars --out assets/levels/courtyard-pillars.glb
pnpm levels:export my-level.level.json --out assets/levels/my-level.glb

# Validate with gltf-validator and compile back to LevelConfig JSON
pnpm levels:compile assets/levels/courtyard.glb --out packages/app/public/levels/courtyard.level.json

# If your .glb also includes non-helper visual art meshes, extract them cleanly
pnpm levels:compile assets/levels/custom.glb \
  --out packages/app/public/levels/custom.level.json \
  --art-out packages/app/public/levels/custom.art.glb
```

Built-in level IDs accepted by `levels:export`: `default` (`greybox-level`), `courtyard`, `stepping-stones`, `courtyard-pillars`.

> Sample level location: `assets/levels/courtyard.glb` and `packages/app/public/levels/courtyard.level.json` (kept outside `packages/app/public/assets/` so prop preview checks in `scripts/assets-validate.ts` stay isolated).

## Browser Workbench (`/playground-editor.html`)

The browser workbench is strictly **inspect, debug, import/export, and playtest only** — there are no in-browser add/delete/duplicate/edit controls:

- **Level Selector:** Switch between `courtyard` and every level in `LEVEL_CATALOG`.
- **Camera Presets & Debug Overlays:** Toggle `Orbit`, `Top-Down`, `Focus` (selected entity), plus `Grid`, `Spawn`, and `Triggers` overlays.
- **Scene Outliner & Inspector (Read-Only):** Click any entity in 3D or in the outliner (`SPAWN_PLAYER`, `COL_*`, `TRIG_*`, `PLAT_*`, `PROP_*`) to inspect its exact glTF node name, transform, collider, visual spec, and the **External Tool Custom Properties (`gb_*`)** to edit in Blender/Godot/UE5.
- **Import `.glb…` Dialog:** Drag-and-drop or browse for a `.glb` (or read-only `.level.json`), copy the `levels:compile` CLI command, and view tool-specific export checklists with inline UI mockups.
- **Export `.glb…` Dialog:** Download `<level-id>.glb`, run the in-memory **Round-Trip Self-Test** (`LOSSLESS OK` + byte size & node count), copy the `levels:export` CLI command, and view tool-specific import/editing guides.
- **Playtest:** Launches the deterministic Rapier simulation in-browser with live telemetry (`Tick`, `Pos`, `Speed`, `Grounded`, `Event`).
- **Bundle note:** `@gltf-transform/core` is dynamically imported only inside `/playground-editor.html`, keeping a **0.00 kB delta** on the production `index.html` bundle.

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

## External Tool Import & Export Checklists

Interactive inline UI mockups matching each checklist below are built right into the **Export `.glb…`** and **Import `.glb…`** dialogs in `/playground-editor.html`.

### Blender 4

**Importing & Editing:**

1. Open Blender 4 and click **`File → Import → glTF 2.0 (.glb/.gltf)`**.
2. In the **Outliner (Scene Collection)**, select/move/scale `SPAWN_PLAYER`, `COL_*`, `TRIG_*`, `PLAT_*`, and `PROP_*` nodes (`1 unit = 1 m`).
3. Open **Object Properties** (orange square icon on the right sidebar) → expand **Custom Properties** to inspect or edit `gb_*` fields.

**Exporting back to `greyboxed`:**

1. Click **`File → Export → glTF 2.0 (.glb/.gltf)`**.
2. In the right-hand settings sidebar, set these 4 controls:
   - **Format:** `glTF Binary (.glb)`
   - **Include → Data → `[✓] Custom Properties`** _(REQUIRED so `gb_*` / `extras.greyboxed` survive)_
   - **Transform → `[✓] +Y Up`** _(REQUIRED to match Three.js / Rapier coordinate system)_
   - **Data → Mesh → `[✓] Apply Modifiers`**
3. Drop the exported `.glb` onto `/playground-editor.html` (or **Import `.glb…`**) or run `pnpm levels:compile`.

### Godot 4

**Importing & Editing:**

1. Drop the exported `.glb` into `res://levels/` inside the **FileSystem** dock.
2. Right-click the `.glb` → **New Inherited Scene** to open the editable `Node3D` hierarchy.
3. Select any node (`SPAWN_PLAYER`, `COL_*`, `TRIG_goal_*`, `PLAT_*`, `PROP_*`) and edit `gb_*` entries under **Inspector → Node → Metadata**.

**Exporting back to `greyboxed`:**

1. Click **`Scene → Export As… → glTF 2.0 Scene…`** and save with a `.glb` extension.
2. Keep **Binary format (`.glb`)** and **Export Node Metadata** enabled.
3. Confirm node prefix names before saving, then drop the `.glb` onto `/playground-editor.html` or run `pnpm levels:compile`.

### Unreal Engine 5

**Importing & Editing:**

1. Open **Content Drawer → Import** and select the exported `.glb` (Interchange / glTF importer).
2. Place the imported meshes in your Level at origin (`100 cm` in UE5 = `1.0 m` in `greyboxed`).
3. Keep exact actor names in **World Outliner**: `SPAWN_PLAYER`, `COL_*`, `TRIG_goal_*`, `TRIG_hazard_*`, `TRIG_checkpoint_*`, `PLAT_*`, `PROP_*`.
   - _Note:_ Some UE5 glTF exporters drop custom extras; prefix names still compile static colliders, triggers, platforms, props, and player spawn cleanly.

**Exporting back to `greyboxed`:**

1. Enable **`Edit → Plugins → GLTF Exporter`** (restart UE5 if prompted).
2. Select your level actors in the Outliner and click **`File → Export Selected → glTF Binary (.glb)`** (or **Export All**).
3. In **glTF Export Options**, confirm:
   - **Format:** `glTF Binary (.glb)`
   - **Uniform Scale:** `0.01` (`100 cm → 1 m`)
   - **Coordinate System:** `+Y Up`
4. Drop the exported `.glb` onto `/playground-editor.html` or run `pnpm levels:compile`.
