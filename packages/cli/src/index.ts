export {
  type DoctorCheckResult,
  type DoctorInput,
  type DoctorReport,
  runDoctor,
} from "./commands/doctor.ts";
export {
  type ScaffoldFile,
  type ScaffoldInput,
  type ScaffoldReport,
  scaffoldApp,
} from "./commands/scaffold.ts";
export { resolveScriptCommand, type ScriptCommandSpec } from "./commands/script-commands.ts";
export {
  DEFAULT_FROM_VERSION,
  DEFAULT_PHYSICS_RUNTIME_VERSION,
  DEFAULT_TO_VERSION,
  detectGitDirty,
  findCodemodById,
  parseSemver,
  runUpgrade,
  UPGRADE_CODEMODS,
} from "./commands/upgrade.ts";
export { createUnifiedDiff } from "./commands/upgrade-diff.ts";
export {
  buildDefaultConfig,
  type ConfigIdentity,
  inferConfigIdentity,
  rewriteUmbrellaImports,
  transformLegacyConfig,
  UMBRELLA_IMPORT_MAP,
} from "./commands/upgrade-transforms.ts";
export type {
  CodemodChangeKind,
  CodemodDefinition,
  CodemodEvaluation,
  CodemodFileEdit,
  CodemodFinding,
  CodemodScanContext,
  CodemodSeverity,
  MigrationStatus,
  RawFileEdit,
  UnifiedDiffResult,
  UpgradeInput,
  UpgradeMigrationResult,
  UpgradeReport,
} from "./commands/upgrade-types.ts";
export { type RunCliDeps, runCli, runCreateCli } from "./core/dispatch.ts";
export {
  type CliEvent,
  type CliEventSink,
  type CliJsonEnvelope,
  type DiagnosticEvent,
  type DiagnosticSeverity,
  EXIT_FAILURE,
  EXIT_OK,
  EXIT_USAGE,
  type ExitCode,
  type StepDoneEvent,
  type StepStartEvent,
  type StepStatus,
  type StepUpdateEvent,
  type SummaryCounts,
  type SummaryEvent,
  type TextOutputStream,
} from "./core/events.ts";
export {
  type CliFormat,
  type CliMode,
  type DetectOutputModeInput,
  detectOutputMode,
  hasAnsiEscape,
  type OutputModeSelection,
} from "./core/mode.ts";
export {
  ASSET_ACTIONS,
  type AssetAction,
  type CheckProfile,
  CLI_VERSION,
  type CliInvocation,
  CREATE_USAGE,
  HELP_COMMANDS,
  LEVEL_ACTIONS,
  type LevelAction,
  MAIN_USAGE,
  type ParseResult,
  parseCliArgs,
  parseCreateArgs,
} from "./core/parser.ts";
export {
  createEventSink,
  createJsonSink,
  createNdjsonSink,
  type TuiSinkFactoryInput,
  type TuiSinkLoader,
} from "./core/reporter.ts";
export {
  type CommandRunner,
  type CommandRunRequest,
  type CommandRunResult,
  spawnCommandRunner,
} from "./core/runner.ts";
