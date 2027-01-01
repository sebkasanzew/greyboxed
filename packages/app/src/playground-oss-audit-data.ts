import { HYBRID_AUDITS } from "./playground-oss-audit-entries-later";
import { IMMEDIATE_AND_CORE_AUDITS } from "./playground-oss-audit-entries-now";

export type AuditVerdict =
  "Replace Now" | "Adopt Now" | "Hybrid / Adopt Later" | "Keep Custom" | "Quarantine / Freeze";

export interface OssCandidate {
  readonly name: string;
  readonly url: string;
  readonly license: string;
  readonly stars: string;
  readonly maintenance: string;
  readonly notes: string;
}

export interface SubsystemAudit {
  readonly id: string;
  readonly name: string;
  readonly area: string;
  readonly verdict: AuditVerdict;
  readonly priority: 1 | 2 | 3 | 4;
  readonly customLoc: number;
  readonly customSummary: string;
  readonly rationale: string;
  readonly triggerToRevisit: string;
  readonly candidates: readonly OssCandidate[];
}

export const VERDICT_FILTERS: readonly ("All" | AuditVerdict)[] = [
  "All",
  "Replace Now",
  "Adopt Now",
  "Hybrid / Adopt Later",
  "Keep Custom",
  "Quarantine / Freeze",
];

export const SUBSYSTEM_AUDITS: readonly SubsystemAudit[] = [
  ...IMMEDIATE_AND_CORE_AUDITS,
  ...HYBRID_AUDITS,
];
