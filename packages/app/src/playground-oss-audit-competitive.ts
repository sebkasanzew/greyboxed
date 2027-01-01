import type { SubsystemAudit } from "./playground-oss-audit-data";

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
    score: 9.5,
    note: "TS 7.1.2 + Oxlint + Biome + Fallow + ast-grep + Stryker + golden replays + Playwright",
    tone: "emerald",
  },
  {
    label: "Architectural discipline",
    score: 9.0,
    note: "Clean contracts/sim/render-three/app boundaries; Rapier strictly isolated inside sim",
    tone: "emerald",
  },
  {
    label: "Asset contract rigor",
    score: 8.0,
    note: "Normalized .glb sole contract, @gltf-transform optimize & validate gates",
    tone: "cyan",
  },
  {
    label: "AI interactive loop (MCP / live inspection)",
    score: 3.5,
    note: "Strong headless checks, but missing live Three.js/WebGPU MCP scene inspection",
    tone: "amber",
  },
  {
    label: "Game-engine feature completeness",
    score: 2.5,
    note: "1 normalized prop (crate), WebGPU shadow parity gap, no editor UI/audio/multiplayer yet",
    tone: "amber",
  },
  {
    label: "Community maturity",
    score: 1.0,
    note: "Early template repo (15 commits, solo maintainer)",
    tone: "slate",
  },
];

export const DECISION_RULES: readonly DecisionRule[] = [
  {
    pick: "greyboxed",
    when: "You need headless determinism, golden replays, zero-framework TS, and strict AI-agent guardrails.",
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
  const topCandidate = item.candidates[0]?.name ?? "Keep/freeze as-is";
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
    "| Subsystem | Verdict | Custom LoC | Primary Recommendation |",
    "| :--- | :--- | :---: | :--- |",
  ];
  return [...header, ...items.map(formatDecisionRow)].join("\n");
}
