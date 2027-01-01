import type { SubsystemAudit } from "./playground-oss-audit-data";

export const IMMEDIATE_AND_CORE_AUDITS: readonly SubsystemAudit[] = [
  {
    id: "base64",
    name: "Base64 Codec (PR #15)",
    area: "packages/contracts + sim",
    verdict: "Replace Now",
    priority: 1,
    customLoc: 86,
    customSummary: "Custom base64.ts encoder/decoder used for checkpoint serialization.",
    rationale:
      "Native ES2025/Baseline 2025 Uint8Array.prototype.toBase64 and fromBase64 are built in on Node v26.13.1, Chrome 140+, Firefox 133+, and Safari 18.2+. Zero dependency, faster, strict alphabet/padding validation.",
    triggerToRevisit:
      "Immediate: bump TS lib/target or add ambient .d.ts and map SyntaxError to CheckpointMismatchError.",
    candidates: [
      {
        name: "Uint8Array.toBase64 / fromBase64",
        url: "https://tc39.es/proposal-arraybuffer-base64/",
        license: "Web Standard (0 KB)",
        stars: "Baseline 2025",
        maintenance: "Native runtime",
        notes: "Verified locally on Node v26.13.1. Wrap SyntaxError into CheckpointMismatchError.",
      },
    ],
  },
  {
    id: "editor-controls",
    name: "Level Editor Camera & Gizmos (PR #25)",
    area: "packages/render-three",
    verdict: "Replace Now",
    priority: 1,
    customLoc: 0,
    customSummary: "Spike-stage custom orbit camera and transform gizmos for level authoring.",
    rationale:
      "Three.js already ships official OrbitControls and TransformControls inside three@0.188.0 (0 KB new dep). Keep gameplay SpringArmCamera (95 LoC, PR #23) separate.",
    triggerToRevisit: "On promotion of PR #25 from spike to supported editor tool.",
    candidates: [
      {
        name: "three/addons OrbitControls + TransformControls",
        url: "https://github.com/mrdoob/three.js",
        license: "MIT",
        stars: "~123.7k",
        maintenance: "Already installed (three@0.188.0)",
        notes: "0 KB new dependency. Handles damping, axes snapping, and pointer edge cases.",
      },
    ],
  },
  {
    id: "visual-regression",
    name: "Visual Regression Diffing (PR #14)",
    area: "e2e / CI",
    verdict: "Adopt Now",
    priority: 1,
    customLoc: 240,
    customSummary: "SceneDiagnostics spatial/frustum/clearance/144-pixel CI probe.",
    rationale:
      "Playwright toHaveScreenshot() complements (does NOT replace) SceneDiagnostics's fast structural probe. Pin baselines inside Linux Docker for deterministic software rasterization.",
    triggerToRevisit: "Add alongside SceneDiagnostics when locking visual baselines.",
    candidates: [
      {
        name: "Playwright toHaveScreenshot()",
        url: "https://github.com/microsoft/playwright",
        license: "Apache-2.0",
        stars: "Already installed",
        maintenance: "@playwright/test@1.66.1",
        notes: "Zero new dep. Pair with Linux Docker baseline to eliminate OS font/driver drift.",
      },
      {
        name: "dmtrKovalenko/odiff",
        url: "https://github.com/dmtrKovalenko/odiff",
        license: "MIT",
        stars: "~3.3k",
        maintenance: "Active",
        notes: "Optional fast SIMD PNG diff CLI for non-Playwright workflows.",
      },
    ],
  },
  {
    id: "property-testing",
    name: "Property-Based Testing & Stryker",
    area: "packages/sim + tests",
    verdict: "Adopt Now",
    priority: 1,
    customLoc: 0,
    customSummary: "Unit/golden tests + Stryker config (blind 95/90/90 thresholds).",
    rationale:
      "fast-check catches quaternion, accumulator, transform-buffer, and canonicalSerialize invariants. Recalibrate stryker.config.mjs with vitest: { related: true }, ignoreStatic consideration, and float-mutant thresholds.",
    triggerToRevisit: "Next sim testing slice (devDependency only, 0 KB prod).",
    candidates: [
      {
        name: "dubzzz/fast-check + @fast-check/vitest",
        url: "https://github.com/dubzzz/fast-check",
        license: "MIT",
        stars: "~5.5k",
        maintenance: "Active (v5.x)",
        notes: "0 KB prod cost. Ideal for continuous 3D math and serialization round-trip laws.",
      },
    ],
  },
  {
    id: "gpu-devtools-mcp",
    name: "Dev-Time 3D Inspection & MCPs",
    area: "local dev tooling",
    verdict: "Adopt Now",
    priority: 2,
    customLoc: 0,
    customSummary:
      "No live Three.js/WebGPU inspector or MCP currently configured (AI loop 3.5/10).",
    rationale:
      "Adopting lightweight GPU frame capture tools and a live Three.js MCP closes the gap with PlayCanvas's editor-mcp-server without bloating runtime bundles.",
    triggerToRevisit: "Adopt immediately for local debugging and WebGPU shadow parity work.",
    candidates: [
      {
        name: "BabylonJS/Spector.js",
        url: "https://github.com/BabylonJS/Spector.js",
        license: "MIT",
        stars: "~1.6k",
        maintenance: "Stable",
        notes: "WebGL/WebGL2 frame capture, draw calls, uniforms, and state inspection.",
      },
      {
        name: "brendan-duncan/webgpu_inspector",
        url: "https://github.com/brendan-duncan/webgpu_inspector",
        license: "MIT",
        stars: "~389",
        maintenance: "Active",
        notes: "WebGPU render-pass, bind group, and pipeline debugging.",
      },
      {
        name: "DmitriyGolub/threejs-devtools-mcp",
        url: "https://github.com/DmitriyGolub/threejs-devtools-mcp",
        license: "MIT",
        stars: "~64",
        maintenance: "Active",
        notes: "Live Three.js MCP server letting AI agents inspect the running scene graph.",
      },
    ],
  },
  {
    id: "sculta-quarantine",
    name: "sculta-3d Asset Compiler",
    area: "scripts/assets-build.ts",
    verdict: "Quarantine / Freeze",
    priority: 1,
    customLoc: 2356,
    customSummary:
      "scripts/ non-test code is 2,356 LoC (41.5% of non-test codebase); 1 prop (crate).",
    rationale:
      "sculta-3d v0.6.0 switched from GPL-3.0 to MIT in 0.6.0 and had an explosive Dec 2026 launch (<1 month old, ~13k to 40k+ stars). High pre-1.0 churn and single-org bus-factor risk require pinning exact 0.6.0 behind .glb.",
    triggerToRevisit: "Evaluate manifold-3d or headless Blender bpy if sculta-3d breaks or stalls.",
    candidates: [
      {
        name: "wrong-nebula/sculta",
        url: "https://github.com/wrong-nebula/sculta",
        license: "MIT (was GPL-3.0)",
        stars: "~13k-40k+",
        maintenance: "v0.6.0 (<1 mo old)",
        notes: "Keep quarantined behind scripts/assets-build.ts; pin exact 0.6.0.",
      },
      {
        name: "elalish/manifold (escape hatch)",
        url: "https://github.com/elalish/manifold",
        license: "Apache-2.0",
        stars: "~2.5k",
        maintenance: "Active (WASM)",
        notes: "Deterministic CSG/manifold boolean geometry escape hatch.",
      },
      {
        name: "Headless Blender bpy / mcp-for-blender",
        url: "https://github.com/ahujasid/mcp-for-blender",
        license: "GPL-3.0 (unrestricted .glb)",
        stars: "~42k (MCP)",
        maintenance: "Mature",
        notes: "bpy is a viable CI fallback; mcp-for-blender is interactive local only.",
      },
    ],
  },
  {
    id: "lane-b-ai-gen",
    name: "Lane B AI Mesh Generation",
    area: "scripts/assets-generate.ts",
    verdict: "Quarantine / Freeze",
    priority: 2,
    customLoc: 0,
    customSummary: "Provider glue for automated AI 3D mesh generation (@fal-ai/client).",
    rationale:
      "Generative 3D provider APIs churn every 3-6 months. Freeze Lane B until a real game actually requires automated AI mesh generation.",
    triggerToRevisit: "Only unfreeze when a shipped game feature demands procedural AI props.",
    candidates: [],
  },
  {
    id: "assets-preview-hygiene",
    name: "Asset Preview Concurrency & Blank Probe",
    area: "scripts/assets-preview.ts",
    verdict: "Quarantine / Freeze",
    priority: 2,
    customLoc: 0,
    customSummary:
      "Spawns 1 Vite server + 1 Chromium per asset under Promise.all; duplicates blank check.",
    rationale:
      "Fine for 1 prop (crate), but thrashes CPU/RAM as asset count grows. Reuse one server/browser pool and share PR #14's scene-diagnostics.ts blank check.",
    triggerToRevisit: "Before adding the second normalized .glb prop.",
    candidates: [],
  },
  {
    id: "core-sim-contracts",
    name: "contracts + sim + Deterministic Rapier Core",
    area: "packages/contracts + sim",
    verdict: "Keep Custom",
    priority: 4,
    customLoc: 2053,
    customSummary:
      "contracts (814 LoC) + sim (1,239 LoC): FramePacer, Replay, Checkpoint, SeededPrng (35 LoC), FNV-1a canonicalSerialize (~30 LoC).",
    rationale:
      "Core architectural moat. Keeps Rapier3D internal behind pure ports so headless tests, golden replays, and worker execution stay deterministic with zero framework coupling.",
    triggerToRevisit: "Never replace; only evolve with real game mechanics.",
    candidates: [],
  },
  {
    id: "guardrail-stack",
    name: "Zero-AGENTS.md Guardrail Stack",
    area: "root config + CI",
    verdict: "Keep Custom",
    priority: 4,
    customLoc: 0,
    customSummary:
      "TS 7.1.2, Oxlint 1.100, Biome 2.6, Fallow 4.1, ast-grep 0.51, Stryker 10.3, Vitest 5.1, Playwright 1.66, Lefthook.",
    rationale:
      "Top differentiator (9.5/10). Mechanically enforces layering, determinism, file size, and duplication instead of relying on prose reminders.",
    triggerToRevisit: "Tune Stryker thresholds; otherwise maintain aggressively.",
    candidates: [],
  },
  {
    id: "gltf-sdk-wrappers",
    name: "glTF SDK Wrappers (normalize/optimize/validate)",
    area: "scripts/assets-*.ts",
    verdict: "Keep Custom",
    priority: 4,
    customLoc: 0,
    customSummary:
      "Typed in-process wrappers over @gltf-transform/*, meshoptimizer, and gltf-validator.",
    rationale:
      "Already delegates all heavy math to standard OSS SDKs. Do NOT replace with fragile shell CLI invocations.",
    triggerToRevisit: "Only update when upgrading @gltf-transform or validation rules.",
    candidates: [],
  },
];
