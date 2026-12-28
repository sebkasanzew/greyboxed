# greyboxed

Agent-first template for 3D browser games: a deterministic **Simulation** is driven tick by tick and observed by a separate view layer.

## Simulation

**Simulation**:
The authoritative, deterministic game state and the rules that advance it, one **Tick** at a time.
_Avoid_: Game logic, engine, world (as a synonym)

**Tick**:
One fixed-length step of the **Simulation**; the unit in which simulated time is counted.
_Avoid_: Frame, update, step (as a noun)

**Level**:
The static description of a playable space (ground, bounds, gravity, spawn point), known before the first **Tick** and unchanged while it runs.
_Avoid_: Arena, map, stage

**Entity**:
A distinct thing inside the **Simulation** with its own identity and a kind (for example the player), whose state changes from **Tick** to **Tick**.
_Avoid_: Object, actor, game object

**Snapshot**:
A read-only picture of the dynamic state of all **Entities** at the end of one **Tick**; never contains **Level** data.
_Avoid_: State dump, frame data

**Input Frame**:
The player intent for exactly one **Tick**, stamped with that **Tick**; the only way the outside world influences the **Simulation**.
_Avoid_: Input event, keypress, command

**Replay**:
A recorded seed, **Level**, physics engine identity and sequence of **Input Frames** that reproduces a run exactly; invalid for any other physics engine or version.
_Avoid_: Recording, demo, save

## Boundaries

**Simulation Bridge**:
The only channel between the view layer and the **Simulation**: inputs go in, **Snapshots** come out, regardless of where the **Simulation** runs.
_Avoid_: Adapter, connector, proxy

**Input Source**:
Anything that produces **Input Frames** for the **Simulation Bridge**: a keyboard, a gamepad, or a **Replay**.
_Avoid_: Controller, input handler
