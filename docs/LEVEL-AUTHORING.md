# Level Authoring — External Tools + 2-Way glTF 2.0 Workflow

`greyboxed` compiles standard **glTF 2.0 (`.glb`)** scenes directly into validated `LevelConfig` data and exports any `LevelConfig` back to an editable `.glb` with color-coded meshes, PBR materials, and custom properties.

**All level editing happens exclusively in external 3D tools** (**Blender 5** `5.3 / 5.2 LTS`, **Godot 4** `4.8`, or **Unreal Engine 5** `5.9`). The browser workbench at `/playground-editor.html` is **100% read-only preview, inspection, debug, import/export, and live playtest**.

```mermaid
flowchart LR
  A["greyboxed LevelConfig / courtyard"] -->|"Export .glb…<br/>(CLI or /playground-editor.html)"| B[".glb Scene<br/>(color-coded meshes + gb_* extras)"]
  B -->|"Open & edit"| C["Blender 5 / Godot 4 / UE5"]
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

## Browser Workbench (Hidden Dev Mode & `/playground-editor.html`)

The released game at `/` launches **only the clean 3D simulation** (fullscreen canvas + subtle center reticle — zero debug HUD, outliner, badges, or `@ui-sdk` / `@gltf-transform` bundles loaded).

Open the read-only **Dev Workbench** on demand via any of:

1. **Keyboard shortcut:** `` ` `` (`Backquote`) or `Ctrl+Shift+D` (ignored while typing inside inputs/textareas/selects).
2. **Browser console API:** `window.__GREYBOXED_DEV__` (`open(variant?)`, `close()`, `toggle()`, `setVariant("A" | "B" | "C")`, `isOpen()`, `getVariant()`).
3. **URL query param:** `/?dev=1`, `/?dev=1&variant=A`, `/?dev=1&variant=B`, `/?dev=1&variant=C`.
4. **Preview alias route:** `/playground-editor.html` (forwards directly into `bootstrapGame(root, { initialDevOpen: true, defaultLevelId: "courtyard" })`).

### Switchable `@ui-sdk/web` Prototypes (`/prototype` Pattern)

When Dev Mode is open, a floating bottom-center pill (and `←` / `→` arrow keys) switches between three structurally distinct borderless `@ui-sdk/web` layouts, syncing `?variant=A|B|C` in the URL:

- **Variant A — `Glass Pill`:** Centered floating frosted-glass top pill + floating right sheet with `<ui-tabs>` (`Outliner` | `Inspector` | `Health`) + `<ui-dialog>` for Import/Export `.glb`.
- **Variant B — `Command Rail`:** Zero top bar; vertical floating left command rail + `<ui-collapsible>` 3-column bottom dock + `<ui-drawer side="right">` for Import/Export `.glb`.
- **Variant C — `Corner Islands`:** Zero bars or sidebars; 4 tiny corner islands powered by `<ui-popover>` panels + `<ui-dialog>` for Import/Export `.glb`.

### Replacing or Retheming the Workbench UI

Workbench state/logic (`DevWorkbenchController`) is strictly decoupled from presentation via `DevWorkbenchUiAdapter` (`packages/app/src/ui/workbench-port.ts`):

- **Retheme:** Override `@ui-sdk/core/web.css` `--ui-*` tokens or `--gb-*` glass tokens (`--gb-surface`, `--gb-accent`, `--gb-blur`, etc.).
- **Swap the UI framework:** Pass a custom React+shadcn, Svelte, Solid, or plain DOM implementation to `bootstrapGame(root, { devWorkbenchUi: myAdapter })`.

### Capabilities (Read-Only Inspect & Playtest)

There are no in-browser add/delete/duplicate/edit controls — edit levels exclusively in Blender 5 / Godot 4 / UE5:

- **Level Selector:** `@ui-sdk/web` `<ui-select>` switching between `Courtyard` and every level in `LEVEL_CATALOG`.
- **Camera Presets & Debug Overlays:** `Orbit`, `Top`, `Focus` (selected entity), plus `Grid`, `Spawn`, and `Triggers` switches.
- **Scene Outliner & Inspector (Read-Only):** Click any entity in 3D or in the outliner (`SPAWN_PLAYER`, `COL_*`, `TRIG_*`, `PLAT_*`, `PROP_*`) to inspect its exact glTF node name, transform, collider, visual spec, and **External Tool Custom Properties (`gb_*`)**.
- **Import `.glb…` / Export `.glb…`:** Drag-and-drop or browse for `.glb`/`.level.json`, download `<level-id>.glb`, run the in-memory **Round-Trip Self-Test** (`LOSSLESS OK`), copy CLI commands, and follow tool-specific Blender/Godot/UE5 inline SVG guides.
- **Mode Toggle (`Inspect` / `Playtest`):** Switches between free `OrbitCameraRig` inspection and the live deterministic Rapier simulation with `SpringArmCamera` and telemetry.
- **Bundle note:** `@ui-sdk/web`, `@ui-sdk/core/web.css`, and `@gltf-transform/core` are dynamically imported only when Dev Mode opens, keeping clean release `/` lean.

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

### Blender 5 (`5.3` / `5.2 LTS`)

**Importing & Editing:**

1. Open Blender 5 and click **`File → Import → glTF 2.0 (.glb/.gltf)`**.
2. In the **Outliner (Scene Collection)**, select/move/scale `SPAWN_PLAYER`, `COL_*`, `TRIG_*`, `PLAT_*`, and `PROP_*` nodes (`1 unit = 1 m`).
3. Open **Object Properties** (orange square icon on the right sidebar) → expand **Custom Properties** to inspect or edit `gb_*` fields.

**Exporting back to `greyboxed`:**

1. Click **`File → Export → glTF 2.0 (.glb/.gltf)`**.
2. In the right-hand settings sidebar, set these 4 controls:
   - **Format:** `glTF Binary (.glb)`
   - **Include → Data → `[✓] Custom Properties`** _(unchecked by default in Blender 5 — REQUIRED so `gb_*` / `extras.greyboxed` survive)_
   - **Transform → `[✓] +Y Up`** _(REQUIRED to match Three.js / Rapier coordinate system)_
   - **Data → Mesh → `[✓] Apply Modifiers`**
3. Drop the exported `.glb` onto `/playground-editor.html` (or **Import `.glb…`**) or run `pnpm levels:compile`.

### Godot 4 (`4.8`)

**Importing & Editing:**

1. Drop the exported `.glb` into `res://levels/` inside the **FileSystem** dock.
2. Right-click the `.glb` → **New Inherited Scene** to open the editable `Node3D` hierarchy.
3. To map glTF `extras` onto Godot node metadata (so `gb_*` keys show under **Inspector → Node → Metadata**), register a small `GLTFDocumentExtension` implementing `_import_node`.

**Exporting back to `greyboxed`:**

1. Click **`Scene → Export As… → glTF 2.0 Scene…`** and save with a `.glb` extension.
2. Naming prefixes (`SPAWN_PLAYER`, `COL_*`, `TRIG_*`, `PLAT_*`, `PROP_*`) compile out-of-the-box. To also write Godot node metadata back into glTF `extras`, implement `GLTFDocumentExtension._export_node`:

```gdscript
@tool
extends GLTFDocumentExtension

func _import_node(_state: GLTFState, _gltf_node: GLTFNode, json: Dictionary, node: Node) -> Error:
	if json.has("extras") and typeof(json["extras"]) == TYPE_DICTIONARY:
		for key in json["extras"].keys():
			node.set_meta(key, json["extras"][key])
	return OK

func _export_node(_state: GLTFState, _gltf_node: GLTFNode, json: Dictionary, node: Node) -> Error:
	var keys := node.get_meta_list()
	if keys.is_empty():
		return OK
	var extras: Dictionary = json.get("extras", {})
	for key in keys:
		if not key.begins_with("_"):
			extras[key] = node.get_meta(key)
	json["extras"] = extras
	return OK
```

3. Drop the `.glb` onto `/playground-editor.html` or run `pnpm levels:compile`.

### Unreal Engine 5 (`5.9`)

**Importing & Editing:**

1. Open **Content Drawer → Import** and select the exported `.glb` (Interchange / glTF importer).
2. Place the imported meshes in your Level at origin (`100 cm` in UE5 = `1.0 m` in `greyboxed`).
3. Keep exact actor names in **World Outliner**: `SPAWN_PLAYER`, `COL_*`, `TRIG_goal_*`, `TRIG_hazard_*`, `TRIG_checkpoint_*`, `PLAT_*`, `PROP_*`.
   - _Note:_ Some UE5 glTF exporters drop custom extras; prefix names still compile static colliders, triggers, platforms, props, and player spawn cleanly.

**Exporting back to `greyboxed`:**

1. Enable **`Edit → Plugins → glTF Exporter`** (restart UE5 if prompted).
2. Select your level actors in the Outliner and click **`File → Export Selected…`** (or **`File → Export All…`**) and choose Save as type **`*.glb`** (glTF Binary).
3. In **glTF Export Options**, confirm material baking / textures / LODs and `100 cm → 1 m` / `+Y Up` coordinates.
4. Drop the exported `.glb` onto `/playground-editor.html` or run `pnpm levels:compile`.
