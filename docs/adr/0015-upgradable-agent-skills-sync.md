# Provenance-Tracked Copy with SHA-256 Skill Manifest for Agent Skills Sync

`greyboxed skills <sync|list|status>` distributes and upgrades framework agent skills into consumer projects by copying real files into `.agents/skills/` and recording per-skill and per-file SHA-256 fingerprints in `.agents/skills/.greyboxed-skills.json` (`schemaVersion: 1`). It also ensures the `.claude/skills -> ../.agents/skills` symlink exists unless `--no-claude-symlink` is passed or a real non-symlink file/directory already occupies that path.

The sync engine performs a non-clobbering 3-way check across upstream, the **Skill Manifest**, and the target directory:

- **Custom skills** (present in target, absent from `managed`) are never modified or deleted (`custom-preserved`), even with `--force` or `--prune`.
- **Unmodified managed skills** auto-update when upstream changes (`updated`); new upstream skills are added (`added`).
- **Locally edited managed skills** (or locally deleted skills still present upstream) report `conflict` and exit `1` with actionable remediation unless `--force` is explicitly passed.
- **Removed upstream skills** report `orphaned` and are deleted only with `--prune` (and protected as `conflict` if locally edited unless `--prune --force`).
- **Self-source guard**: when source resolution falls back to `<cwd>/.agents/skills` itself (e.g., inside the framework monorepo), sync skips all writes and reports clean status.

## Considered Options

- **Per-skill symlinks into `node_modules`**: breaks across pnpm strict virtual store layouts, is invisible to git PR diffs, fails offline without `node_modules`, and is ignored by agent tools that respect `.gitignore`.
- **Always-overwrite copy without manifest**: produces readable diffs but silently destroys local edits to framework skills and risks clobbering custom skills.
- **Git submodule / vendor branch**: complicates onboarding, breaks shallow clones, and cannot cleanly mix custom and upstream skills inside one `.agents/skills/` directory.

See [`docs/research/upgradable-agent-skills-sync.md`](../research/upgradable-agent-skills-sync.md) for the full design comparison matrix.

## Consequences

- Consumer repos get reviewable git diffs on every framework skill upgrade, offline portability, and strict protection for both custom skills and local edits.
- CI and `doctor` flows can run non-mutating `greyboxed skills status --json` (exit `0` when up-to-date, `1` when outdated, orphaned, or conflicted) with zero ANSI escape codes and zero Ink/React imports.
- Zero new npm dependencies are added to `@greyboxed/cli` (uses only built-in `node:crypto`, `node:fs/promises`, `node:fs`, and `node:path`).
- Idempotent re-runs leave the manifest and `syncedAt` timestamps untouched when no skill changed, avoiding noisy diffs.
- Open decision for `0.1.0`: decide whether `greyboxed doctor` should invoke `skills status` automatically as an advisory warning check once consumer apps ship with bundled `node_modules/greyboxed/skills`.
