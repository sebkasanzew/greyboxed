# No AGENTS.md; task skills and enforced checks instead

The repo deliberately has no `AGENTS.md` or `CLAUDE.md`. Every rule that matters is enforced by a tool (TypeScript, Oxlint, ast-grep, Fallow, Stryker, git hooks, CI), so restating rules in always-loaded prose only costs context on every turn and goes stale. Task-specific knowledge lives in skills under `.agents/skills/` (with `.claude/skills` symlinked to it), which load only when their task comes up.

## Considered Options

- **Short root `AGENTS.md` with hard rules and the check workflow**: what the first draft shipped; duplicated what the tools already enforce.
- **One `AGENTS.md` per package**: smaller context per package, but most tasks cross packages, and the same duplication problem remains.
