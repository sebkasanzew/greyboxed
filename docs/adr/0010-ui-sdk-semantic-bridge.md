# Adopt `@ui-sdk` as default 2D HUD and Semantic 3D Bridge

`@ui-sdk/core` and `@ui-sdk/web` (`0.1.0-beta.26`) are adopted behind thin adapter modules in `packages/app/src/ui/` as the default bridge for both 2D HUD controls (`<ui-segmented-control>`, `<ui-switch>`, `<ui-button>`) and bounded, world-projected 3D interactive entity overlays (`<gb-scene-entity>`). Every control and semantic entity shares one `createAgent()` bridge (`window.__UI_SDK_AGENT__`) and registers WebMCP tools (`registerTools`) when `document.modelContext` is available.

This choice preserves strict architectural boundaries: `@greyboxed/contracts`, `@greyboxed/sim`, and `@greyboxed/render-three` never import `@ui-sdk`. `@greyboxed/render-three` provides only pure Three.js scene inspection helpers (`pickEntityAtNdc`, `projectEntityToScreen`, `setSelectedEntity` via `BoxHelper.setFromObject`, and optional `setCameraPreset`), keeping simulation state deterministic and physics authority exclusively in `@greyboxed/sim`.

## Considered Options

- **Keep raw hand-rolled DOM controls for `/` and confine `@ui-sdk` to `/playground-ui-sdk.html`**: keeps `index` slightly smaller, but duplicates accessibility/keyboard behavior and leaves the primary app without agent-addressable controls or semantic 3D entity selection.
- **Mount one `<gb-scene-entity>` DOM element for every simulation Entity unconditionally**: gives total coverage, but degrades DOM/layout performance for large scenes with hundreds of entities.
- **Import `@ui-sdk` inside `@greyboxed/render-three` or `@greyboxed/sim`**: couples simulation or rendering adapters to a `0.1.0-beta` UI package and breaks package dependency boundaries.

## Consequences

- While `@ui-sdk` remains `0.1.0-beta`, all direct `@ui-sdk/*` primitive registration, event detail decoding, and `createAgent()` lifecycle management stay isolated inside `packages/app/src/ui/` so upgrades or replacements remain localized.
- Built-in custom elements are registered via dynamic `import()` in `registerUiSdkElements()` to satisfy strict Oxlint `import/no-unassigned-import` rules without disabling lint checks; `@layer ui-sdk;` is declared in HTML `<style>` blocks.
- `SceneEntityOverlay` bounds DOM badges (`MAX_OVERLAY_ENTITIES = 8`: primary player plus dynamic props) and refreshes them cleanly on `setLevel()`; `ThreeRenderView.setLevel()` clears selection highlights so stale `BoxHelper` wireframes never persist across level transitions.
- Adding `@ui-sdk` to `/` increases the initial app JS budget usage compared to plain DOM; per-chunk bundle budgets in `scripts/check-bundle-budget.ts` remain enforced without relaxation.
