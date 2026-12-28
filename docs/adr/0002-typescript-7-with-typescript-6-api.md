# TypeScript 7 only, no TypeScript 6 compatibility alias

Type checking runs directly on TypeScript 7 (the native compiler) because a fast feedback loop is a core goal for agent work. Replacing `dependency-cruiser` and `knip` with Fallow (and ESLint with Oxlint) removed every tool that depended on TypeScript's legacy JavaScript compiler API, so `@typescript/typescript6` is not installed. If a future tool requires the JS compiler API, add `@typescript/typescript6` as an aliased devDependency rather than downgrading `typescript`.

## Considered Options

- **Pin everything to TypeScript 5.9/6**: what the first draft did for `dependency-cruiser`, giving up native typecheck speed.
- **Dual-install TypeScript 7 + `@typescript/typescript6`**: unnecessary once Fallow replaced the JS-API tools.
