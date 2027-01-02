export type CodemodSeverity = "breaking" | "deprecating" | "advisory";

export type CodemodChangeKind = "create" | "modify";

export type MigrationStatus = "applicable" | "applied" | "skipped" | "manual-required";

export interface UnifiedDiffResult {
  readonly diff: string;
  readonly additions: number;
  readonly deletions: number;
  readonly hunkCount: number;
  readonly hasChanges: boolean;
}

export interface RawFileEdit {
  readonly path: string;
  readonly kind: CodemodChangeKind;
  readonly before: string;
  readonly after: string;
}

export interface CodemodFileEdit extends RawFileEdit {
  readonly codemodId: string;
  readonly diff: string;
  readonly additions: number;
  readonly deletions: number;
  readonly hunkCount: number;
}

export interface CodemodFinding {
  readonly path: string;
  readonly message: string;
  readonly remediation: string;
}

export interface CodemodScanContext {
  readonly cwd: string;
  readonly fromVersion: string;
  readonly toVersion: string;
  readonly targetPhysicsRuntimeVersion: string;
  readonly files: readonly string[];
  readFile(relativePath: string): Promise<string>;
}

export interface CodemodEvaluation {
  readonly id: string;
  readonly edits: readonly RawFileEdit[];
  readonly findings: readonly CodemodFinding[];
}

export interface CodemodDefinition {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly fromRange: string;
  readonly toVersion: string;
  readonly severity: CodemodSeverity;
  readonly automated: boolean;
  run(ctx: CodemodScanContext): Promise<CodemodEvaluation>;
}

export interface UpgradeMigrationResult {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly fromRange: string;
  readonly toVersion: string;
  readonly severity: CodemodSeverity;
  readonly automated: boolean;
  readonly status: MigrationStatus;
  readonly edits: readonly CodemodFileEdit[];
  readonly findings: readonly CodemodFinding[];
  readonly detail: string;
  readonly remediation?: string;
}

export interface UpgradeInput {
  readonly cwd: string;
  readonly fromVersion?: string;
  readonly toVersion?: string;
  readonly apply: boolean;
  readonly only?: string;
  readonly allowDirty?: boolean;
  readonly targetPhysicsRuntimeVersion?: string;
  readonly isDirty?: (cwd: string) => Promise<boolean>;
}

export interface UpgradeReport {
  readonly ok: boolean;
  readonly dryRun: boolean;
  readonly blockedReason?: "dirty-worktree";
  readonly fromVersion: string;
  readonly toVersion: string;
  readonly targetPhysicsRuntimeVersion: string;
  readonly gitDirty: boolean;
  readonly appliedCount: number;
  readonly skippedCount: number;
  readonly manualRequiredCount: number;
  readonly fileChanges: readonly CodemodFileEdit[];
  readonly migrations: readonly UpgradeMigrationResult[];
  readonly remediation?: string;
}
