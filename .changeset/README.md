# Changesets

`greyboxed` uses [Changesets](https://github.com/changesets/changesets) for lockstep `0.x` versioning across all publishable `@greyboxed/*` packages (`fixed` group in `.changeset/config.json`).

## `0.x` Versioning Policy (Three.js-style)

Until `1.0.0`, `greyboxed` stays on `0.minor.patch`:

- **`patch` (`0.1.0` → `0.1.1`)**: bug fixes, internal refactors, documentation, and backward-compatible tweaks.
- **`minor` (`0.1.x` → `0.2.0`)**: new features **or** breaking API changes (include a concise migration note in the changeset markdown so human and agent callers can upgrade mechanically).
- **Avoid `major` (`1.0.0`)** during the `0.x` era. Review every generated "Version Packages" PR before merging to confirm no package jumped to `1.0.0` prematurely.

## Adding a Changeset

```bash
pnpm exec changeset
```

Commit the generated `.changeset/<slug>.md` file with your PR. Never edit `CHANGELOG.md` or package versions manually outside the release PR.

## Future Packages

When adding a new publishable package (for example `greyboxed` or `@greyboxed/cli`):

1. Add `publishConfig` to its `package.json` (picked up automatically by `packages:build`, `packages:verify`, and `packages:smoke`).
2. Add its package name to the `fixed` array in `.changeset/config.json` if it versions in lockstep with core packages.
