# Evaluating `@ui-sdk/core` & `@ui-sdk/web` for 2D UI and 3D Semantic Elements

> **Scope:** Primary-source evaluation of `ui-sdk.dev` (`@ui-sdk/core@0.1.0-beta.26` + `@ui-sdk/web@0.1.0-beta.26`) inside `greyboxed`, backed by the interactive playground at `/playground-ui-sdk.html` and Playwright E2E coverage across `chromium-local` and `chromium-worker`.

## Verdict

| Surface                                                              | Recommendation                                                              | Rationale                                                                                                                                                                                                                    |
| -------------------------------------------------------------------- | --------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **2D UI elements** (HUD, menus, settings, inspector panels)          | **Strong Adopt** (behind thin `@greyboxed/app` wrappers while `0.1.0-beta`) | Framework-free custom elements in light DOM, built-in WAI-ARIA + keyboard/focus behavior, zero runtime framework lock-in, and native `createAgent()` + WebMCP (`registerTools`) bridge.                                      |
| **3D elements** (scene meshes, diegetic widgets, selection overlays) | **Selective Hybrid ("Semantic 3D Bridge")**                                 | Excellent for selectable 3D entities, diegetic switches/inspectors, world-projected semantic overlays, and unified agent/a11y parity. **Never** place `@ui-sdk` inside `@greyboxed/sim`, physics, or continuous frame loops. |

```mermaid
flowchart LR
  subgraph Sim["@greyboxed/sim (Pure, Deterministic)"]
    W["SimulationWorld + Rapier3D"]
  end

  subgraph Render["@greyboxed/render-three"]
    V["ThreeSceneView + PlaygroundSceneInspector"]
    R["Raycaster Pick & Vector3.project()"]
  end

  subgraph App["@greyboxed/app (@ui-sdk Semantic Bridge)"]
    A["createAgent() / window.__UI_SDK_AGENT__"]
    U2["2D Controls: ui-switch, ui-segmented-control, ui-button"]
    U3["3D Overlay Primitive: gb-scene-entity (definePrimitive)"]
  end

  W -- "RenderFrame snapshot" --> V
  V --> R
  R -- "Screen coordinates (x, y, visible)" --> U3
  V -- "Canvas click hit entityId" --> U3
  U2 -- "InputSource / view controls" --> Sim
  U2 -- "CameraPreset" --> V
  U3 -- "setSelectedEntity(id)" --> V
  A <--> U2
  A <--> U3
```

## Installed Packages & Primary-Source Facts

Verified directly from installed `node_modules/@ui-sdk/*/package.json` and `.d.ts` files:

| Package        | Version         | License      | Repository                                                    | Subpath Exports                                                                                                                                                            |
| -------------- | --------------- | ------------ | ------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@ui-sdk/core` | `0.1.0-beta.26` | `Apache-2.0` | `git+https://github.com/vercel-labs/ui.git` (`packages/core`) | **72** (`"."`, `"./agent"`, `"./observe"`, `"./history"`, `"./shortcuts"`, `"./overlays"`, `"./layer.css"`, `"./web.css"`, and per-primitive subpaths)                     |
| `@ui-sdk/web`  | `0.1.0-beta.26` | `Apache-2.0` | `git+https://github.com/vercel-labs/ui.git` (`packages/web`)  | **63** (`"."`, `"./agent"`, `"./events"`, `"./observe"`, `"./history"`, and per-element registration subpaths such as `"./button"`, `"./switch"`, `"./segmented-control"`) |

Both packages declare zero runtime third-party dependencies (`@ui-sdk/web` declares only `@ui-sdk/core: "^0.1.0-beta.26"` as a peer dependency) and ship offline Markdown docs (`docs/llms.txt`, `docs/agents.md`, `docs/components/*.md`), `custom-elements.json`, and `html-custom-data.json`.

### Key APIs Used in This Spike

- **`@ui-sdk/web/agent`** (re-exports `@ui-sdk/core/agent`):
  - `createAgent({ allow?, timeout? })` — must be created **before** mounting components so it captures registrations. Exposes `snapshot()`, `act({ steps }, { signal? })`, `query(...)`, `subscribe(...)`, and JSON-Schema `tools`.
  - `registerTools(agent, { allow })` — registers `snapshot`, `query`, and `act` with WebMCP (`document.modelContext.registerTool`) when available.
  - Every agent-initiated change carries `detail.source === "agent"` on component DOM events (`checkedchange`, `valuechange`, `selectedchange`).
- **`@ui-sdk/web` built-in custom elements** (light DOM, unstyled, registered by side-effect import):
  - `@ui-sdk/web/switch` → `<ui-switch>` + `<ui-switch-thumb>` (`setChecked`, `toggle`; `checkedchange` event; WAI-ARIA `switch` role).
  - `@ui-sdk/web/segmented-control` → `<ui-segmented-control>` + `<ui-segmented-control-indicator>` + `<ui-segmented-control-item>` (`setValue`; `valuechange` event; WAI-ARIA `radiogroup`/`radio` semantics with `--segmented-control-indicator-*` CSS vars).
  - `@ui-sdk/web/button` → `<ui-button>` wrapping native `<button>` (`press`; `action` event).
- **`@ui-sdk/core` + `@ui-sdk/web` custom semantic primitives**:
  - `definePrimitive(...)` + `createChange(context)` with `agent: { actions: ["setSelected", "toggleSelection"] }` automatically registers a custom component inside the **same** `agent.snapshot()` / `agent.act()` namespace as built-in controls.
  - `createParts(primitive, { root: { tag: "gb-scene-entity", display: "contents", target: wrappedButton, api: ["setSelected", "toggleSelection"] } })` binds the primitive onto a real native `<button>` inside `<gb-scene-entity>`.

## Bundle Size Measurement

Measured with Vite `v8.4.6` production build (`target: "es2023"`):

| Artifact                                                                                      | Raw Size      | Gzip Size    | Notes                                                                          |
| --------------------------------------------------------------------------------------------- | ------------- | ------------ | ------------------------------------------------------------------------------ |
| Existing `index.html` entry (`index-gXKs35q0.js`)                                             | **6.76 kB**   | **2.76 kB**  | **0.00 kB delta** — `@ui-sdk` is confined to `playground-ui-sdk.html`          |
| `playground-*.js` (`@ui-sdk/core` + `createAgent` + `definePrimitive` + `createParts` + glue) | **134.10 kB** | **47.57 kB** | Dominated by `@ui-sdk/core/agent` (`105 kB` unminified dist file)              |
| `segmented-control-*.js`                                                                      | **20.64 kB**  | **7.80 kB**  | Lazy-registered via dynamic `import("@ui-sdk/web/segmented-control")`          |
| `switch-*.js`                                                                                 | **4.06 kB**   | **1.55 kB**  | Lazy-registered via dynamic `import("@ui-sdk/web/switch")`                     |
| `button-*.js` (2 chunks: `0.45 kB` + `1.67 kB`)                                               | **2.12 kB**   | **1.09 kB**  | Lazy-registered via dynamic `import("@ui-sdk/web/button")`                     |
| `announce-*.js`                                                                               | **0.78 kB**   | **0.45 kB**  | Shared ARIA live-region helper                                                 |
| **Total `@ui-sdk` + playground JS**                                                           | **161.70 kB** | **58.46 kB** | Well under the repo's `500 kB` `app-chunk` budget                              |
| `render-three` delta (`PlaygroundSceneInspector`)                                             | **+4.16 kB**  | **+0.56 kB** | `676.98 kB` (`169.63 kB` gz) vs `234.85 + 437.97 = 672.82 kB` (`169.07 kB` gz) |

## TypeScript 7 Strictness & Real Friction Encountered

Typechecking against `tsconfig.base.json` (`strict`, `exactOptionalPropertyTypes`, `noUncheckedIndexedAccess`, `noPropertyAccessFromIndexSignature`, `verbatimModuleSyntax`, `erasableSyntaxOnly`) passed on the **first run** (`typecheck: 6 projects ok`) with zero `any`, zero casts, and zero non-null assertions.

Real friction encountered in this repo:

1. **Oxlint `import/no-unassigned-import`:** `@ui-sdk/web` registers custom elements via bare side-effect imports (e.g. `import "@ui-sdk/web/button"`), and `@ui-sdk/core/layer.css` is also a side-effect import. In this repo's strict `.oxlintrc.json`, we resolved this cleanly without disabling rules by dynamically importing the component entries via `await Promise.all([import("@ui-sdk/web/button"), ...])` and declaring `@layer ui-sdk;` directly in the HTML `<style>` block (matching `index.html` and `preview.html`).
2. **Pre-1.0 beta status (`0.1.0-beta.26`):** `agent` on `definePrimitive` is marked `@experimental` in `.d.ts`, and `createAgent()` relies on being instantiated before components mount. Wrapping `@ui-sdk` inside a thin adapter module in `@greyboxed/app` insulates game code from API churn.
3. **Custom primitive `selected` property vs attribute sync:** `createParts` exposes `api` methods automatically from `api: [...]`; live property sync (`entry.wrapper.selected = selected`) works alongside `toggleAttribute("data-selected", selected)` on the inner `<button>` so both CSS styling and `agent.snapshot()` stay synchronized.
4. **3D projection cost:** Projecting 2 entities per frame is negligible. For large scenes (hundreds of units or crowds), do **not** create one DOM `<gb-scene-entity>` per entity — only mount semantic overlays for focused, interactive, or nearby entities (and throttle DOM transforms when off-screen).
5. **Untyped DOM event details:** `checkedchange`, `valuechange`, and `selectedchange` arrive as `CustomEvent` on standard `Element` listeners. A tiny `readDetail(event)` type guard keeps strict TS 7 + Oxlint happy without `as` casts.
6. **Three.js `BoxHelper` gotcha (fixed during spike):** `BoxHelper.update()` re-reads the original constructor target object rather than what `setFromObject(root)` later switched to; calling `setFromObject(root)` directly ensures the wireframe highlight tracks selection switches accurately across entities.

## Architectural Boundary Check

- `@greyboxed/contracts`: untouched (0 `@ui-sdk` imports).
- `@greyboxed/sim`: untouched (0 `@ui-sdk` imports; remains 100% pure & deterministic).
- `@greyboxed/render-three`: added minimal `PlaygroundSceneInspector` + `createUiSdkPlaygroundView` wrapping `ThreeSceneView` and `createRenderer` (0 `@ui-sdk` imports).
- `@greyboxed/app`: solely owns `@ui-sdk/core` and `@ui-sdk/web`, dynamically imports `@greyboxed/render-three`, and keeps `index.html` production chunks unchanged.

## Next Steps (If Adopted)

1. Wrap core 2D HUD/settings controls (pause, audio, camera, graphics quality, inspector drawers) in a small `packages/app/src/ui/` adapter around `@ui-sdk/web`.
2. Reuse `registerTools(agent, { allow })` behind a dev/opt-in flag for WebMCP browser-agent testing and automated QA flows.
3. For 3D diegetic controls (switches, terminals, selectable props), keep simulation authority in `@greyboxed/sim` via `InputSource` / discrete commands and expose only a bounded set of active/nearby interactables through `<gb-scene-entity>` overlays.
