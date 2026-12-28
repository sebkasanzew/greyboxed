# Render engine sits behind a narrow port; deterministic Rapier lives inside the Simulation

Three.js is isolated behind `RenderViewPort` in `@greyboxed/render-three` (paired with a headless `NullRenderView` adapter for Node tests), while deterministic Rapier (`@dimforge/rapier3d-deterministic-compat`) is an internal local-substitutable dependency of `@greyboxed/sim`. Rendering requires browser and GPU globals that cannot run in headless Node or Web Workers, so two adapters justify `RenderViewPort`. By contrast, deterministic Rapier WASM runs directly and fast in Node, Vitest, and Web Workers; keeping it inside `@greyboxed/sim` gives the **Simulation** deep access to 3D shapes (capsules, spheres, boxes, trimeshes), shapecast grounding, and collision events behind a tiny external interface.

## Considered Options

- **Separate `PhysicsPort` + `packages/physics-rapier` + handwritten `fake-physics` test double**: what the initial template shipped (ADR 0004). Dropped because there was only one real physics adapter, `PhysicsPort` grew wider with every 3D spatial query, and `fake-physics` lacked real 3D collisions so unit tests diverged from actual Rapier behavior.
- **Couple Three.js directly to the Simulation or app bootstrapper without `RenderViewPort`**: gives up headless view verification and mixes browser/GPU lifecycle with **Simulation** state.

## Consequences

Determinism remains tied to the active Rapier build identity (`id` and `version`), which `@greyboxed/sim` stamps onto every **Replay** header and validates before playback.
