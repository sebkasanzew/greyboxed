# pnpm workspace packages instead of folders

The code lives in separate workspace packages (`packages/*`, scoped `@greyboxed/*`) rather than folders under one `src/`. Each package declares its own dependencies, so a boundary such as "the Simulation never imports Three.js" is enforced by module resolution itself, not only by linters. It also makes engines replaceable: swapping Three.js for Babylon.js, or Rapier for another physics engine, means adding a sibling package and rewiring the app, not editing the Simulation.

## Considered Options

- **Folders under `src/` with lint-enforced boundaries**: what the first draft did (dependency-cruiser + a second tsconfig). Fewer config files, but every boundary depends on a linter being run and configured correctly.
