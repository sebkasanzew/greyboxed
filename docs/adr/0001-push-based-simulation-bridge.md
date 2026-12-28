# Push-based Simulation Bridge

The view layer never calls into the Simulation synchronously. It submits inputs to the Simulation Bridge and receives the two latest Snapshots (previous and current, for interpolation). We chose this over a synchronous `getSnapshot()` interface because a synchronous call cannot be implemented across `postMessage`, so moving the Simulation into a Web Worker (or a server) would have forced a rewrite of the bootstrapper. With a push-based contract, an in-thread bridge and a worker bridge are interchangeable.

## Considered Options

- **Synchronous bridge (`step()` / `getSnapshot()`)**: simplest, and what the first draft shipped, but only ever implementable in-thread.
- **No bridge, call the Simulation directly**: honest about running in the main thread, but gives up swappable modules, which is a core goal of this template.
