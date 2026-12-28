# Engines sit behind narrow, game-owned ports

Physics and rendering engines are adapters (`physics-rapier`, `render-three`) behind ports defined in `@greyboxed/contracts`. The physics port exposes only the operations this game actually uses (spawn a body, set velocity, step, ground check, read, reset) and grows only when gameplay needs it; it does not mirror any engine's full API. Every adapter must pass a shared contract test suite, so replacing Rapier or Three.js (e.g. with Jolt or Babylon.js) is adding a package and rewiring `app`.

## Considered Options

- **Encapsulate Rapier inside the Simulation without a port**: less code, but swapping the engine would mean rewriting the Simulation.
- **Generic engine abstraction covering all common physics features**: tends to leak engine semantics and doubles the API surface for features the game never uses.

## Consequences

Determinism is a property of the physics adapter. A **Replay** records the adapter id and version and is rejected when they don't match, rather than silently diverging.
