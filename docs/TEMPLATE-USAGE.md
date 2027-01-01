# Using greyboxed as a Project Template

`greyboxed` keeps all showcase playgrounds and sample levels isolated inside `packages/app/examples/` so core starter code (`packages/app/src/`) stays free of compile-time dependencies on examples.

## Starter vs. Examples

| Location                                                  | Role                                                                                                         | Kept after `template:init`? |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ | --------------------------- |
| `packages/contracts/`                                     | `DEFAULT_LEVEL_CONFIG` (`greybox-level`), branded units, schemas, and port contracts                         | Yes                         |
| `packages/app/src/`                                       | Core runtime, lazy Dev Workbench, and optional `import.meta.glob` loader (`example-levels.ts`)               | Yes                         |
| `packages/app/examples/`                                  | Gallery page, showcase playgrounds, and example levels (`courtyard`, `courtyard-pillars`, `stepping-stones`) | No (removed)                |
| `packages/app/e2e/playground-*.spec.ts`                   | E2E specs exercising showcase pages under `/examples/*.html`                                                 | No (removed)                |
| `packages/app/e2e/smoke.spec.ts`, `dev-workbench.spec.ts` | Core starter E2E specs targeting `/` and `/?dev=1`                                                           | Yes                         |

## Browsing Examples

Start the dev server and open the examples gallery:

```bash
pnpm dev
```

- Starter scene (clean release mode): `/`
- Starter scene with hidden Dev Workbench: `/?dev=1`
- Examples gallery: `/examples/` (or `/examples/index.html`)
- Camera & Raycast Lab: `/examples/camera-raycast.html`
- `@ui-sdk` 2D + 3D Bridge: `/examples/ui-sdk.html`
- Courtyard Workbench Showcase: `/examples/editor.html`

`packages/app/vite.config.ts` auto-discovers `packages/app/examples/*.html` only when `packages/app/examples/` exists, emitting each page under `/examples/<stem>.html` locally and on Vercel previews.

## Adding an Optional Example Level

Create a file under `packages/app/examples/levels/<name>.ts` exporting `exampleLevel: ExampleLevelDefinition`:

```ts
import type { ExampleLevelDefinition } from "../../src/example-levels";

export const exampleLevel: ExampleLevelDefinition = {
  level: myLevelConfig,
  label: "My Example",
  detail: "Short description",
  features: ["triggers"],
};
```

`packages/app/src/example-levels.ts` discovers these modules eagerly via Vite's optional `import.meta.glob` and sorts them by `level.id`. When `packages/app/examples/` is removed, `EXAMPLE_LEVELS` cleanly evaluates to `[]` and `LEVEL_CATALOG` reduces to `[DEFAULT_LEVEL_CONFIG]`.

## Stripping Examples for a New Game (`pnpm template:init`)

Preview what will be removed without modifying any files:

```bash
pnpm template:init --name my-game --dry-run
```

Apply the cleanup non-interactively (or omit `--yes` in an interactive terminal to confirm):

```bash
pnpm template:init --name my-game --yes
```

`pnpm template:init`:

1. Removes `packages/app/examples/` (example levels, showcase HTML pages, gallery, and helpers).
2. Removes example-only E2E specs matching `packages/app/e2e/playground-*.spec.ts`.
3. Removes `packages/app/examples/` entries from `fallow.config.ts` while preserving formatting.
4. Optionally updates root `package.json` `name` when `--name <slug>` is provided.

If you also want to remove sample authored glTF artifacts, delete `assets/levels/courtyard.glb` and `packages/app/public/levels/courtyard.level.json`.
