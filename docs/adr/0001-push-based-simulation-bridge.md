# Push-based Simulation Bridge owns Tick pacing

The view never steps or queries the **Simulation** directly. Instead, the **Simulation Bridge** owns fixed-timestep **Tick** pacing, **Input Frame** queuing, backpressure, and coherent **Snapshot** interpolation across an asynchronous push seam. On each animation frame, the caller passes elapsed time and an **Input Source** to the **Simulation Bridge** and receives an interpolated frame plus any discrete **Simulation Events** completed since the last frame, making an in-thread bridge and a Web Worker bridge temporally identical without backward `alpha` jitter or unbounded `postMessage` queues.

## Considered Options

- **UI-thread accumulator pushing inputs over a thin `submitInput` / `onSnapshots` bridge**: what the initial draft shipped; caused phase-shifted interpolation jitter in Web Worker mode (pairing fresh UI `alpha` with stale worker **Snapshots**) and lacked backpressure when worker ticks exceeded 16 ms.
- **Synchronous bridge (`step()` / `getSnapshot()`)**: only implementable in-thread; cannot cross `postMessage` to a Web Worker or server.
