import type { SubsystemAudit } from "./oss-audit-data";

interface UniquenessDimension {
  readonly label: string;
  readonly score: number;
  readonly note: string;
  readonly tone: "emerald" | "cyan" | "amber" | "slate";
}

interface DecisionRule {
  readonly pick: string;
  readonly when: string;
}

export const UNIQUENESS_DIMENSIONS: readonly UniquenessDimension[] = [
  {
    label: "Guardrail automation density (zero-AGENTS.md)",
    score: 9.8,
    note: "TS + Oxlint + Biome + Fallow (dead/dup/health/zones) + 8 ast-grep rules + check:determinism + Stryker + Playwright",
    tone: "emerald",
  },
  {
    label: "Architectural discipline & template hygiene",
    score: 9.5,
    note: "Strict contracts/sim/render-three/app/examples zones + atomic pnpm template:init cleanup",
    tone: "emerald",
  },
  {
    label: "Determinism, replay & rollback stack",
    score: 9.0,
    note: "Golden replays, live record/load Ghost Diff (#21), and 60 Hz GGPO RollbackArenaWorld (#24)",
    tone: "emerald",
  },
  {
    label: "Asset & DCC round-trip rigor",
    score: 8.5,
    note: "Normalized .glb sole contract + Blender 5/Godot/UE5 scene compiler & shared preview pipeline (#25, #32)",
    tone: "cyan",
  },
  {
    label: "AI interactive loop (live MCP inspection)",
    score: 6.5,
    note: "stats-gl (#36), @ui-sdk/web semantic bridge (#30), and visual-debug skill shipped; live Three.js MCP remains optional",
    tone: "cyan",
  },
  {
    label: "Game-engine breadth (audio/input/instancing/net)",
    score: 6.5,
    note: "ZzFX HRTF audio (#16), InstancedEntityPool (#17), multimodal input (#18), rollback (#24) shipped; live WebRTC & navmesh remain future",
    tone: "cyan",
  },
  {
    label: "Community maturity",
    score: 1.5,
    note: "Fast-moving solo-maintained template repo focused on ultra-reliable agent workflows",
    tone: "slate",
  },
];

export const DECISION_RULES: readonly DecisionRule[] = [
  {
    pick: "greyboxed",
    when: "You need ultra-reliable deterministic 3D sims built by coding agents with strict guardrails, replays, and rollback.",
  },
  {
    pick: "PlayCanvas",
    when: "You want a mature WebGPU visual editor plus official editor-mcp-server and agent skills.",
  },
  {
    pick: "Babylon.js",
    when: "You want enterprise batteries-included 3D (Havok WASM, Inspector, GUI) backed by Microsoft.",
  },
  {
    pick: "Three.js + R3F / Threlte / TresJS",
    when: "Your 3D viewport lives inside an existing React, Svelte, or Vue product UI.",
  },
  {
    pick: "Bevy",
    when: "You prefer Rust/WASM and want native ECS + bevy_ggrs rollback networking.",
  },
  {
    pick: "Godot 4",
    when: "Web is a secondary export and you want a complete traditional indie game editor.",
  },
];

function formatDecisionRow(item: SubsystemAudit): string {
  const topCandidate = item.candidates[0]?.name ?? "Built in-repo / keep as-is";
  return `| ${item.name} | **${item.verdict}** | ${item.customLoc} | ${topCandidate} |`;
}

export function buildDecisionMarkdown(
  items: readonly SubsystemAudit[],
  verdictFilter: string,
  searchQuery: string,
): string {
  const searchLabel = searchQuery === "" ? "(none)" : searchQuery;
  const header = [
    "# greyboxed OSS Replacement Decisions",
    "",
    `- Filter: \`${verdictFilter}\``,
    `- Search: \`${searchLabel}\``,
    `- Count: ${items.length}`,
    "",
    "| Subsystem | Status | Custom LoC | Primary Candidate / Implementation |",
    "| :--- | :--- | :---: | :--- |",
  ];
  return [...header, ...items.map(formatDecisionRow)].join("\n");
}
