# Upgradable Agent Skills Sync Evaluation

> **Scope:** Primary-source design comparison for shipping and upgrading task-specific agent skills (`.agents/skills/` with `.claude/skills -> ../.agents/skills`) from the versioned `greyboxed` framework into consumer apps using Node `>=24`, `pnpm@12`, and zero additional npm dependencies.

## Context

`greyboxed` deliberately omits always-loaded `AGENTS.md`/`CLAUDE.md` prose in favor of on-demand task skills under `.agents/skills/` (see [ADR-0005](../adr/0005-skills-instead-of-agents-md.md)). Once consumer apps install `greyboxed` as a versioned dependency (`0.1.0`, `0.x` evolution), framework skills must upgrade cleanly alongside framework releases **without** clobbering:

- project-custom skills authored inside the consumer repo,
- local edits made by teams to framework-managed skills, or
- an existing real `.claude/skills/` directory configured by the consumer.

## Evaluated Designs

| Criterion                           | A. Provenance-Tracked Copy + SHA-256 Manifest (`.agents/skills/.greyboxed-skills.json`)                                               | B. Per-Skill Symlinks into `node_modules`                                                                            | C. Always-Overwrite Copy (No Manifest)                   | D. Git Submodule / Vendor Branch                                   |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- | ------------------------------------------------------------------ |
| **Git diffability on upgrade**      | Full readable diff of every changed skill line in PR review                                                                           | Opaque symlink target; skill content invisible in consumer repo diffs                                                | Full diff, but includes silently overwritten local edits | Pointer bump only; requires extra commands to inspect              |
| **Offline / container portability** | Works anywhere after clone, even without `node_modules`                                                                               | Breaks if `node_modules` is absent or moved across OS/containers                                                     | Works after clone                                        | Breaks on shallow clones or air-gapped CI without submodule access |
| **pnpm strict symlink layout**      | Immune; targets plain files inside `.agents/skills/`                                                                                  | Fragile under pnpm virtual store paths (`node_modules/.pnpm/...`), hoisting changes, and Windows symlink permissions | Immune                                                   | Immune                                                             |
| **Local edit protection**           | 3-way comparison (`upstream`, `manifest`, `target`) detects local edits and reports `conflict` without clobbering                     | No clean local edit path (edits mutate `node_modules` and vanish on reinstall)                                       | None; silently destroys local edits                      | Merge conflicts in detached submodule HEAD                         |
| **Project-custom skill safety**     | Preserves every directory not recorded in `manifest.managed` (`custom-preserved`)                                                     | Preserves sibling dirs, but mixes symlinked and real dirs                                                            | Risk of stale deletion when directory layout changes     | Cannot share a single directory cleanly with custom skills         |
| **Agent tool discovery**            | Real files under `.agents/skills/` + `.claude/skills -> ../.agents/skills`; works with ripgrep, sandboxed readers, and all agent CLIs | Some agent tools and sandboxed readers skip symlinks pointing into `node_modules` (which is typically `.gitignore`d) | Real files, discoverable                                 | Real files once initialized                                        |
| **Idempotency & speed**             | SHA-256 check skips unchanged skills and avoids rewriting the manifest                                                                | Fast symlink check, no copy                                                                                          | Rewrites files on every run unless hashing anyway        | Slow git fetch/checkout                                            |
| **Runtime dependencies**            | `0` (built-in `node:crypto`, `node:fs/promises`, `node:path`)                                                                         | `0`                                                                                                                  | `0`                                                      | Requires `git` + remote access                                     |

## Deep-Dive: 3-Way Hash Manifest vs. Per-Skill Symlinks

1. **Why per-skill symlinks fail for agent-first frameworks:**
   - Most agent harnesses, code indexers, and sandboxed file tools respect `.gitignore` and refuse to traverse symlinks into `node_modules/`.
   - Under `pnpm` (v12 strict node_modules layout), package directories resolve through versioned paths inside `node_modules/.pnpm/<pkg>@<ver>/node_modules/<pkg>`; relative symlinks break when lockfiles move across machines, CI runners, or container mounts.
   - Any team that tweaks a skill (e.g., tightening an asset budget note) edits inside `node_modules`, where the change is unversioned and wiped by the next `pnpm install`.
2. **Why provenance-tracked copy with 3-way SHA-256 manifest wins:**
   - Every skill file is committed directly in `.agents/skills/`, so upgrades appear as normal pull-request diffs that humans and agents can review line by line.
   - Recording per-file and aggregate SHA-256 fingerprints in `.agents/skills/.greyboxed-skills.json` lets `greyboxed skills sync` distinguish three independent states:
     - **Custom skill** (not in manifest) → always `custom-preserved`.
     - **Unmodified managed skill** (`target.sha256 === manifest.sha256`) → auto-updates safely when upstream changes (`updated`).
     - **Locally edited managed skill** (`target.sha256 !== manifest.sha256`) → protected as `conflict` (exit `1`, actionable remediation) unless `--force` is passed.
   - **Removed upstream skills** (present in manifest and target, absent upstream) are reported as `orphaned` and deleted only when `--prune` is passed (and still protected as `conflict` if locally edited unless `--prune --force`).
   - `.claude/skills -> ../.agents/skills` provides dual-tool discovery without duplicating files, while preserving any real non-symlink `.claude/skills` directory with an advisory warning diagnostic.

## Source Resolution & Self-Repo Safety

`greyboxed skills sync` and `greyboxed skills status` resolve upstream skills in order:

1. `--source <dir>` explicit override (fails with exit `1` if missing)
2. `<cwd>/node_modules/greyboxed/skills`
3. `<cwd>/node_modules/@greyboxed/cli/skills`
4. `<cwd>/.agents/skills` (self-fallback for running inside the framework repository itself)

When the resolved `sourceDir` matches `targetDir` (`<cwd>/.agents/skills` by realpath), sync detects `sourceIsSelf: true` and performs zero file copies or deletions — preventing accidental self-clobbering while still reporting status and checking the `.claude/skills` symlink.

## Manifest Format (`schemaVersion: 1`)

```json
{
  "schemaVersion": 1,
  "frameworkVersion": "0.1.0",
  "managed": {
    "sim-change": {
      "sha256": "<aggregate-hex-sha256>",
      "files": {
        "SKILL.md": "<file-hex-sha256>"
      },
      "syncedAt": "2027-01-02T09:00:00.000Z"
    }
  }
}
```

The aggregate `sha256` is derived from lexicographically sorted POSIX `relativePath:fileSha256\n` lines so any file addition, deletion, rename, or byte change invalidates the fingerprint deterministically across macOS, Linux, and Windows.

## Sources

- Repository ADR: [`docs/adr/0005-skills-instead-of-agents-md.md`](../adr/0005-skills-instead-of-agents-md.md)
- Repository ADR: [`docs/adr/0013-dual-mode-cli-ink-and-json.md`](../adr/0013-dual-mode-cli-ink-and-json.md)
- Existing CLI implementation: [`packages/cli/src/core/dispatch.ts`](../../packages/cli/src/core/dispatch.ts) and [`packages/cli/src/core/events.ts`](../../packages/cli/src/core/events.ts)
- Node.js built-in documentation: `node:crypto` (`createHash`), `node:fs/promises` (`lstat`, `readlink`, `symlink`, `realpath`, `cp`), and `node:util` (`parseArgs`)
- pnpm strict `node_modules` layout and `.gitignore` traversal behavior in agent tooling
