# greyboxed

Agent-first upgradable Web 3D framework for deterministic 3D browser simulations and games.

## Simulation

**Simulation**:
The authoritative, deterministic 3D game state and the rules that advance it, one **Tick** at a time.
_Avoid_: Game logic, engine, world (as a synonym)

**Tick**:
One fixed-length step of the **Simulation**; the unit in which simulated time is counted.
_Avoid_: Frame, update, step (as a noun)

**Level**:
The static spatial description of a playable 3D space (collision geometry, visual scenery, gravity, spawn points), known before the first **Tick** and unchanged while it runs.
_Avoid_: Arena, map, stage

**Trigger Volume**:
A static, non-solid spatial region of a **Level** that detects **Entity** entry and exit to emit **Simulation Events** or apply deterministic rules such as hazards, checkpoints, or goals.
_Avoid_: Zone, sensor box, hitbox

**Kinematic Platform**:
A **Level**-defined **Entity** whose 3D trajectory is driven deterministically by **Tick** count rather than forces, carrying dynamic **Entities** riding on it.
_Avoid_: Moving prop, elevator script

**Entity**:
A distinct dynamic thing inside the **Simulation** with its own identity, 3D spatial transform, visual representation, and kind-specific state that changes from **Tick** to **Tick**.
_Avoid_: Object, actor, game object

**Snapshot**:
A read-only picture of the dynamic state of all **Entities** at the end of one **Tick**; never contains **Level** data.
_Avoid_: State dump, frame data

**Simulation Event**:
A discrete, **Tick**-stamped occurrence produced during a **Tick** (such as a jump, landing, collision, or reset) that cannot be inferred reliably by comparing two **Snapshots**.
_Avoid_: Signal, notification, callback, message

**Input Frame**:
The player intent (movement axes, 3D look orientation, and latched actions) for exactly one **Tick**, stamped with that **Tick**; the only way the outside world influences the **Simulation**.
_Avoid_: Input event, keypress, command

**Replay**:
A recorded seed, **Level** identity, physics runtime identity, and sequence of **Input Frames** that reproduces a run exactly; invalid when the **Level** or physics runtime version differs.
_Avoid_: Recording, demo, save

**Simulation Checkpoint**:
A self-contained, restorable capture of the **Simulation** at a specific **Tick** (including its full solver state, deterministic random generator position, and dynamic **Entities**) that allows execution to continue or rewind bit-exactly without replaying prior **Ticks**; invalid when the **Level**, tick rate, or physics runtime identity differs.
_Avoid_: Save file, state dump, snapshot (as a synonym)

## Seams

**Simulation Bridge**:
The channel between the view and the **Simulation**: paces **Ticks** from an **Input Source**, buffers **Input Frames**, and delivers time-aligned interpolated **Snapshots** and **Simulation Events**, regardless of whether the **Simulation** runs locally or in a Web Worker.
_Avoid_: Adapter, connector, proxy

**Input Source**:
Anything that latches discrete actions and samples 3D player intent to produce **Input Frames** for the **Simulation Bridge**: keyboard and pointer controls, a gamepad, or a **Replay**.
_Avoid_: Controller, input handler

**Scene Diagnostics**:
A read-only spatial and visual health telemetry report emitted by the view recording rendered geometry counts, camera frustum visibility of **Entities**, clearance above **Level** surfaces, and framebuffer non-blank status.
_Avoid_: Render dump, debug overlay, frame stats

**Semantic 3D Bridge**:
The thin `@greyboxed/app` layer that mirrors 2D HUD controls and a bounded set of interactive **Entities** as accessible, agent-addressable DOM primitives synchronized bidirectionally with canvas picking and selection highlights, without entering **Simulation** or renderer packages.
_Avoid_: DOM engine, UI-in-3D framework

**Audio View**:
The spatial sound output driven by interpolated **Snapshots** and **Simulation Events**: orients the listener from the primary player **Entity**, synthesizes discrete feedback for events, and manages mute state independently of the **Simulation**.
_Avoid_: Sound engine, audio manager, audio controller

**HTML Surface**:
An interactive, accessible DOM subtree or embedded webapp mapped onto a 3D surface (such as an in-world screen or 3D-TV) via HTML-in-Canvas or camera-synced CSS3D, receiving mouse, touch, and keyboard input directly and influencing the **Simulation** only through **Input Frames**.
_Avoid_: 3D iframe, web view, CSS screen

## Framework

**Framework Config**:
The validated project-level configuration describing a consumer app's **Levels**, runtime defaults, and optional **Dev Workbench** or **Guardrail Preset** wiring.
_Avoid_: Game settings, build config

**Dev Workbench**:
The lazily loaded inspection, spatial-lint, replay, audio, and glTF round-trip panel toggled over a running **Simulation** without bloating the default release bundle.
_Avoid_: Debug menu, editor app

**Guardrail Preset**:
A reusable bundle of static analysis, architecture boundary, formatting, and AST rules adopted by a consumer project to keep **Simulation** determinism and package seams intact.
_Avoid_: Lint config, CI template

**Skill Manifest**:
The machine-readable index of task-scoped agent instructions shipped with the framework so coding agents can load only the guidance relevant to their current task.
_Avoid_: Agent docs, prompt dump

## Assets

**Art Bible**:
The project-wide visual and technical specification defining style rules, real-world scale conventions, and geometry or texture budgets enforced on every **Published Asset**.
_Avoid_: Style guide, asset config

**Asset Source**:
An editable authoring input — either a procedural geometry script or a declarative **Asset Brief** — from which a **Normalized Asset** is produced.
_Avoid_: Source model, raw file

**Asset Brief**:
A declarative specification for a generated 3D asset (visual prompt, target real-world dimensions, collision mode, and generation settings) used to produce a concept image and 3D mesh.
_Avoid_: Manifest, asset spec, prompt file

**Normalized Asset**:
An uncompressed 3D model standardized to the project's coordinate system, real-world scale, and ground pivot that still carries collision and spawn helper nodes for inspection and optimization.
_Avoid_: Raw asset, intermediate model

**Published Asset**:
A runtime-ready, compressed 3D model with collision-only helper geometry stripped, validated against the **Art Bible**, and paired with extracted collision metadata for a **Level** or reusable prop.
_Avoid_: Optimized model, bundle asset, final mesh

**Preview Receipt**:
A structured telemetry report emitted alongside a multi-angle visual contact sheet recording a model's dimensions, pivot offset, triangle and draw-call counts, helper nodes, and pixel coverage.
_Avoid_: Inspection report, telemetry dump
