import type { SubsystemAudit } from "./oss-audit-data";

export const SHIPPED_AND_CORE_AUDITS: readonly SubsystemAudit[] = [
  {
    id: "base64",
    name: "Base64 Codec (PR #33)",
    area: "packages/sim/src/base64.ts",
    verdict: "Shipped / Adopted",
    priority: 1,
    customLoc: 0,
    customSummary: "Replaced hand-rolled base64 encoder/decoder with native ES2025 APIs.",
    rationale:
      "Adopted native Uint8Array.prototype.toBase64() and fromBase64() with strict validation and CheckpointMismatchError mapping. Zero extra dependency.",
    triggerToRevisit: "Done on main. Revisit only if targeting pre-Baseline 2025 browsers.",
    candidates: [
      {
        name: "Uint8Array.toBase64 / fromBase64",
        url: "https://tc39.es/proposal-arraybuffer-base64/",
        license: "Web Standard (0 KB)",
        stars: "Baseline 2025",
        maintenance: "Native runtime",
        notes: "Shipped in PR #33.",
      },
    ],
  },
  {
    id: "editor-controls",
    name: "Inspect OrbitControls (PR #34)",
    area: "packages/render-three",
    verdict: "Shipped / Adopted",
    priority: 1,
    customLoc: 0,
    customSummary: "Replaced custom inspect camera orbit math with three/addons OrbitControls.",
    rationale:
      "Three.js ships maintained OrbitControls inside three@0.188.0 (0 KB new dep). Gameplay SpringArmCamera stays separate (#23).",
    triggerToRevisit: "Done on main. Evaluate yomotsu/camera-controls only for richer DCC bounds.",
    candidates: [
      {
        name: "three/addons OrbitControls",
        url: "https://github.com/mrdoob/three.js",
        license: "MIT",
        stars: "~123.7k",
        maintenance: "Already installed",
        notes: "Shipped in PR #34 (0 KB added).",
      },
    ],
  },
  {
    id: "preview-pipeline",
    name: "Asset Preview Pipeline Dedupe (PR #32)",
    area: "scripts/assets-preview.ts",
    verdict: "Shipped / Adopted",
    priority: 1,
    customLoc: 0,
    customSummary: "Reuses a shared Vite server and headless Chromium pool across assets.",
    rationale:
      "Eliminated per-asset server/browser thrashing and unified blank-frame probing with SceneDiagnostics.",
    triggerToRevisit: "Done on main.",
    candidates: [],
  },
  {
    id: "visual-regression",
    name: "Visual Regression Suite (PR #35)",
    area: "e2e / CI (test:visual)",
    verdict: "Shipped / Adopted",
    priority: 1,
    customLoc: 0,
    customSummary: "Isolated Playwright toHaveScreenshot() config alongside SceneDiagnostics.",
    rationale:
      "SceneDiagnostics (#14) checks structural geometry/clearance every PR; test:visual (#35) locks pixel baselines separately.",
    triggerToRevisit: "Done on main. Re-baseline intentionally after rendering upgrades.",
    candidates: [
      {
        name: "Playwright toHaveScreenshot()",
        url: "https://github.com/microsoft/playwright",
        license: "Apache-2.0",
        stars: "Already installed",
        maintenance: "@playwright/test",
        notes: "Shipped in PR #35.",
      },
    ],
  },
  {
    id: "gpu-perf-monitor",
    name: "Lazy GPU Perf Overlay (PR #36)",
    area: "packages/app/src/dev-workbench",
    verdict: "Shipped / Adopted",
    priority: 1,
    customLoc: 0,
    customSummary: "Lazy-loaded stats-gl overlay wired to the Dev Workbench Perf toggle.",
    rationale:
      "Zero runtime cost in release builds; gives live WebGL2/WebGPU frame & GPU timing during inspection. Documented in DEV-INSPECTION.md.",
    triggerToRevisit: "Done on main.",
    candidates: [
      {
        name: "RenaudRohlinger/stats-gl",
        url: "https://github.com/RenaudRohlinger/stats-gl",
        license: "MIT",
        stars: "~292",
        maintenance: "Active",
        notes: "Shipped in PR #36.",
      },
    ],
  },
  {
    id: "ui-sdk-bridge",
    name: "@ui-sdk/web 2D + 3D Bridge & Guardrail (PR #30, #24)",
    area: "packages/app/src/ui",
    verdict: "Shipped / Adopted",
    priority: 1,
    customLoc: 0,
    customSummary:
      "Default @ui-sdk/web primitives for Dev Workbench, HUD, and shared <ui-select> helper.",
    rationale:
      "Top-layer popovers work inside backdrop-filter glass surfaces and non-fullscreen Zen/Firefox windows. Enforced repo-wide by rules/no-native-select-{html,ts}.yml.",
    triggerToRevisit: "Done on main. Guarded automatically by pnpm check:ast.",
    candidates: [
      {
        name: "@ui-sdk/web",
        url: "https://ui-sdk.dev/",
        license: "MIT",
        stars: "Active",
        maintenance: "Adopted",
        notes: "Default UI bridge (#30) + shared createUiSelect helper & ast-grep rules (#24).",
      },
    ],
  },
  {
    id: "spatial-audio",
    name: "Spatial Audio + ZzFX Synth (PR #16)",
    area: "packages/app/src/audio",
    verdict: "Shipped / Adopted",
    priority: 1,
    customLoc: 0,
    customSummary:
      "Pure MIT ZzFX v1.4.0 procedural synth routed through lazy HRTF WebAudioView + L/R meter.",
    rationale:
      "Guarded by rules/no-raw-audio-context.yml. Lazy single AudioContext unlocks on user gesture and exposes live stereo telemetry plus /examples/audio-showcase.html.",
    triggerToRevisit: "Add howler.js later only if sampled .ogg/.mp3 music stems are required.",
    candidates: [
      {
        name: "KilledByAPixel/ZzFX (v1.4.0 math)",
        url: "https://github.com/KilledByAPixel/ZzFX",
        license: "MIT",
        stars: "Lightweight",
        maintenance: "In-repo zero-dep port",
        notes: "Shipped in PR #16 with OfflineAudioContext stereo tests.",
      },
    ],
  },
  {
    id: "instancing-buffers",
    name: "InstancedEntityPool & TransformBuffer (PR #17)",
    area: "packages/render-three + contracts",
    verdict: "Shipped / Adopted",
    priority: 1,
    customLoc: 0,
    customSummary: "Winning-tech-only THREE.InstancedMesh pool with transferable Float32Array.",
    rationale:
      "Removed losing benchmark alternatives from core; streams 2,000 entities in <= 5 draw calls with 0 post-warmup allocations (/examples/crowd-benchmark.html).",
    triggerToRevisit: "Evaluate InstancedMesh2 only if per-instance frustum culling is needed.",
    candidates: [
      {
        name: "THREE.InstancedMesh + transferable buffers",
        url: "https://threejs.org/docs/#api/en/objects/InstancedMesh",
        license: "MIT",
        stars: "Built-in",
        maintenance: "three@0.188.0",
        notes: "Shipped in PR #17.",
      },
    ],
  },
  {
    id: "replay-and-rollback",
    name: "Live Replay, Ghost Diff & GGPO Rollback (PR #21, #24)",
    area: "packages/sim + app + render-three",
    verdict: "Shipped / Adopted",
    priority: 1,
    customLoc: 0,
    customSummary:
      "Dev Workbench Replay popover, ghost-diff inspector, and 60 Hz GGPO RollbackArenaWorld.",
    rationale:
      "Zero desyncs across 60/120/200 ms jittered RTT and 0-2 tick input delay with arena containment and unified frosted UI (/examples/replay-inspector.html, /examples/rollback-duel.html).",
    triggerToRevisit: "Add WebRTC/WebTransport transport layer only when shipping online play.",
    candidates: [],
  },
  {
    id: "template-examples-isolation",
    name: "Examples Isolation & template:init (PR #37, #38)",
    area: "packages/app/examples + scripts",
    verdict: "Shipped / Adopted",
    priority: 1,
    customLoc: 0,
    customSummary: "Fallow-enforced examples boundary plus atomic pnpm template:init cleanup CLI.",
    rationale:
      "Core app code never imports examples directly; template:init strips all 8 optional example levels, showcase HTMLs, and example E2E specs cleanly.",
    triggerToRevisit: "Done on main.",
    candidates: [],
  },
  {
    id: "core-sim-contracts",
    name: "contracts + sim + Deterministic Rapier Core",
    area: "packages/contracts + sim",
    verdict: "Keep Custom",
    priority: 4,
    customLoc: 4107,
    customSummary:
      "contracts (1,234 LoC) + sim (2,873 LoC): FramePacer, Replay, Checkpoint, RollbackArenaWorld, SeededPrng.",
    rationale:
      "Core architectural moat. Rapier3D stays strictly isolated behind pure ports so headless tests, golden replays, and worker execution remain deterministic.",
    triggerToRevisit: "Never replace; evolve with game mechanics.",
    candidates: [],
  },
  {
    id: "guardrail-stack",
    name: "Zero-AGENTS.md Guardrail Stack (PR #29 + #24)",
    area: "root config + rules/ + CI",
    verdict: "Keep Custom",
    priority: 4,
    customLoc: 0,
    customSummary:
      "TS, Oxlint, Biome, Fallow (dead/dup/health/boundaries), 8 ast-grep rules, check:determinism, fast-check, Stryker, Vitest, Playwright, Lefthook.",
    rationale:
      "Top differentiator (9.8/10). Mechanically blocks anti-patterns (raw AudioContext, native <select>, Math.random, browser globals, examples leaks).",
    triggerToRevisit: "Keep adding narrow rules whenever a real bug class repeats.",
    candidates: [],
  },
];
